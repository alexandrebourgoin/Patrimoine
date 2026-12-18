import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadClassic, fakeDocument } from '../helpers/load-classic.js';

// Stockage, formulaires, « C'est fait » et écrans DCA (js/features/dca.ts), avec les VRAIS modules de calcul et de règles des comptes.
const CALC = ['dcaYmd', 'dcaParseYmd', 'dcaValidYmd', 'DCA_FREQS', 'DCA_WEEKDAYS', 'dcaFreqLabel', 'dcaPausedAt', 'dcaDueDates', 'dcaProgramAmount',
  'dcaStatus', 'dcaMonthly', 'dcaMonthlyTotal', 'dcaPending', 'dcaNext', 'dcaTotals', 'dcaSuggestQty', 'dcaNormalizeWeights', 'dcaWeightsToAmounts',
  'dcaAmountsToWeights', 'dcaIsIsin', 'dcaResolveLine', 'dcaMigrate', 'dcaProgramError', 'dcaGoalError', 'dcaCapitalProjection', 'dcaGoalCalc',
  'dcaDataError', 'dcaV1DataError', 'dcaProjectionSettings', 'dcaProjectionBase', 'dcaProjectionRows', 'DCA_RETURN_MIN', 'DCA_RETURN_MAX'];
const calc = loadClassic('js/features/dca-calc.ts', { exports: CALC });
const rules = loadClassic('js/features/account-rules.ts', { exports: ['ACCOUNT_TYPE_GROUPS', 'assetTypeError'] });
const PEA = "Plan d'Épargne en Actions (PEA)", CTO = 'Compte-Titres Ordinaire';
const ymd = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const TODAY = ymd(new Date());
// Garde anti double appui de « C'est fait » : on simule le temps qui passe entre l'ouverture et l'appui
let _now = null;
beforeEach(() => { _now = Date.now(); vi.spyOn(Date, 'now').mockImplementation(() => _now); });
afterEach(() => { vi.restoreAllMocks(); });
const later = (ms = 1000) => { _now += ms; };
const addDays = (s, n) => { const [y, m, d] = s.split('-').map(Number); return ymd(new Date(y, m - 1, d + n)); };

function memoryStorage() {
  const data = new Map();
  return { data, fail: false, get length() { return data.size; }, key: i => [...data.keys()][i] ?? null, getItem: k => (data.has(k) ? data.get(k) : null),
    setItem(k, v) { if (this.fail) throw new Error('quota plein'); data.set(k, v); }, removeItem: k => { data.delete(k); } };
}
// Corps de la fenêtre : champs par sélecteur ; lignes du formulaire DCA ou de « C'est fait »
function makeBody() {
  const fields = {}, lines = [], doneRows = [];
  const f = (sel, value = '') => (fields[sel] ??= { value, textContent: '', innerHTML: '', style: {}, checked: false });
  const body = {
    innerHTML: '',
    querySelector: sel => fields[sel] || null,
    querySelectorAll: sel => sel === '.dca-line' ? lines.map(r => r.el) : sel === '.dl-v' ? lines.map(r => r['.dl-v']) : sel === '[data-r]' ? doneRows.map(r => r.el) : [],
  };
  const setLines = list => {
    lines.length = 0;
    list.forEach(([accId, v], i) => {
      const r = { '.dl-acc': { value: accId }, '.dl-v': { value: String(v) }, '.dl-q': { value: '' }, '.dl-ac': { innerHTML: '', classList: { toggle() {} } } };
      r.el = { dataset: { i: String(i) }, querySelector: s => r[s] };
      lines.push(r);
    });
  };
  const setDone = list => {
    doneRows.length = 0;
    list.forEach(([q, p, fee], i) => {
      const r = { '.dd-q': { value: String(q) }, '.dd-p': { value: String(p) }, '.dd-amt': { innerHTML: '' }, ...(fee !== undefined ? { '.dd-f': { value: String(fee) } } : {}) };
      r.el = { dataset: { r: String(i) }, querySelector: s => r[s] };
      doneRows.push(r);
    });
  };
  return { body, f, fields, setLines, setDone };
}

function setup(over = {}, storage = memoryStorage()) {
  const toasts = [], confirms = [], screens = [], saved = { data: 0 }, HOME_WATCH = {};
  const S = { isDemo: false, currency: 'EUR', privacy: false, screen: 'dca', accountId: 'pea', watchlist: [], dca: { v: 2, programs: [], goals: [] },
    accounts: [
      { id: 'pea', name: 'PEA', type: PEA, currency: 'EUR', value: 0, holdings: [{ id: 'h1', ticker: 'CW8', name: 'MSCI World', type: 'ETF', currency: 'EUR', country: 'France', currentPrice: 500, transactions: [{ date: '2025-01-02', type: 'BUY', qty: 1, price: 450 }] }], cashflows: [] },
      { id: 'cto', name: 'CTO', type: CTO, currency: 'EUR', value: 0, holdings: [], cashflows: [{ id: 'c', date: '2025-01-01', type: 'DEP', amount: 100 }] },
      { id: 'liv', name: 'Livret A', type: 'Livret A', currency: 'EUR', value: 0, holdings: [], cashflows: [] },
      { id: 'cry', name: 'Binance', type: 'Crypto / Exchange', currency: 'EUR', value: 0, holdings: [], cashflows: [] },
    ], ...over };
  const modal = makeBody(), handlers = {};
  modal.f('#dd-total');   // présent dans la fenêtre « C'est fait »
  const el = id => (id === 'dca-modal-body' ? Object.assign(modal.body, { addEventListener(t, fn) { (handlers[id] ??= {})[t] = fn; } })
    : { classList: { add() {}, remove() {} }, addEventListener(t, fn) { (handlers[id] ??= {})[t] = fn; } });
  const accountStore = loadClassic('js/core/storage.ts', {
    globals: { S, localStorage: storage }, exports: ['activeAccountsRecord', 'STORE_ACCOUNTS', 'saveAccounts', 'loadData'],
  });
  const api = loadClassic('js/features/dca.ts', {
    globals: {
      ...calc, ...rules, ...accountStore, S, HOME_WATCH, localStorage: storage, document: { ...fakeDocument(), getElementById: el }, SCREEN_BIND: {}, registerModal() {},
      toast: m => toasts.push(m), openConfirm: (m, cb) => confirms.push({ m, cb }), esc: s => String(s), masked: v => `${Math.round(v * 100) / 100}€`,
      maskedNative: (v, c) => `${v} ${c}`, fmtCur: v => `${v}€`, fmtDate: s => s, toRefCcy: (v, c) => (c === 'USD' ? v * 0.9 : v), accCash: a => (a.cashflows || []).reduce((s, c) => s + c.amount, 0),
      accTotal: () => 1, recalcHolding: h => { h.quantity = (h.transactions || []).reduce((s, t) => s + (t.type === 'BUY' ? t.qty : -t.qty), 0); },
      refreshMain() { saved.data++; }, renderScreen: id => screens.push(id), moduleBarHTML: k => `<bar ${k}>`, backBarHTML: l => `<back ${l}>`, back() {}, go() {},
      _hwAddDays: addDays, SECURITIES_DB: { AI: { name: 'Air Liquide', type: 'Action', country: 'France', sector: 'Chimie', currency: 'EUR' }, AAPL: { name: 'Apple', type: 'Action', country: 'USA', sector: 'Tech', currency: 'USD' } },
      dcaResolveIsins() {}, resolveIsinOnline: async () => null, resolveTickerOnline: async () => null,
    },
    exports: ['loadDca', 'saveDca', 'dcaKey', 'dcaLoadError', 'dcaCommit', 'renderDca', 'renderDcaProjection', 'renderDcaProjectionNow', 'openDcaForm', 'readDcaForm',
      'saveDcaForm', 'switchDcaMode', 'dcaSuggest', 'dcaPickLine', 'dcaLineAccounts', 'dcaDefaultAccount', 'openDcaDone', 'saveDcaDone', 'skipDcaDone', 'SCREEN_BIND'],
  });
  return { S, api, storage, accountStore, toasts, confirms, screens, saved, modal, HOME_WATCH, handlers };
}
const prog = (over = {}) => ({ id: 'p1', name: 'ETF Monde', freq: 'month', day: 5, from: '2026-01-10', mode: 'amt', done: {},
  lines: [{ ticker: 'CW8', name: 'MSCI World', accId: 'pea', amount: 1000, type: 'ETF' }], ...over });

describe('DCA : chargement', () => {
  it('se charge sans les règles des comptes (account-rules.ts vient après dans la page) : rien n\'est lu à l\'évaluation', () => {
    const el = () => ({ classList: { add() {}, remove() {} }, addEventListener() {} });
    expect(() => loadClassic('js/features/dca.ts', {
      globals: { S: { isDemo: false, dca: { v: 2, programs: [], goals: [] } }, HOME_WATCH: {}, SCREEN_BIND: {}, registerModal() {}, document: { ...fakeDocument(), getElementById: el } },
      exports: ['renderDca'],
    })).not.toThrow();
  });
});

describe('DCA : stockage et migration', () => {
  it('un slot par mode', () => {
    const t = setup();
    expect(t.api.dcaKey()).toBe('patrimoine-dca-real');
    t.S.isDemo = true;
    expect(t.api.dcaKey()).toBe('patrimoine-dca-demo');
  });
  it('charge les DCA, objectifs et hypothèses (validées)', () => {
    const t = setup();
    t.storage.setItem('patrimoine-dca-real', JSON.stringify({ v: 2, programs: [prog()], goals: [{ id: 'g1', name: 'Apport', target: 100, date: '2030-01-01' }], projection: { rl: 3, rr: 999 } }));
    t.api.loadDca();
    expect(t.S.dca.programs.map(p => p.id)).toEqual(['p1']);
    expect(t.S.dca.goals).toHaveLength(1);
    expect(t.S.dca.projection).toEqual({ rl: 3, rr: 7 });
    expect(t.api.dcaLoadError()).toBe('');
  });
  it('ancien plan unique : migré en un DCA mensuel et ÉCRIT aussitôt en v2 (échéances suivantes visibles sans modification)', () => {
    const t = setup();
    const v1 = JSON.stringify({ plans: [{ from: '2025-01-01', budget: 300, day: 5, lines: [{ ticker: 'CW8', weight: 100, color: '#1' }] }], goals: [] });
    t.storage.setItem('patrimoine-dca-real', v1);
    t.api.loadDca();
    expect(t.S.dca.programs).toHaveLength(1);
    expect(t.S.dca.programs[0]).toMatchObject({ name: 'Mon DCA', freq: 'month', day: 5, trackFrom: addDays(TODAY, 1) });
    expect(t.S.dca.programs[0].lines[0]).toMatchObject({ ticker: 'CW8', amount: 300, accId: '' });
    const stored = JSON.parse(t.storage.getItem('patrimoine-dca-real'));
    expect(stored.v).toBe(2);
    expect(stored.programs[0].trackFrom).toBe(addDays(TODAY, 1));
  });
  it('plan migré : le suivi part de la date de migration, pas de chaque ouverture (retour d\'Alexandre #48)', () => {
    const t = setup();
    const MIG = addDays(TODAY, -40);
    // état écrit lors d'une migration 40 jours plus tôt : une échéance mensuelle est tombée depuis
    t.storage.setItem('patrimoine-dca-real', JSON.stringify(calc.dcaMigrate({ plans: [{ from: '2025-01-01', budget: 300, day: Number(addDays(TODAY, -10).slice(8)), lines: [{ ticker: 'CW8', weight: 100 }] }], goals: [] }, MIG)));
    t.api.loadDca();
    expect(calc.dcaPending(t.S.dca.programs[0], TODAY).length).toBeGreaterThanOrEqual(1);
    t.api.loadDca();   // nouvelle ouverture : rien n'est recalculé
    expect(t.S.dca.programs[0].trackFrom).toBe(addDays(MIG, 1));
  });
  it('quota plein pendant la migration : le DCA reste utilisable en mémoire', () => {
    const t = setup();
    const v1 = JSON.stringify({ plans: [{ from: '2025-01-01', budget: 300, day: 5, lines: [{ ticker: 'CW8', weight: 100 }] }], goals: [] });
    t.storage.setItem('patrimoine-dca-real', v1); t.storage.fail = true;
    t.api.loadDca();
    expect(t.S.dca.programs).toHaveLength(1);
    expect(t.storage.getItem('patrimoine-dca-real')).toBe(v1);
  });
  it('ancien slot unique (avant 1.11.97) : migré vers le mode courant', () => {
    const t = setup();
    t.storage.setItem('patrimoine-dca', JSON.stringify({ plans: [], goals: [] }));
    t.api.loadDca();
    expect(t.storage.getItem('patrimoine-dca')).toBeNull();
    expect(t.storage.getItem('patrimoine-dca-real')).not.toBeNull();
  });
  describe('données illisibles : jamais écrasées', () => {
    it.each([
      ['JSON invalide', '{x', 'JSON invalide'],
      ['ancien format abîmé', JSON.stringify({ plans: [{ from: 'x' }] }), "plan n°1 : date d'effet invalide"],
      ['nouveau format abîmé', JSON.stringify({ v: 2, programs: [prog({ freq: 'x' })] }), 'Investissement programmé n°1 : fréquence invalide'],
    ])('%s : erreur affichée, enregistrement bloqué, données intactes', (_, raw, msg) => {
      const t = setup();
      t.storage.setItem('patrimoine-dca-real', raw);
      t.api.loadDca();
      expect(t.api.dcaLoadError()).toBe(msg);
      expect(t.api.dcaCommit(() => { t.S.dca.goals.push({}); })).toBe(false);
      expect(t.storage.getItem('patrimoine-dca-real')).toBe(raw);
      expect(t.api.renderDca()).toContain('Données des investissements programmés illisibles');
    });
  });
  it('écriture impossible (quota) : l\'état précédent est restauré', () => {
    const t = setup();
    t.S.dca.programs = [prog()];
    t.storage.fail = true;
    expect(t.api.dcaCommit(() => { t.S.dca.programs = []; })).toBe(false);
    expect(t.S.dca.programs).toHaveLength(1);
    expect(t.toasts.at(-1)).toContain('quota plein');
  });
});

describe('DCA : comptes et titres proposés', () => {
  it('comptes d\'investissement seulement, et règles du compte (crypto sur un compte crypto ; ETF américain accepté sur le PEA)', () => {
    const t = setup();
    expect(t.api.dcaLineAccounts({}).map(a => a.id)).toEqual(['pea', 'cto', 'cry']);
    expect(t.api.dcaLineAccounts({ type: 'Crypto' }).map(a => a.id)).toEqual(['cry']);
    expect(t.api.dcaLineAccounts({ type: 'ETF', country: 'USA' }).map(a => a.id)).toEqual(['pea', 'cto']);
    expect(t.api.dcaLineAccounts({ type: 'Action', country: 'USA' }).map(a => a.id)).toEqual(['cto']);
    expect(t.api.dcaLineAccounts({ type: 'Action', country: '' }).map(a => a.id)).toEqual(['pea', 'cto']);   // pays inconnu : demandé plus tard
  });
  it('compte suivi par une adresse crypto (self-custody) : jamais proposé (la blockchain fait foi)', () => {
    const t = setup();
    t.S.accounts.find(a => a.id === 'cry').wallets = [{ chain: 'btc', address: 'bc1q' }];
    expect(t.api.dcaLineAccounts({ type: 'Crypto' }).map(a => a.id)).toEqual([]);
  });
  it('compte proposé : où le titre est détenu, sinon le compte consulté', () => {
    const t = setup();
    t.S.accountId = 'cto';
    expect(t.api.dcaDefaultAccount({ ticker: 'CW8', type: 'ETF' })).toBe('pea');
    expect(t.api.dcaDefaultAccount({ ticker: 'AI', type: 'Action', country: 'France' })).toBe('cto');
  });
  it('suggestions : positions, base des titres, favoris (nom ou ticker)', () => {
    const t = setup();
    t.S.watchlist = [{ ticker: 'NVDA', name: 'Nvidia' }];
    expect(t.api.dcaSuggest('cw').map(x => [x.ticker, x.src])).toEqual([['CW8', 'pos']]);
    expect(t.api.dcaSuggest('liquide').map(x => [x.ticker, x.src])).toEqual([['AI', 'db']]);
    expect(t.api.dcaSuggest('nvid').map(x => [x.ticker, x.src])).toEqual([['NVDA', 'fav']]);
    expect(t.api.dcaSuggest('')).toEqual([]);
  });
});

describe('DCA : saisie', () => {
  const fill = (t, { name = 'ETF Monde', day = '5', from = '2026-12-05', budget } = {}) => {
    t.modal.f('#dca-name').value = name; t.modal.f('#dca-day').value = day; t.modal.f('#dca-from').value = from;
    if (budget !== undefined) t.modal.f('#dca-budget').value = budget;
    t.modal.f('#dca-total');
  };
  it('nouveau DCA en montants : titre choisi (compte proposé), enregistré avec ses échéances à suivre', () => {
    const t = setup();
    t.api.openDcaForm(); fill(t);
    t.modal.setLines([['', '']]);
    t.api.dcaPickLine(0, { ticker: 'AI', name: 'Air Liquide', type: 'Action', country: 'France', currency: 'EUR', src: 'db' });
    t.modal.setLines([['pea', '150']]);
    t.api.saveDcaForm();
    expect(t.toasts.at(-1)).toBe('Investissement programmé enregistré ✓');
    const p = t.S.dca.programs[0];
    expect(p).toMatchObject({ name: 'ETF Monde', freq: 'month', day: 5, from: '2026-12-05', mode: 'amt', trackFrom: '2026-12-05', done: {} });
    expect(p.lines).toEqual([{ ticker: 'AI', name: 'Air Liquide', accId: 'pea', type: 'Action', country: 'France', currency: 'EUR', amount: 150, pct: 100 }]);
    expect(p.budget).toBeUndefined();
  });
  it('retirer une ligne d\'un programme enregistré demande confirmation, puis elle disparaît à l\'enregistrement', () => {
    const t = setup({ dca: { v: 2, goals: [], programs: [prog({ lines: [
      { ticker: 'CW8', name: 'MSCI World', accId: 'pea', amount: 100, type: 'ETF' }, { ticker: 'AI', name: 'Air Liquide', accId: 'pea', amount: 50, type: 'Action' }] })] } });
    t.api.openDcaForm('p1'); fill(t);
    t.modal.setLines([['pea', '100'], ['pea', '50'], ['', '']]);
    const click = i => t.handlers['dca-modal-body'].click({ target: { closest: sel => (sel === '[data-ldel]' ? { dataset: { ldel: String(i) }, classList: { contains: () => false } } : null) } });
    click(1);
    expect(t.confirms).toHaveLength(1);
    expect(t.confirms[0].m).toBe("Retirer Air Liquide du programme ? La ligne sera supprimée à l'enregistrement.");
    t.confirms[0].cb();
    t.modal.setLines([['pea', '100'], ['', '']]);
    t.api.saveDcaForm();
    expect(t.S.dca.programs[0].lines.map(l => l.ticker)).toEqual(['CW8']);
  });
  it('en % : montants calculés au centime à partir du montant par échéance', () => {
    const t = setup();
    t.api.openDcaForm(); fill(t);
    t.modal.setLines([['', '']]);
    t.api.dcaPickLine(0, { ticker: 'CW8', name: 'MSCI World', type: 'ETF', src: 'pos' });
    t.modal.setLines([['pea', '100']]);
    t.api.switchDcaMode('pct');
    fill(t, { budget: '200' });
    t.modal.setLines([['pea', '100']]);
    t.api.saveDcaForm();
    expect(t.S.dca.programs[0]).toMatchObject({ mode: 'pct', budget: 200 });
    expect(t.S.dca.programs[0].lines[0]).toMatchObject({ amount: 200, pct: 100 });
  });
  it.each([
    ['sans nom', { name: '' }, [['pea', '10']], "Donnez un nom à l'investissement programmé"],
    ['sans compte', {}, [['', '10']], 'Choisissez le compte de chaque ligne'],
    ['montant vide', {}, [['pea', '']], 'Indiquez un montant pour chaque ligne'],
  ])('refuse : %s', (_, form, lines, msg) => {
    const t = setup();
    t.api.openDcaForm(); fill(t, form);
    t.modal.setLines([['', '']]);
    t.api.dcaPickLine(0, { ticker: 'AI', name: 'Air Liquide', type: 'Action', country: 'France', src: 'db' });
    t.modal.setLines(lines);
    t.api.saveDcaForm();
    expect(t.toasts.at(-1)).toBe(msg);
    expect(t.S.dca.programs).toEqual([]);
  });
  it('modifier garde l\'identifiant, l\'historique et les pauses ; reprise d\'un plan migré : compte proposé', () => {
    const t = setup();
    t.S.dca.programs = [prog({ done: { '2026-02-05': { status: 'done', amount: 900 } }, pauses: [{ from: '2026-05-01', to: '2026-06-01' }], lines: [{ ticker: 'CW8', name: 'MSCI World', accId: '', amount: 300, type: 'ETF' }] })];
    t.api.openDcaForm('p1');
    expect(t.modal.body.innerHTML).toContain('value="pea" selected');
    fill(t, { name: 'ETF Monde 2', from: '2026-01-10' });
    t.modal.setLines([['pea', '350']]);
    t.api.saveDcaForm();
    const p = t.S.dca.programs[0];
    expect(p).toMatchObject({ id: 'p1', name: 'ETF Monde 2', done: { '2026-02-05': { status: 'done', amount: 900 } }, pauses: [{ from: '2026-05-01', to: '2026-06-01' }] });
    expect(p.lines[0]).toMatchObject({ accId: 'pea', amount: 350 });
  });
});

describe('DCA : « C\'est fait »', () => {
  const due = () => prog({ from: addDays(TODAY, -40), day: Number(TODAY.slice(8)), trackFrom: TODAY });
  function book(t) {
    t.api.openDcaDone('p1');
    t.modal.setDone([[2, 500]]);
    t.modal.f('#dd-dep').checked = true;
    later(); t.api.saveDcaDone();
  }
  function reload(t) {
    const next = setup({}, t.storage);
    expect(next.accountStore.loadData()).toBe('loaded');
    next.api.loadDca();
    return next;
  }
  it.each(['absents', 'supprimés'])('valide sur les flux du compte au moment du clic (%s)', state => {
    const t = setup(), acc = t.S.accounts[0];
    t.S.dca.programs = [due()];
    if (state === 'absents') delete acc.cashflows;
    else acc.cashflows.push({ id: 'ancien', type: 'DEP', amount: 10, date: TODAY });
    t.api.openDcaDone('p1');
    if (state === 'supprimés') acc.cashflows.pop();
    t.modal.setDone([[2, 500]]);
    t.modal.f('#dd-dep').checked = true;
    later(); t.api.saveDcaDone();
    expect(acc.cashflows).toHaveLength(1);
    expect(acc.cashflows[0].amount).toBe(1000);
    expect(reload(t).S.accounts[0].cashflows).toEqual(acc.cashflows);
  });
  it('date d\'exécution modifiable : achats et apport à cette date, échéance marquée faite à sa date', () => {
    const t = setup(), acc = t.S.accounts[0];
    const p = due(); t.S.dca.programs = [p];
    t.api.openDcaDone('p1');
    expect(t.modal.body.innerHTML).toContain(`id="dd-exec" type="date" value="${TODAY}"`);
    t.modal.setDone([[2, 500]]);
    t.modal.f('#dd-dep').checked = true;
    const exec = addDays(TODAY, -3);
    t.modal.f('#dd-exec').value = exec;
    later(); t.api.saveDcaDone();
    const h = acc.holdings[0];
    expect(h.transactions.at(-1)).toEqual({ date: exec, type: 'BUY', qty: 2, price: 500 });
    expect(acc.cashflows.at(-1).date).toBe(exec);
    expect(t.S.dca.programs[0].done[TODAY]).toMatchObject({ status: 'done', amount: 1000, date: exec });
  });
  it('date d\'exécution dans le futur : refusée, rien n\'est enregistré', () => {
    const t = setup(), acc = t.S.accounts[0];
    t.S.dca.programs = [due()];
    t.api.openDcaDone('p1');
    t.modal.setDone([[2, 500]]);
    t.modal.f('#dd-exec').value = addDays(TODAY, 2);
    later(); t.api.saveDcaDone();
    expect(t.toasts.at(-1)).toBe("La date d'exécution ne peut pas être dans le futur");
    expect(acc.holdings[0].transactions).toHaveLength(1);
  });
  it('sans la branche des frais : pas de champ Frais, mouvement sans frais', () => {
    const t = setup();
    t.S.dca.programs = [due()];
    t.api.openDcaDone('p1');
    expect(t.modal.body.innerHTML).not.toContain('dd-f');
    t.api.openDcaForm('p1');
    expect(t.modal.body.innerHTML).not.toContain('data-dfee');
  });
  describe('frais (avec la branche des frais : accFeeEstimate)', () => {
    beforeEach(() => { globalThis.accFeeEstimate = (acc, amount) => (acc.id === 'pea' ? Math.max(1, Math.round(amount * 0.005 * 100) / 100) : null); });
    afterEach(() => { delete globalThis.accFeeEstimate; });
    it('proposés d\'après la tarification du compte, modifiables ; compris dans le PRU de l\'échéance, le montant et l\'apport', () => {
      const t = setup(), acc = t.S.accounts[0];
      t.S.dca.programs = [due()];
      t.api.openDcaDone('p1');
      expect(t.modal.body.innerHTML).toContain('class="form-input dd-f"');
      t.modal.setDone([[2, 500, '4,5']]);   // 5 € proposés (0,5 %), corrigés à 4,50 €
      t.modal.f('#dd-dep').checked = true;
      later(); t.api.saveDcaDone();
      expect(acc.holdings[0].transactions.at(-1)).toEqual({ date: TODAY, type: 'BUY', qty: 2, price: 500, fee: 4.5 });
      expect(acc.cashflows.at(-1).amount).toBe(1004.5);
      expect(t.S.dca.programs[0].done[TODAY]).toMatchObject({ amount: 1004.5, buys: [{ ticker: 'CW8', qty: 2, price: 500, fee: 4.5 }] });
    });
    it('frais du programme en % : enregistrés avec le programme, proposés à l\'échéance', () => {
      const t = setup();
      t.S.dca.programs = [due()];
      t.api.openDcaForm('p1');
      expect(t.modal.body.innerHTML).toContain('data-dfee="pct"');
      const click = mode => t.handlers['dca-modal-body'].click({ target: { closest: sel => (sel === '[data-dfee]' ? { dataset: { dfee: mode } } : null) } });
      t.modal.f('#dca-name').value = 'ETF Monde'; t.modal.f('#dca-day').value = '5'; t.modal.f('#dca-from').value = t.S.dca.programs[0].from;
      t.modal.setLines([['pea', '1000']]);
      click('pct');
      t.modal.f('#dca-fee').value = '0,2';
      t.modal.setLines([['pea', '1000']]);
      t.api.saveDcaForm();
      expect(t.S.dca.programs[0].fees).toEqual({ mode: 'pct', value: 0.2 });
    });
  });
  it('refus de la première écriture : réessai depuis la même saisie, références du compte et du titre conservées', () => {
    const t = setup();
    t.S.dca.programs = [due()];
    const account = t.S.accounts[0], holding = account.holdings[0], flows = account.cashflows;
    t.storage.fail = true;
    book(t);
    expect(t.storage.data.size).toBe(0);
    expect(t.S.dca.programs[0].done).toEqual({});
    expect(holding.transactions).toHaveLength(1);
    t.storage.fail = false;
    t.api.saveDcaDone();
    expect(t.S.accounts[0]).toBe(account);
    expect(account.holdings[0]).toBe(holding);
    expect(holding.transactions).toHaveLength(2);
    expect(account.cashflows).toBe(flows);
    expect(account.cashflows).toHaveLength(1);
  });
  it('refus du portefeuille : échéance disponible après rechargement, un seul achat et un seul apport après réessai', () => {
    const t = setup();
    t.S.dca.programs = [due()];
    t.accountStore.saveAccounts();
    t.api.saveDca();
    const original = t.storage.setItem.bind(t.storage);
    vi.spyOn(t.storage, 'setItem').mockImplementation((key, value) => {
      if (key === t.accountStore.STORE_ACCOUNTS) throw new Error('quota plein');
      original(key, value);
    });
    book(t);
    expect(t.toasts.at(-1)).toContain('non enregistrée');
    expect(t.S.accounts[0].holdings[0].transactions).toHaveLength(1);
    expect(t.S.dca.programs[0].done).toEqual({});
    const next = reload(t);
    expect(next.S.dca.programs[0].done).toEqual({});
    expect(next.S.accounts[0].cashflows).toEqual([]);
    t.storage.setItem.mockRestore();
    expect(next.api.saveDca()).toBe(true);
    expect(JSON.parse(t.storage.getItem(t.api.dcaKey()))).not.toHaveProperty('pendingPurchase');
    book(next);
    const final = reload(next);
    expect(final.S.accounts[0].holdings[0].transactions).toHaveLength(2);
    expect(final.S.accounts[0].cashflows).toHaveLength(1);
    expect(final.S.dca.programs[0].done[TODAY].status).toBe('done');
  });
  it('retrouvez l’échéance déjà payée si la dernière écriture DCA échoue', () => {
    const t = setup();
    t.S.dca.programs = [due()];
    const original = t.storage.setItem.bind(t.storage);
    vi.spyOn(t.storage, 'setItem').mockImplementation((key, value) => {
      if (key === t.api.dcaKey() && !JSON.parse(value).pendingPurchase) throw new Error('quota plein');
      original(key, value);
    });
    book(t);
    // Une synchro qui repasse par saveAccounts, puis un export/restauration
    // sur un autre appareil, conservent les deux moitiés du reçu.
    t.accountStore.saveAccounts();
    const backup = loadClassic('js/features/backup.ts', { exports: ['buildBackup', 'restoreBackup'] });
    const restored = memoryStorage();
    backup.restoreBackup(restored, backup.buildBackup(t.storage));
    const next = reload({ storage: restored });
    expect(next.S.accounts[0].holdings[0].transactions).toHaveLength(2);
    expect(next.S.accounts[0].cashflows).toHaveLength(1);
    expect(next.S.dca.programs[0].done[TODAY].status).toBe('done');
    expect(calc.dcaPending(next.S.dca.programs[0], TODAY)).toEqual([]);
  });
  it('quantité arrondie à l\'entier d\'après le cours connu ; achat ajouté à la position existante ; échéance faite', () => {
    const t = setup();
    t.S.dca.programs = [due()];
    t.api.openDcaDone('p1');
    expect(t.modal.body.innerHTML).toContain('class="form-input dd-q" type="text" inputmode="decimal" value="2"');   // 1000 € / 500 € = 2 parts
    t.modal.setDone([[2, 500]]); t.modal.f('#dd-total');
    later(); t.api.saveDcaDone();
    const h = t.S.accounts[0].holdings[0];
    expect(h.transactions.at(-1)).toEqual({ date: TODAY, type: 'BUY', qty: 2, price: 500 });
    expect(h.quantity).toBe(3);
    expect(t.S.dca.programs[0].done[TODAY]).toMatchObject({ status: 'done', amount: 1000, buys: [{ accId: 'pea', ticker: 'CW8', qty: 2, price: 500, currency: 'EUR' }] });
    expect(t.saved.data).toBe(1);
    expect(t.toasts.at(-1)).toBe('1 achat ajouté aux comptes ✓');
  });
  it('titre pas encore détenu : nouvelle position (nom, type, pays, secteur de la base) ; apport ajouté si coché', () => {
    const t = setup();
    t.S.dca.programs = [due()];
    t.S.dca.programs[0].lines = [{ ticker: 'AI', name: 'Air Liquide', accId: 'cto', amount: 300, type: 'Action', country: 'France' }];
    const holdings = t.S.accounts[1].holdings;
    t.api.openDcaDone('p1');
    t.modal.setDone([[2, 160]]); t.modal.f('#dd-total'); t.modal.f('#dd-dep').checked = true;
    later(); t.api.saveDcaDone();
    const h = t.S.accounts[1].holdings[0];
    expect(t.S.accounts[1].holdings).toBe(holdings);
    expect(h).toMatchObject({ ticker: 'AI', name: 'Air Liquide', type: 'Action', country: 'France', sector: 'Chimie', currency: 'EUR', quantity: 2 });
    expect(t.S.accounts[1].cashflows.at(-1)).toMatchObject({ date: TODAY, type: 'DEP', amount: 320, ccy: 'EUR', note: 'Investissement programmé ETF Monde' });
  });
  it('apport proposé et coché d\'office sur un compte sans apport ni achat (le premier virement d\'un DCA neuf) ; décoché : aucun apport', () => {
    const t = setup();
    t.S.dca.programs = [due()];
    t.S.accounts[0].holdings = [];   // PEA ouvert pour le DCA : aucun apport, aucun achat
    t.api.openDcaDone('p1');
    expect(t.modal.body.innerHTML).toContain('id="dd-dep" checked');
    expect(t.modal.body.innerHTML.includes('n\'a encore aucun apport')).toBe(false);
    t.modal.setDone([[2, 500]]); t.modal.f('#dd-total'); t.modal.f('#dd-dep').checked = true;   // faux DOM : l'état coché du HTML
    later(); t.api.saveDcaDone();
    expect(t.S.accounts[0].cashflows).toEqual([expect.objectContaining({ date: TODAY, type: 'DEP', amount: 1000, ccy: 'EUR', note: 'Investissement programmé ETF Monde' })]);
    // échéance suivante, case décochée : achat seul
    const t2 = setup();
    t2.S.dca.programs = [due()];
    t2.api.openDcaDone('p1');
    t2.modal.setDone([[2, 500]]); t2.modal.f('#dd-total'); t2.modal.f('#dd-dep').checked = false;
    later(); t2.api.saveDcaDone();
    expect(t2.S.accounts[0].cashflows).toEqual([]);
  });
  it('compte sans apport mais avec des achats déjà saisis : on le signale et la case « apport » reste décochée (le solde ne baisse pas)', () => {
    const t = setup();
    t.S.dca.programs = [due()];
    t.api.openDcaDone('p1');   // PEA : 1 × 450 € acheté, aucun apport
    expect(t.modal.body.innerHTML).toContain('« PEA » n\'a encore aucun apport : ses achats déjà saisis (450€)');
    expect(t.modal.body.innerHTML).toContain('id="dd-dep"');                 // toujours proposée
    expect(t.modal.body.innerHTML).not.toContain('id="dd-dep" checked');     // mais pas cochée d'office
    // validée telle quelle : achat seul, aucun apport, donc le compte ne bascule pas en liquidités négatives
    t.modal.setDone([[2, 500]]); t.modal.f('#dd-total'); t.modal.f('#dd-dep').checked = false;
    later(); t.api.saveDcaDone();
    expect(t.S.accounts[0].cashflows || []).toEqual([]);
    // cochée volontairement : l'apport de l'échéance est créé
    const t2 = setup();
    t2.S.dca.programs = [due()];
    t2.api.openDcaDone('p1');
    t2.modal.setDone([[2, 500]]); t2.modal.f('#dd-total'); t2.modal.f('#dd-dep').checked = true;
    later(); t2.api.saveDcaDone();
    expect(t2.S.accounts[0].cashflows).toEqual([expect.objectContaining({ type: 'DEP', amount: 1000 })]);
  });
  it('règles du compte vérifiées AVANT toute écriture (action américaine sur un PEA)', () => {
    const t = setup();
    t.S.dca.programs = [due()];
    t.S.dca.programs[0].lines = [{ ticker: 'AAPL', name: 'Apple', accId: 'pea', amount: 300, type: 'Action', country: 'USA' }];
    t.api.openDcaDone('p1');
    t.modal.setDone([[1, 200]]); t.modal.f('#dd-total');
    later(); t.api.saveDcaDone();
    expect(t.toasts.at(-1)).toBe('AAPL sur PEA : PEA : actions européennes uniquement');
    expect(t.S.dca.programs[0].done).toEqual({});
    expect(t.S.accounts[0].holdings).toHaveLength(1);
  });
  it('0 = pas d\'achat sur cette ligne ; quantité ou cours manquant : refusé', () => {
    const t = setup();
    t.S.dca.programs = [due()];
    t.api.openDcaDone('p1');
    t.modal.setDone([['', 500]]); t.modal.f('#dd-total');
    later(); t.api.saveDcaDone();
    expect(t.toasts.at(-1)).toBe('Quantité et cours requis pour chaque achat (0 = pas d\'achat)');
    t.modal.setDone([[0, 500]]);
    later(); t.api.saveDcaDone();
    expect(t.toasts.at(-1)).toContain('Sauter cette échéance');
    expect(t.S.dca.programs[0].done).toEqual({});
  });
  it('sauter : échéance marquée sans achat ; les échéances oubliées s\'enchaînent', () => {
    const t = setup();
    t.S.dca.programs = [prog({ freq: 'week', day: 1, from: addDays(TODAY, -30), trackFrom: addDays(TODAY, -30) })];
    const pend = () => calc.dcaPending(t.S.dca.programs[0], TODAY);
    const before = pend().length;
    expect(before).toBeGreaterThanOrEqual(4);
    t.api.openDcaDone('p1');
    t.modal.setDone([[0, 500]]); t.modal.f('#dd-total');
    later(); t.api.skipDcaDone();
    expect(pend().length).toBe(before - 1);
    expect(Object.values(t.S.dca.programs[0].done)[0].status).toBe('skipped');
    expect(t.modal.body.innerHTML).toContain("C'est fait : ETF Monde");   // la suivante s'ouvre
  });
  it('compte non choisi (plan migré) : renvoie au détail pour le choisir', () => {
    const t = setup();
    t.S.dca.programs = [due()];
    t.S.dca.programs[0].lines[0].accId = '';
    t.api.openDcaDone('p1');
    expect(t.toasts.at(-1)).toContain('Choisissez d\'abord le compte');
  });
});

describe('« C\'est fait » : double appui (retour d\'Alexandre #48)', () => {
  const due2 = () => prog({ freq: 'week', day: 1, from: addDays(TODAY, -30), trackFrom: addDays(TODAY, -30) });
  it('double appui sur « Valider » : une seule échéance validée, la suivante n\'est pas touchée', () => {
    const t = setup();
    t.S.dca.programs = [due2()];
    const n0 = calc.dcaPending(t.S.dca.programs[0], TODAY).length;
    t.api.openDcaDone('p1');
    t.modal.setDone([[2, 500]]); t.modal.f('#dd-total');
    later(); t.api.saveDcaDone();
    t.modal.setDone([[2, 500]]);
    later(50); t.api.saveDcaDone();            // 2e appui, 50 ms après : la fenêtre enchaînée l'ignore
    expect(calc.dcaPending(t.S.dca.programs[0], TODAY).length).toBe(n0 - 1);
    expect(t.S.accounts[0].holdings[0].transactions.filter(x => x.qty === 2)).toHaveLength(1);
    later(1000); t.api.saveDcaDone();          // appui volontaire ensuite : l'échéance suivante est validée
    expect(calc.dcaPending(t.S.dca.programs[0], TODAY).length).toBe(n0 - 2);
  });
  it('double appui sur « Sauter » : une seule échéance sautée', () => {
    const t = setup();
    t.S.dca.programs = [due2()];
    const n0 = calc.dcaPending(t.S.dca.programs[0], TODAY).length;
    t.api.openDcaDone('p1');
    later(); t.api.skipDcaDone(); later(30); t.api.skipDcaDone();
    expect(calc.dcaPending(t.S.dca.programs[0], TODAY).length).toBe(n0 - 1);
  });
  it('même fenêtre rappelée après validation (échéance déjà traitée) : rien ne se passe', () => {
    const t = setup();
    t.S.dca.programs = [prog({ from: addDays(TODAY, -40), day: Number(TODAY.slice(8)), trackFrom: TODAY })];
    t.api.openDcaDone('p1');
    t.modal.setDone([[2, 500]]); t.modal.f('#dd-total');
    later(); t.api.saveDcaDone();
    const n = t.S.accounts[0].holdings[0].transactions.length;
    later(); t.api.saveDcaDone();
    expect(t.S.accounts[0].holdings[0].transactions.length).toBe(n);
  });
});

describe('DCA : écrans, accueil, projection', () => {
  it('sans DCA : invitation et bouton « Nouveau DCA » ; les objectifs ne sont plus dans la liste mais avec la projection', () => {
    const t = setup();
    const html = t.api.renderDca();
    expect(html).toContain('Aucun investissement programmé');
    expect(html).toContain('+ Nouvel investissement programmé');
    expect(html).not.toContain('js-goal-add');
    expect(html).toContain('data-go-synth');
    const proj = t.api.renderDcaProjectionNow();
    expect(proj).toContain('Objectifs');
    expect(proj).toContain('js-goal-add');
  });
  it('liste : total mensuel équivalent, investi, bandeau « C\'est fait », cartes par état', () => {
    const t = setup();
    t.S.dca.programs = [
      prog({ from: addDays(TODAY, -40), day: Number(TODAY.slice(8)), trackFrom: TODAY, done: { '2020-01-05': { status: 'done', amount: 250 } } }),
      prog({ id: 'p2', name: 'Crypto', freq: 'week', day: 1, from: addDays(TODAY, 1), lines: [{ ticker: 'BTC', name: 'Bitcoin', accId: 'cto', amount: 30 }] }),
      prog({ id: 'p3', name: 'Or', pauses: [{ from: addDays(TODAY, -1) }] }),
    ];
    const html = t.api.renderDca();
    expect(html).toContain('Par mois (équivalent)');
    expect(html).toContain('Échéance du jour : ETF Monde');
    expect(html).toContain('data-done="p1"');
    expect(html).toContain('En cours · 2');
    expect(html).toContain('En pause · 1');
    expect(html).toContain('Chaque lundi');
    expect(html).toContain('250€');
  });
  it('détail : répartition avec compte, totaux, historique, pause / arrêt', () => {
    const t = setup();
    t.S.dca.programs = [prog({ done: { '2026-02-05': { status: 'done', amount: 999 }, '2026-03-05': { status: 'skipped' } } })];
    const el = { querySelector: () => null, querySelectorAll: sel => (sel === '[data-dca]' ? [{ dataset: { dca: 'p1' }, addEventListener(_, fn) { fn(); } }] : []), scrollTop: 0 };
    t.api.SCREEN_BIND.dca(el);
    const html = t.api.renderDca();
    expect(html).toContain('<back Investissements programmés>');
    expect(html).toContain('MSCI World');
    expect(html).toContain('CW8 · PEA');
    expect(html).toContain('1 faite · 1 sautée');
    expect(html).toContain('Mettre en pause');
    expect(html).toContain('data-undo="2026-03-05"');
  });
  it('accueil : échéance à valider (alerte si en retard), sinon prochaine dans 7 jours', () => {
    const t = setup();
    t.S.dca.programs = [prog({ freq: 'week', day: 1, from: addDays(TODAY, -20), trackFrom: addDays(TODAY, -20) })];
    const w = t.HOME_WATCH.dca();
    expect(w[0]).toMatchObject({ level: 'alert', go: 'dca' });
    expect(w[0].text).toContain('échéances à valider');
    t.S.dca.programs = [prog({ freq: 'week', day: 1, from: addDays(TODAY, 1) })];
    expect(t.HOME_WATCH.dca()[0]).toMatchObject({ level: 'info' });
  });
  it('projection indisponible : les objectifs de patrimoine restent affichés', () => {
    const t = setup();
    t.S.dca.goals = [{ id: 'g1', name: 'Apport maison', amount: 50000, date: '2035-01-01' }];
    t.S.accounts = null;
    const html = t.api.renderDcaProjectionNow();
    expect(html).toContain('Projection indisponible');
    expect(html).toContain('js-goal-add');
  });
  it('objectif enregistré ou supprimé : l écran affiché est redessiné sans remonter en haut (Synthèse : section tout en bas)', () => {
    const src = readFileSync('src/js/features/dca.ts', 'utf8');
    expect(src.match(/_dcaRerender\(\)/g).length).toBeGreaterThanOrEqual(2);
    expect(src).toContain("renderKeepScroll(S.screen)");
  });
  it('projection : total mensuel des DCA actifs ; sans DCA, projection sans versements', () => {
    const t = setup();
    expect(t.api.renderDcaProjectionNow()).toContain('Aucun investissement programmé actif : projection sans versements.');
    t.S.dca.programs = [prog({ freq: 'quarter', from: '2020-01-01' })];
    const html = t.api.renderDcaProjectionNow();
    expect(html).toContain('Investi chaque mois (équivalent)');
    expect(html).toContain('333.33€');
    expect((html.match(/class="dca-proj-row"/g) || [])).toHaveLength(6);
  });
});
