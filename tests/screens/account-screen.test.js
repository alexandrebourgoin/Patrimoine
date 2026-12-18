import { describe, it, expect, vi, afterEach } from 'vitest';
import { loadClassic } from '../helpers/load-classic.js';
import { appFmt, FX } from '../helpers/app-fmt.js';
import { parseHTML, El } from '../helpers/mini-dom.js';

// Écran d'un compte (js/screens/account.ts) : en-tête, liste des positions (recherche, tri, ordres, cours obsolètes), relevé des
// mouvements, suppression d'une position, tirer-pour-actualiser, choix de l'indice, boutons. Les modules purs (performance, enveloppe
// fiscale, indices, règles de comptes) sont les VRAIS fichiers ; services, fenêtres et graphiques sont des doublures qui enregistrent leurs appels.

const PU = globalThis.PU;
const rules = loadClassic('js/features/account-rules.ts', { exports: ['accToReclassify', 'accRetiredHint', 'ACCOUNT_TYPES'] });
const perf = loadClassic('js/features/account-perf.ts', { exports: ['accFlows', 'accPerfInfo', 'accPerfSummary', 'accPerfPct', 'accValueOnDay', '_apDay', '_apPye', '_apFirstDay'] });
const loan = loadClassic('js/features/loan-calc.ts', { exports: ['loanAddMonths'] });
const tax = loadClassic('js/features/tax-envelope.ts', { globals: { ...perf, ...loan }, exports: ['taxEnvelopeInfo', 'taxMilestonesSoon'] });
const bench = loadClassic('js/features/benchmark.ts', { globals: { S: {} }, exports: ['BENCHMARKS', 'accBenchmarkKey', 'benchNeedsFx', 'benchFx', 'benchSeries', 'benchRet', 'benchCovers', '_benchTried'] });
const savings = loadClassic('js/features/savings.ts', { globals: { S: {} }, exports: ['savingsView', 'isSavingsAccount'] });
const types = loadClassic('js/features/account-type-rules.ts', { globals: { ...perf }, exports: ['accTypeScreenRule', 'accMoveLabel', 'accHoldingsTitle', 'accAvailability', 'accTransmission', 'accYearDeposits', 'accSplitAV', 'accTypeScreenProblems'] });
const PEA = "Plan d'Épargne en Actions (PEA)", CTO = 'Compte-Titres Ordinaire', LA = 'Livret A';

const NOW = new Date(2026, 5, 15, 12);   // 15 juin 2026
const buy = (qty, price, date) => ({ date, type: 'BUY', qty, price });
const sell = (qty, price, date) => ({ date, type: 'SELL', qty, price });
const div = (qty, price, date) => ({ date, type: 'DIV', qty, price });
const hold = (o = {}) => ({ id: 'h1', ticker: 'AIR', name: 'Airbus', type: 'Action', currency: 'EUR', country: 'France', sector: 'Industrie', quantity: 10, avgBuyPrice: 100, currentPrice: 150,
  value: 1500, valueRef: 1500, pnl: 500, pnlPct: 50, quoteAt: NOW.getTime() - 60000, transactions: [buy(10, 100, '2025-01-10')], ...o });

function make({ acc: a = {}, S: s = {}, orders = [], hist = {}, benchTried = {}, ls = {} } = {}) {
  const acc = { id: 'a1', name: 'Mon <PEA>', type: PEA, bank: 'Boursorama', currency: 'EUR', value: 2000, holdings: [hold(), hold({ id: 'h2', ticker: 'MC', name: 'LVMH', sector: 'Luxe', valueRef: 500, value: 500, pnl: -20, pnlPct: -4, currentPrice: 50, quantity: 10, avgBuyPrice: 52 })], cashflows: [], ...a };
  const S = { accounts: [acc], accountId: 'a1', screen: 'account', currency: 'EUR', privacy: false, search: '', sort: 'value', sortDir: -1, isDemo: false, ...s };
  const fm = appFmt(S), calls = [], rec = n => vi.fn((...a2) => { calls.push([n, ...a2]); });
  const els = {}; const el = id => (els[id] ??= new El('div', { id }));
  ['js-holds', 'js-hcnt', 'js-moves', 'js-mcnt', 'bm-bg', 'bm-sheet', 'bm-select', 'bm-ok'].forEach(el);
  const document = { getElementById: el, createElement: tag => new El(tag) };
  const store = { ...ls }; const localStorage = { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); } };
  const confirms = [], registered = [], fetches = [];
  const holdingClosedLocal = h => !!h && h.type !== 'Cash' && (h.transactions || []).length > 0 && !(Math.abs(+h.quantity || 0) > 1e-9);
  const g = {
    S, ...fm, SCREEN_BIND: {}, document, localStorage, ...rules, ...perf, ...tax, ...bench, ...savings, HOME_WATCH: {}, FX_RATES: FX, loadBenchmark: rec('loadBenchmark'),
    accShare: a2 => (a2.share || 100) / 100, accCash: (a2, upTo) => PU.accCash(a2, FX, S.currency, upTo), accSum: h => PU.accSum(h),
    _dayKey: d => PU.dayKey(d), _qtyOnDay: (h, day) => (h.transactions || []).reduce((q, t) => (t.date > day ? q : t.type === 'BUY' ? q + t.qty : t.type === 'SELL' ? Math.max(0, q - t.qty) : q), 0),
    getHistorySeries: k => hist[k] || null, backBarHTML: () => '<div id="js-back"></div>', accTypeBadgeHTML: t => `<i class="bdg">${t}</i>`, linkedChipHTML: () => '',
    bindLinkedAccount: rec('bindLinkedAccount'), bindWalletCard: rec('bindWalletCard'), renderSavingsAccount: a2 => `<div id="savings-view" data-id="${a2.id}"></div><div id="js-mcnt"></div><div id="js-moves"></div>`,
    priceStale: h => !!h._stale, priceAgeLabel: () => 'il y a 3 j', oaRead: () => ({ orders }),
    go: rec('go'), back: rec('back'), toast: rec('toast'), saveAccounts: rec('saveAccounts'), refreshMain: rec('refreshMain'), renderScreen: rec('renderScreen'),
    openPosModal: rec('openPosModal'), openCfModal: rec('openCfModal'), openCashAdjust: rec('openCashAdjust'), openRenameAcc: rec('openRenameAcc'),
    fetchLivePrices: async () => { fetches.push(1); }, openConfirm: (m, f) => confirms.push({ m, f }), registerModal: (id, fn) => registered.push([id, fn]),
    _drag: null, holdingClosedLocal,
  };
  const late = {};   // accNative vient de account.ts, chargé ensuite
  const D = loadClassic('js/screens/account-details.ts', { globals: { ...g, ...types, isFondsEuros: h => h.type === 'Fonds euros', accNative: (...a2) => late.accNative(...a2) },
    exports: ['accDetailsOpen', 'accOptionalCardHTML', 'accDetailsSetOpen', 'accTopCardsHTML', 'accActionsHTML', 'accDetailsHTML', 'bindAccDetails', 'accTypeBlocksHTML', 'bindAccTypeBlocks', 'accFlowsCardHTML', '_accBirthYear'] });
  Object.assign(g, types, D);
  const m = loadClassic('js/screens/account.ts', { globals: g, exports: ['renderAccount', 'renderHoldsHTML', 'renderMovesHTML', 'getFilteredHoldings', 'getAccountMoves', 'deleteHolding', 'initPTR',
    'accNative', 'accHeroValHTML', 'accCashDetailHTML', 'accEnvelopeHTML', 'accRetiredTypeHTML', 'accPerfCardHTML', 'accBenchHTML', 'accPerfPctNow', 'holdingClosed', 'openHoldings',
    'accountHoldingsShown', 'pendingOrderChipHTML', 'openBenchSheet', 'closeBenchSheet', 'MOVES_PAGE', 'setDrag: v => { _drag = v; }'] });
  late.accNative = m.accNative;
  const t = { S, acc, els, calls, D, confirms, registered, fetches, store, g, ...m, names: () => calls.map(c => c[0]) };
  t.mount = () => { t.html = m.renderAccount(); t.el = parseHTML(t.html); ['js-holds', 'js-hcnt', 'js-moves', 'js-mcnt'].forEach(id => { const real = t.el.querySelector('#' + id); if (real) els[id] = real; });
    g.SCREEN_BIND.account(t.el, 'account'); return t; };
  return t;
}
afterEach(() => { vi.useRealTimers(); });
const fake = () => { vi.useFakeTimers({ toFake: ['Date', 'setTimeout'] }); vi.setSystemTime(NOW); };
const cur = v => PU.fmtCur(v, 'EUR');

// ═══════════════════════════════════════════════
describe('Compte : en-tête', () => {
  it('compte introuvable : écran vide ; livret sans titres : vue livret', () => {
    expect(make({ S: { accountId: 'zz' } }).renderAccount()).toBe('');
    const l = make({ acc: { type: LA, holdings: [], value: 500 } });
    expect(l.renderAccount()).toContain('id="savings-view"');
  });
  it('nom échappé, type · banque, valeur, pastille du type, étiquette observateur', () => {
    const dom = parseHTML(make({ acc: { observer: true } }).renderAccount());
    expect(dom.querySelector('.acc-hero').textContent).toContain('Mon <PEA>');
    expect(dom.querySelector('.acc-hero').textContent).toContain(`${PEA} · Boursorama`);
    expect(dom.querySelector('#js-acc-val').textContent).toBe(cur(2000));
    expect(dom.querySelector('.obs-tag').textContent).toBe('Obs.');
    expect(parseHTML(make().renderAccount()).querySelector('.obs-tag')).toBeNull();
  });
  it('devise du compte ≠ devise appli : montant natif en gros, contre-valeur dessous ; confidentialité', () => {
    const t = make({ acc: { currency: 'USD', value: 1000 } });
    expect(t.accHeroValHTML(t.acc)).toContain(PU.fmtNative(1000 * 1.08, 'USD'));
    expect(t.accHeroValHTML(t.acc)).toContain('≈ ' + cur(1000));
    expect(t.accNative(t.acc, 100)).toBe(PU.fmtNative(108, 'USD'));
    const p = make({ S: { privacy: true } });
    expect(p.accNative(p.acc, 100)).toContain('● ● ●');
  });
  it('compte joint : valeur à 100 % puis « Ma part »', () => {
    const t = make({ acc: { share: 50, value: 2000 } });
    expect(t.accHeroValHTML(t.acc)).toContain('Ma part (50 %) : ' + cur(1000));
    expect(make().accHeroValHTML(make().acc)).not.toContain('Ma part');
  });
  it('sans apport saisi : deux boutons (mouvements, régularisation), ni cartes Titres / Liquidités ni carte des flux', () => {
    const dom = parseHTML(make().renderAccount());
    expect(dom.querySelector('#js-cf-btn').textContent).toBe('+Apport / Retrait');
    expect(dom.querySelector('#js-ca-btn').textContent).toBe('⟲Régulariser les liquidités');
    expect(dom.querySelector('.acc-actions')).toBeTruthy();
    expect(dom.querySelectorAll('.acc-card-mini').length).toBe(0);
    expect(dom.textContent).not.toContain('Apport net');
  });
  it('avec apports : cartes Titres / Liquidités ; apport net et cumuls dans « Détails du compte »', () => {
    const t = make({ acc: { cashflows: [{ id: 'c1', date: '2025-01-01', type: 'DEP', amount: 3000 }, { id: 'c2', date: '2025-03-01', type: 'WIT', amount: 500 }], holdings: [hold({ valueRef: 1500 })] } });
    const dom = parseHTML(t.renderAccount());
    const cards = dom.querySelectorAll('.acc-card-mini').map(c => c.textContent);
    expect(cards[0]).toContain('Titres'); expect(cards[0]).toContain(cur(1500));
    expect(cards[1]).toContain('Liquidités');
    const det = dom.querySelector('#js-acc-details-body');
    expect(det.textContent).toContain('Apport net');
    expect(det.textContent).toContain('+' + cur(2500));
    expect(det.textContent).toContain('Apports cumulés');
    expect(det.textContent).toContain('Retraits cumulés');
  });
  it('« Détails du compte » : replié par défaut, le dernier choix est mémorisé pour tous les comptes', () => {
    const t = make({ acc: { cashflows: [{ id: 'c1', date: '2025-01-01', type: 'DEP', amount: 3000 }] } }).mount();
    expect(t.el.querySelector('#js-acc-details-body').getAttribute('hidden')).not.toBeNull();
    t.el.querySelector('#js-acc-details').click();
    expect(t.store['patrimoine-acc-details']).toBe('1');
    expect(t.el.querySelector('#js-acc-details-body').hidden).toBe(false);
    const again = make({ ls: { 'patrimoine-acc-details': '1' }, acc: { cashflows: [{ id: 'c1', date: '2025-01-01', type: 'DEP', amount: 3000 }] } });
    expect(parseHTML(again.renderAccount()).querySelector('#js-acc-details-body').getAttribute('hidden')).toBeNull();
  });
  it('plusieurs poches de liquidités : total « ≈ » puis chaque poche dans sa devise', () => {
    const t = make({ acc: { cashflows: [{ id: 'c1', date: '2025-01-01', type: 'DEP', amount: 1000, ccy: 'USD' }, { id: 'c2', date: '2025-02-01', type: 'DEP', amount: 3000 }] } });
    const card = parseHTML(t.renderAccount()).querySelectorAll('.acc-card-mini')[1].textContent;
    expect(card).toContain('Liquidités · 2 poches');
    expect(card).toContain('≈ ');
    expect(card).toContain('Euro'); expect(card).toContain('Dollar');
  });
  it('liquidités négatives : l\'avertissement reste visible hors du bloc replié', () => {
    const dom = parseHTML(make({ acc: { cashflows: [{ id: 'c1', date: '2025-01-01', type: 'DEP', amount: 100 }] } }).renderAccount());
    expect(dom.textContent).toContain('Liquidités négatives');
    expect(dom.querySelector('#js-acc-details-body').textContent).not.toContain('Liquidités négatives');
  });
  it('liquidités négatives : avertissement ; date de régularisation affichée', () => {
    const neg = make({ acc: { cashflows: [{ id: 'c1', date: '2025-01-01', type: 'DEP', amount: 100 }] } });
    expect(neg.renderAccount()).toContain('Liquidités négatives');
    const adj = make({ acc: { cashflows: [{ id: 'c1', date: '2025-01-01', type: 'DEP', amount: 9000 }], cashAdjust: [{ date: '2025-05-02', amount: 10 }] } });
    expect(adj.renderAccount()).not.toContain('Liquidités négatives');
  });
  it('recherche mémorisée : champ prérempli échappé et ✕ ; tri courant fléché ; barre « tirez pour actualiser »', () => {
    const dom = parseHTML(make({ S: { search: 'a"<b', sort: 'pnl', sortDir: 1 } }).renderAccount());
    expect(dom.querySelector('#js-search').getAttribute('value')).toBe('a"<b');
    expect(dom.querySelector('#js-clr')).toBeTruthy();
    expect(dom.querySelectorAll('.sort-pill').map(p => p.textContent)).toEqual(['Valeur', 'P&L € ↑', 'P&L %', 'Nom', 'Type']);
    expect(dom.querySelector('.sort-pill.on').dataset.sort).toBe('pnl');
    expect(dom.querySelector('#js-ptr')).toBeTruthy();
    expect(parseHTML(make().renderAccount()).querySelector('#js-clr')).toBeNull();
  });
  it('détail des poches de liquidités (plusieurs devises) et cumul des apports / retraits', () => {
    const t = make({ acc: { cashflows: [{ id: 'c1', date: '2025-01-01', type: 'DEP', amount: 1000, ccy: 'USD' }, { id: 'c2', date: '2025-02-01', type: 'DEP', amount: 500 }] } });
    const { perf: p } = { perf: perf.accPerfInfo(t.acc, { today: '2026-06-15', conv: (v, c) => PU.toRefCcy(v, c, FX, 'EUR'), value: 2000 }) };
    const html = t.accCashDetailHTML(t.acc, p);
    expect(html).toContain('Poches de liquidités');
    expect(html).toContain('Apports cumulés');
    expect(html).toContain('Retraits cumulés');
    expect(t.accCashDetailHTML(make().acc, null)).toBe('');
  });
  it('type retiré de la liste : bandeau avec conseil et deux actions ; type courant : rien', () => {
    const t = make({ acc: { type: 'Ancien type <x>' } });
    const html = t.accRetiredTypeHTML(t.acc);
    expect(html).toContain("Le type « Ancien type &lt;x&gt; » n'est plus proposé");
    expect(html).toContain('id="js-retype"');
    expect(html).toContain('id="js-keeptype"');
    t.acc.keepType = t.acc.type;                      // « Garder ce type » : le bandeau disparaît
    expect(t.accRetiredTypeHTML(t.acc)).toBe('');
    expect(make().accRetiredTypeHTML(make().acc)).toBe('');
  });
});

describe('Compte : carte performance et enveloppe fiscale', () => {
  const ctx = { today: '2026-06-15', conv: (v, c) => PU.toRefCcy(v, c, FX, 'EUR'), value: 2000 };
  const withFlows = (o = {}) => make({ acc: { cashflows: [{ id: 'c1', date: '2025-01-02', type: 'DEP', amount: 1500 }], ...o } });
  it('rien sans apport ; sinon carte YTD par défaut, avec la bascule YTD / Historique', () => {
    const t = withFlows(); const pf = perf.accPerfInfo(t.acc, ctx); const sm = perf.accPerfSummary(t.acc, pf, ctx, day => perf.accValueOnDay(t.acc, day, { qtyOnDay: t.g._qtyOnDay, closeOn: () => null, conv: ctx.conv, cashOn: () => 0 }));
    expect(t.accPerfCardHTML(t.acc, null, null)).toBe('');
    const html = t.accPerfCardHTML(t.acc, pf, sm);
    expect(html).toContain('Performance YTD');
    expect(html).toContain('data-pm="ytd"');
    expect(html).toContain('data-pm="all"');
  });
  it('mode « Historique » mémorisé dans le navigateur : titre, date de départ', () => {
    const t = withFlows(); t.store.accPerfMode = 'all';
    const pf = perf.accPerfInfo(t.acc, ctx); const sm = perf.accPerfSummary(t.acc, pf, ctx, () => 1000);
    const html = t.accPerfCardHTML(t.acc, pf, sm);
    expect(html).toContain('Performance historique');
    expect(html).toContain('Depuis le ' + PU.fmtDate('2025-01-02'));
  });
  it('enveloppe fiscale d\'un PEA : jalon des 5 ans et plafond de versements', () => {
    fake();
    const t = withFlows({ startDate: '2020-03-01' });
    const html = t.accEnvelopeHTML(t.acc);
    expect(html).toContain('Enveloppe fiscale · PEA');
    expect(html).toContain('✓ 5 ans atteints le ' + PU.fmtDate('2025-03-01'));
    expect(html).toContain('Versements');
    expect(html).toContain('Reste');
  });
  it('enveloppe fiscale : jalon à venir avec le temps restant ; date d\'ouverture absente : invitation à la saisir', () => {
    fake();
    const soon = withFlows({ startDate: '2021-08-01' });             // 5 ans le 1er août 2026 : 47 jours
    expect(soon.accEnvelopeHTML(soon.acc)).toMatch(/5 ans le .*2026 · encore 47 j/);
    const later = withFlows({ startDate: '2022-03-01' });            // 5 ans le 1er mars 2027 : ~9 mois
    expect(later.accEnvelopeHTML(later.acc)).toMatch(/encore \d+ mois/);
    const none = make({ acc: { type: PEA, holdings: [], cashflows: [] } });
    expect(none.accEnvelopeHTML(none.acc)).toContain('Enveloppe fiscale · PEA');
  });
  it('type sans enveloppe : rien', () => {
    const t = make({ acc: { type: CTO } });
    expect(t.accEnvelopeHTML(t.acc)).toBe('');
  });
  it('« À surveiller » : jalon fiscal dans les 90 jours', () => {
    fake();
    const t = make({ acc: { startDate: '2021-07-20' } });
    const items = t.g.HOME_WATCH.taxEnvelope();
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ level: 'info', go: 'account', accountId: 'a1' });
    expect(items[0].text).toContain('PEA « Mon <PEA> » : 5 ans le');
  });
  it('comparaison à un indice : puce « Comparer à un indice » sans indice ; en attente du chargement ; tableau quand la série couvre la période', () => {
    fake();
    const none = make({ acc: { type: CTO } });
    expect(none.accBenchHTML(none.acc, null, null)).toContain('Comparer à un indice');
    const t = withFlows();                               // PEA → CAC 40 par défaut
    const pf = perf.accPerfInfo(t.acc, ctx), sm = perf.accPerfSummary(t.acc, pf, ctx, () => 1000);
    expect(t.accBenchHTML(t.acc, null, null)).toContain('Ajoutez un apport pour comparer');
    expect(t.accBenchHTML(t.acc, pf, sm)).toContain('chargement de l\'indice');
    const withSeries = make({ acc: { cashflows: [{ id: 'c1', date: '2025-01-02', type: 'DEP', amount: 1500 }] }, hist: { 'IDX:CAC40': { series: [{ d: '2025-01-02', c: 100 }, { d: '2026-06-01', c: 120 }] } } });
    const html = withSeries.accBenchHTML(withSeries.acc, pf, sm);
    expect(html).toContain('Indice : CAC 40');
    expect(html).toContain('Écart');
    expect(html).toContain('pts');
    const tried = make({ acc: { cashflows: [{ id: 'c1', date: '2025-01-02', type: 'DEP', amount: 1500 }] } });
    bench._benchTried[`CAC40|${sm.t0}`] = true;
    expect(tried.accBenchHTML(tried.acc, pf, sm)).toContain('indice indisponible');
    delete bench._benchTried[`CAC40|${sm.t0}`];
  });
});

// ═══════════════════════════════════════════════
describe('Compte : positions', () => {
  it('positions soldées masquées (sauf ordre limite en attente) ; filtrez par nom ou ticker', () => {
    const closed = hold({ id: 'h3', ticker: 'OLD', name: 'Ancien', quantity: 0, transactions: [buy(1, 10, '2024-01-01'), sell(1, 12, '2024-02-01')] });
    const t = make({ acc: { holdings: [hold(), closed] } });
    expect(t.openHoldings(t.acc.holdings).map(h => h.id)).toEqual(['h1']);
    expect(t.getFilteredHoldings(t.acc).map(h => h.id)).toEqual(['h1']);
    const ordered = make({ acc: { holdings: [hold(), closed] }, orders: [{ accId: 'a1', holdId: 'h3', type: 'BUY', qty: 1, limit: 9 }] });
    expect(ordered.accountHoldingsShown(ordered.acc).map(h => h.id)).toEqual(['h1', 'h3']);
    const f = make({ S: { search: 'lvm' } }); expect(f.getFilteredHoldings(f.acc).map(h => h.id)).toEqual(['h2']);
    const g = make({ S: { search: 'AIR' } }); expect(g.getFilteredHoldings(g.acc).map(h => h.id)).toEqual(['h1']);
  });
  it('tri : par valeur décroissante par défaut, par nom croissant, par P&L % ; sens inversable', () => {
    const t = make(); const ids = () => t.getFilteredHoldings(t.acc).map(h => h.id);
    expect(ids()).toEqual(['h1', 'h2']);
    t.S.sortDir = 1; expect(ids()).toEqual(['h2', 'h1']);
    t.S.sort = 'name'; t.S.sortDir = 1; expect(ids()).toEqual(['h1', 'h2']);   // Airbus < LVMH
    t.S.sortDir = -1; expect(ids()).toEqual(['h2', 'h1']);
    t.S.sort = 'pnlPct'; t.S.sortDir = -1; expect(ids()).toEqual(['h1', 'h2']);
  });
  it('liste : compteur « n valeur(s) », ligne avec ticker, nom, valeur, poids dans le compte, quantité × cours · type, performance', () => {
    const t = make(); t.renderHoldsHTML(t.acc);
    expect(t.els['js-hcnt'].textContent).toBe('2 valeurs');
    const dom = parseHTML(t.els['js-holds'].innerHTML);
    const row = dom.querySelector('[data-hid="h1"]');
    expect(row.querySelector('.ticker').textContent).toBe('AIR');
    expect(row.textContent).toContain('Airbus');
    expect(row.textContent).toContain(cur(1500));
    expect(row.textContent).toContain('75.0%');            // 1500 / 2000
    expect(row.textContent).toContain('10 × ' + PU.fmtNative(150, 'EUR') + ' · Action');
    expect(row.textContent).toContain(PU.fmtPct(50));
    expect(dom.querySelector('[data-hid="h2"]').textContent).toContain(PU.fmtPct(-4));
    const one = make({ acc: { holdings: [hold()] } }); one.renderHoldsHTML(one.acc);
    expect(one.els['js-hcnt'].textContent).toBe('1 valeur');
  });
  it('poids : 0 % pour un compte sans valeur ; valeur de la position à défaut de valueRef ; confidentialité', () => {
    const z = make({ acc: { value: 0 } }); z.renderHoldsHTML(z.acc);
    expect(z.els['js-holds'].innerHTML).toContain('>0%<');
    const nr = make({ acc: { holdings: [hold({ valueRef: undefined, value: 321 })] } }); nr.renderHoldsHTML(nr.acc);
    expect(nr.els['js-holds'].innerHTML).toContain(cur(321));
    const p = make({ S: { privacy: true } }); p.renderHoldsHTML(p.acc);
    expect(p.els['js-holds'].innerHTML).toContain('● ● ●');
    expect(p.els['js-holds'].innerHTML).not.toContain(cur(1500));
  });
  it('cours obsolète : ligne en rouge avec « ⚠ cours obsolète » et l\'ancienneté au survol', () => {
    const t = make({ acc: { holdings: [hold({ _stale: true })] } }); t.renderHoldsHTML(t.acc);
    expect(t.els['js-holds'].innerHTML).toContain('⚠ cours obsolète');
    expect(t.els['js-holds'].innerHTML).toContain('title="Cours non synchronisé (il y a 3 j)"');
    const ok = make(); ok.renderHoldsHTML(ok.acc);
    expect(ok.els['js-holds'].innerHTML).not.toContain('obsolète');
  });
  it('ordre en cours : pastille « Achat » / « Vente » ou « n ordres », détail échappé', () => {
    const o = (type, id = 'h1') => ({ accId: 'a1', holdId: id, type, qty: 2, limit: 99 });
    const a = make({ orders: [o('BUY')] }); a.renderHoldsHTML(a.acc);
    expect(a.els['js-holds'].innerHTML).toContain('⏱ Achat');
    const b = make({ orders: [o('SELL'), o('BUY')] }); b.renderHoldsHTML(b.acc);
    expect(b.els['js-holds'].innerHTML).toContain('⏱ 2 ordres');
    expect(b.els['js-holds'].innerHTML).toContain('Vente 2 à');
    expect(b.pendingOrderChipHTML([], 'EUR')).toBe('');
    const other = make({ orders: [{ accId: 'autre', holdId: 'h1', type: 'BUY', qty: 1, limit: 1 }] }); other.renderHoldsHTML(other.acc);
    expect(other.els['js-holds'].innerHTML).not.toContain('⏱');
  });
  it('compte sans aucun titre : ni recherche ni tri, message pour en ajouter (12/12)', () => {
    const t = make({ acc: { holdings: [] } });
    const dom = parseHTML(t.renderAccount());
    expect(dom.querySelector('#js-search')).toBeFalsy();
    expect(dom.querySelectorAll('.sort-pill').length).toBe(0);
    expect(dom.querySelector('#js-add-hold')).toBeTruthy();
    t.renderHoldsHTML(t.acc);
    expect(t.els['js-holds'].innerHTML).toContain('Aucun titre sur ce compte');
  });
  it('aucune valeur ne correspond : « Aucun résultat » ; le relevé est tout de même redessiné', () => {
    const t = make({ S: { search: 'zzz' } }); t.renderHoldsHTML(t.acc);
    expect(t.els['js-holds'].innerHTML).toContain('Aucun résultat');
    expect(t.els['js-hcnt'].textContent).toBe('0 valeurs');   // l'appli met le pluriel dès 0
    expect(t.els['js-moves'].innerHTML).toContain('Aucun mouvement pour cette recherche');
  });
  it('toucher une ligne : ouvrez la fiche du titre', () => {
    const t = make(); t.renderHoldsHTML(t.acc);
    t.els['js-holds'].querySelector('[data-hid="h2"]').click();
    expect(t.S.holdingId).toBe('h2');
    expect(t.calls).toEqual([['go', 'stock']]);
  });
});

describe('Compte : relevé des mouvements', () => {
  const rich = () => make({ acc: {
    holdings: [hold({ transactions: [buy(10, 100, '2025-01-10'), div(10, 2, '2025-09-10')] }), hold({ id: 'h2', ticker: 'MC', name: 'LVMH', transactions: [buy(2, 400, '2025-03-05'), sell(1, 450, '2025-06-20')] })],
    cashflows: [{ id: 'c1', date: '2025-02-01', type: 'DEP', amount: 5000, note: 'Virement' }, { id: 'c2', date: '2025-07-01', type: 'WIT', amount: 200 }, { id: 'c3', date: '2025-12-31', type: 'INT', amount: 12 }] } });
  it('ordres et apports / retraits mêlés, du plus récent au plus ancien', () => {
    const t = rich(); const mv = t.getAccountMoves(t.acc);
    expect(mv.map(m => m.date)).toEqual(['2025-12-31', '2025-09-10', '2025-07-01', '2025-06-20', '2025-03-05', '2025-02-01', '2025-01-10']);
    expect(mv.map(m => m.kind)).toEqual(['INT', 'DIV', 'WIT', 'SELL', 'BUY', 'DEP', 'BUY']);
    expect(mv[0].label).toBe('Intérêts'); expect(mv[2].label).toBe('Retrait'); expect(mv[5].label).toBe('Apport');
    expect(mv[5].detail).toBe('Virement');
  });
  it('sur un livret, un versement s\'appelle « Versement »', () => {
    const t = make({ acc: { type: LA, holdings: [], cashflows: [{ id: 'c', date: '2025-01-01', type: 'DEP', amount: 100 }] } });
    expect(t.getAccountMoves(t.acc)[0].label).toBe('Versement');
    t.renderMovesHTML(t.acc);
    expect(t.els['js-moves'].textContent).toContain('Versement');
  });
  it('recherche : nom, ticker ou détail', () => {
    const t = rich();
    t.S.search = 'lvmh'; expect(t.getAccountMoves(t.acc)).toHaveLength(2);
    t.S.search = 'mc'; expect(t.getAccountMoves(t.acc)).toHaveLength(2);
    t.S.search = 'virement'; expect(t.getAccountMoves(t.acc)).toHaveLength(1);
  });
  it('lignes : type, signe, couleur, montant dans la devise ; compteur « n mouvement(s) »', () => {
    const t = rich(); t.renderMovesHTML(t.acc);
    expect(t.els['js-mcnt'].textContent).toBe('7 mouvements');
    const rows = parseHTML(t.els['js-moves'].innerHTML).querySelectorAll('.tx-item');
    expect(rows).toHaveLength(7);
    expect(rows[0].querySelector('.tx-dot').textContent).toBe('INT');
    expect(rows[0].textContent).toContain('+' + PU.fmtNative(12, 'EUR'));
    expect(rows[2].querySelector('.tx-dot').textContent).toBe('RE');
    expect(rows[2].textContent).toContain('−' + PU.fmtNative(200, 'EUR'));
    expect(rows[2].querySelector('.t-loss')).toBeTruthy();
    expect(rows[4].textContent).toContain('−' + PU.fmtNative(800, 'EUR'));    // achat : sortie d'argent
    expect(rows[1].textContent).toContain('Dividende');
    const one = make({ acc: { holdings: [], cashflows: [{ id: 'c', date: '2025-01-01', type: 'DEP', amount: 1 }] } }); one.renderMovesHTML(one.acc);
    expect(one.els['js-mcnt'].textContent).toBe('1 mouvement');
  });
  it('relevé vide : message selon le cas (compte, livret, recherche)', () => {
    const t = make({ acc: { holdings: [], cashflows: [] } }); t.renderMovesHTML(t.acc);
    expect(t.els['js-moves'].textContent).toContain('ajoutez un apport ou passez un ordre');
    const l = make({ acc: { type: LA, holdings: [], cashflows: [] } }); l.renderMovesHTML(l.acc);
    expect(l.els['js-moves'].textContent).toContain('ajoutez un versement ou les intérêts reçus');
    const s = make({ acc: { holdings: [], cashflows: [] }, S: { search: 'x' } }); s.renderMovesHTML(s.acc);
    expect(s.els['js-moves'].textContent).toContain('Aucun mouvement pour cette recherche');
  });
  it('libellés échappés', () => {
    const t = make({ acc: { holdings: [hold({ name: '<img onerror=1>', transactions: [buy(1, 1, '2025-01-01')] })] } }); t.renderMovesHTML(t.acc);
    expect(t.els['js-moves'].innerHTML).not.toContain('<img');
  });
  it('pagination : 15 premiers, « Voir les n mouvements » puis « Réduire »', () => {
    const many = Array.from({ length: 20 }, (_, i) => buy(1, 1, `2025-01-${String(i + 1).padStart(2, '0')}`));
    const t = make({ acc: { holdings: [hold({ transactions: many })] } }); t.renderMovesHTML(t.acc);
    expect(parseHTML(t.els['js-moves'].innerHTML).querySelectorAll('.tx-item')).toHaveLength(15);
    expect(t.els['js-moves'].querySelector('#js-moves-more').textContent).toBe('Voir les 20 mouvements');
    t.els['js-moves'].querySelector('#js-moves-more').click();
    expect(t.els['js-moves'].querySelectorAll('.tx-item')).toHaveLength(20);
    expect(t.els['js-moves'].querySelector('#js-moves-more').textContent).toBe('Réduire');
    t.els['js-moves'].querySelector('#js-moves-more').click();
    expect(t.els['js-moves'].querySelectorAll('.tx-item')).toHaveLength(15);
    const few = rich(); few.renderMovesHTML(few.acc);
    expect(few.els['js-moves'].querySelector('#js-moves-more')).toBeNull();
  });
  it('toucher un ordre : fiche du titre ; toucher un apport / retrait : fenêtre de saisie du compte', () => {
    const t = rich(); t.renderMovesHTML(t.acc);
    t.els['js-moves'].querySelector('[data-mvhold="h2"]').click();
    expect(t.S.holdingId).toBe('h2'); expect(t.calls).toEqual([['go', 'stock']]);
    t.calls.length = 0; t.els['js-moves'].querySelector('[data-mvcf]').click();
    expect(t.calls).toEqual([['openCfModal', 'a1', t.acc.cashflows[2]]]);
  });
});

describe('Compte : suppression d\'une position', () => {
  it('demandez confirmation ; confirmé : retirée, solde recalculé, liste redessinée, écrans rafraîchis', () => {
    const t = make(); t.deleteHolding('a1', 'h2');
    expect(t.confirms[0].m).toBe('Supprimer LVMH ?');
    expect(t.acc.holdings).toHaveLength(2);
    t.confirms[0].f();
    expect(t.acc.holdings.map(h => h.id)).toEqual(['h1']);
    expect(t.acc.value).toBe(PU.accTotal(t.acc, FX, 'EUR'));
    expect(t.names()).toEqual(['refreshMain', 'toast']);
    expect(t.calls[1][1]).toBe('Position supprimée');
    expect(t.els['js-hcnt'].textContent).toBe('1 valeur');
  });
  it('depuis la fiche du titre : retour au compte au lieu de redessiner la liste', () => {
    const t = make({ S: { screen: 'stock' } }); t.deleteHolding('a1', 'h1'); t.confirms[0].f();
    expect(t.names()).toEqual(['back', 'refreshMain', 'toast']);
  });
  it('compte ou position inconnus : rien', () => {
    const t = make(); t.deleteHolding('zz', 'h1'); t.deleteHolding('a1', 'zz');
    expect(t.confirms).toHaveLength(0);
  });
});

describe('Compte : indice de comparaison (fenêtre)', () => {
  it('ouvrir : liste « Par défaut », « Aucun » et les indices ; sélection selon le compte', () => {
    const t = make(); t.openBenchSheet(t.acc);
    const sel = t.els['bm-select'];
    expect(sel.innerHTML).toContain('value="auto"');
    expect(sel.innerHTML).toContain('value="CAC40"');
    expect(sel.value).toBe('auto');
    expect(t.els['bm-sheet'].classList.contains('show')).toBe(true);
    const chosen = make({ acc: { benchmark: 'SPX' } }); chosen.openBenchSheet(chosen.acc);
    expect(chosen.els['bm-select'].value).toBe('SPX');
    const none = make({ acc: { benchmark: '' } }); none.openBenchSheet(none.acc);
    expect(none.els['bm-select'].value).toBe('');
  });
  it('fermer, fond, Échap/retour enregistré', () => {
    const t = make(); t.openBenchSheet(t.acc); t.closeBenchSheet();
    expect(t.els['bm-sheet'].classList.contains('show')).toBe(false);
    expect(t.els['bm-bg'].classList.contains('show')).toBe(false);
    expect(t.registered.map(r => r[0])).toContain('bm-sheet');
    t.openBenchSheet(t.acc); t.els['bm-bg'].fire('click');
    expect(t.els['bm-sheet'].classList.contains('show')).toBe(false);
  });
  it('OK : enregistrez l\'indice choisi (ou retirez le choix pour « Par défaut »), fermez, redessine, confirmez', () => {
    const t = make(); t.openBenchSheet(t.acc);
    t.els['bm-select'].value = 'SPX'; t.els['bm-ok'].fire('click');
    expect(t.acc.benchmark).toBe('SPX');
    expect(t.names()).toEqual(['saveAccounts', 'renderScreen', 'toast']);
    expect(t.calls.at(-1)[1]).toBe('Indice de comparaison enregistré ✓');
    t.calls.length = 0; t.openBenchSheet(t.acc); t.els['bm-select'].value = 'auto'; t.els['bm-ok'].fire('click');
    expect('benchmark' in t.acc).toBe(false);
    t.calls.length = 0; t.openBenchSheet(t.acc); t.els['bm-select'].value = ''; t.els['bm-ok'].fire('click');
    expect(t.acc.benchmark).toBe('');
  });
  it('OK sans écran du compte ouvert : pas de redessin ; compte disparu : rien', () => {
    const t = make({ S: { screen: 'comptes' } }); t.openBenchSheet(t.acc); t.els['bm-select'].value = 'SPX'; t.els['bm-ok'].fire('click');
    expect(t.names()).toEqual(['saveAccounts', 'toast']);
    const u = make(); u.openBenchSheet(u.acc); u.S.accounts = []; u.els['bm-ok'].fire('click');
    expect(u.calls).toEqual([]);
  });
});

// ═══════════════════════════════════════════════
describe('Compte : boutons et interactions', () => {
  it('retour, + position, apports / retraits, régularisation, + mouvement', () => {
    const t = make({ acc: { cashflows: [{ id: 'c1', date: '2025-01-01', type: 'DEP', amount: 5000 }] } }).mount(); t.calls.length = 0;
    t.el.querySelector('#js-back').click();
    t.el.querySelector('#js-add-hold').click();
    t.el.querySelector('#js-cf-btn').click();
    t.el.querySelector('#js-ca-btn').click();
    t.el.querySelector('#js-add-move').click();
    expect(t.calls.map(c => (c[0] === 'back' ? ['back'] : c))).toEqual([['back'], ['openPosModal', 'a1'], ['openCfModal', 'a1'], ['openCashAdjust', 'a1'], ['openCfModal', 'a1']]);
  });
  it('à l\'ouverture : positions et relevé dessinés, compte lié et portefeuille crypto branchés', () => {
    const t = make().mount();
    expect(t.el.querySelectorAll('#js-holds .hold-item')).toHaveLength(2);
    expect(t.el.querySelectorAll('#js-moves .tx-item').length).toBeGreaterThan(0);
    expect(t.names()).toEqual(expect.arrayContaining(['bindLinkedAccount', 'bindWalletCard']));
  });
  it('livret : seul le relevé est dessiné (pas de positions, recherche ni tirer-pour-actualiser)', () => {
    const t = make({ acc: { type: LA, holdings: [], cashflows: [{ id: 'c', date: '2025-01-01', type: 'DEP', amount: 10 }] } }).mount();
    expect(t.el.querySelectorAll('#js-moves .tx-item')).toHaveLength(1);
    expect(t.el.listeners.touchstart).toBeUndefined();
  });
  it('Choisir un type : ouvrez la fenêtre de renommage/type ; Garder ce type : mémorise, sauvegarde, redessine', () => {
    const t = make({ acc: { type: 'Ancien type' } });
    t.mount(); t.calls.length = 0;
    t.el.querySelector('#js-retype').click();
    expect(t.calls).toEqual([['openRenameAcc', 'a1', 'Mon <PEA>']]);
    t.calls.length = 0; t.el.querySelector('#js-keeptype').click();
    expect(t.acc.keepType).toBe('Ancien type');
    expect(t.names()).toEqual(['saveAccounts', 'refreshMain', 'renderScreen', 'toast']);
  });
  it('puce d\'indice : ouvrez la fenêtre de choix', () => {
    fake();
    const t = make({ acc: { type: CTO } }); t.mount();
    const chip = t.el.querySelector('#js-bm-btn');
    expect(chip).toBeTruthy();
    chip.click();
    expect(t.els['bm-sheet'].classList.contains('show')).toBe(true);
  });
  it('bascule YTD / Historique : mémorisée dans le navigateur et écran redessiné', () => {
    fake();
    const t = make({ acc: { cashflows: [{ id: 'c1', date: '2025-01-02', type: 'DEP', amount: 1500 }] } }).mount(); t.calls.length = 0;
    t.el.querySelector('[data-pm="all"]').click();
    expect(t.store.accPerfMode).toBe('all');
    expect(t.calls).toEqual([['renderScreen', 'account']]);
  });
  it('recherche : filtrez positions et relevé, créez le ✕, le retire quand le champ est vidé', () => {
    const t = make().mount();
    t.el.querySelector('#js-search').value = 'lvm'; t.el.querySelector('#js-search').fire('input', { target: t.el.querySelector('#js-search') });
    expect(t.S.search).toBe('lvm');
    expect(t.el.querySelectorAll('#js-holds .hold-item').map(r => r.dataset.hid)).toEqual(['h2']);
    expect(t.el.querySelectorAll('.search-clear')).toHaveLength(1);
    t.el.querySelector('#js-search').value = ''; t.el.querySelector('#js-search').fire('input', { target: t.el.querySelector('#js-search') });
    expect(t.el.querySelectorAll('.search-clear')).toHaveLength(0);
    expect(t.el.querySelectorAll('#js-holds .hold-item')).toHaveLength(2);
  });
  it('✕ de la recherche (créé à la saisie ou présent à l\'ouverture) : vide la recherche et redessine', () => {
    const t = make().mount(); const inp = t.el.querySelector('#js-search');
    inp.value = 'lvm'; inp.fire('input', { target: inp });
    t.el.querySelector('#js-clr').click();
    expect(t.S.search).toBe(''); expect(inp.value).toBe('');
    expect(t.el.querySelectorAll('#js-holds .hold-item')).toHaveLength(2);
    const u = make({ S: { search: 'lvm' } }).mount();
    u.el.querySelector('#js-clr').click();
    expect(u.S.search).toBe('');
    expect(u.el.querySelector('#js-clr')).toBeNull();
    expect(u.el.querySelectorAll('#js-holds .hold-item')).toHaveLength(2);
  });
  it('tri : même critère → sens inversé ; autre critère → sens par défaut du critère ; pastilles fléchées', () => {
    const t = make().mount(); const pill = k => t.el.querySelector(`.sort-pill[data-sort="${k}"]`);
    pill('value').click();
    expect([t.S.sort, t.S.sortDir]).toEqual(['value', 1]);
    expect(pill('value').textContent).toBe('Valeur ↑');
    pill('name').click();
    expect([t.S.sort, t.S.sortDir]).toEqual(['name', 1]);
    expect(pill('name').textContent).toBe('Nom ↑');
    expect(pill('value').textContent).toBe('Valeur');
    expect(pill('value').classList.contains('on')).toBe(false);
    pill('pnl').click();
    expect([t.S.sort, t.S.sortDir]).toEqual(['pnl', -1]);
    expect(pill('pnl').textContent).toBe('P&L € ↓');
    expect(t.el.querySelectorAll('#js-holds .hold-item').map(r => r.dataset.hid)).toEqual(['h1', 'h2']);   // P&L décroissant : +500 puis -20
  });
});

describe('Compte : tirer pour actualiser', () => {
  const touch = y => ({ touches: [{ clientY: y }] });
  const setup = (o = {}) => { fake(); const t = make(o).mount(); t.el.scrollTop = 0; t.bar = t.el.querySelector('#js-ptr'); return t; };
  const pull = (t, from, to, target) => { t.el.fire('touchstart', { ...touch(from), target: target || t.el }); t.el.fire('touchmove', touch(to)); t.el.fire('touchend', {}); };

  it('tirer de plus de 60 px depuis le haut : « Relâchez » puis actualisez les cours et redessine positions et valeur', async () => {
    const t = setup();
    t.el.fire('touchstart', { ...touch(100), target: t.el }); t.el.fire('touchmove', touch(130));
    expect(t.bar.textContent).toBe('↓ Tirez pour actualiser'); expect(t.bar.classList.contains('open')).toBe(true);
    t.el.fire('touchmove', touch(180));
    expect(t.bar.textContent).toBe('↑ Relâchez pour actualiser');
    t.el.fire('touchend', {});
    expect(t.bar.innerHTML).toContain('Actualisation…');
    await vi.advanceTimersByTimeAsync(900);
    await Promise.resolve();
    expect(t.fetches).toHaveLength(1);
    expect(t.bar.classList.contains('open')).toBe(false);
  });
  it('tirage court (≤ 60 px) : la barre se referme sans actualiser', async () => {
    const t = setup(); pull(t, 100, 140);
    await vi.advanceTimersByTimeAsync(1000);
    expect(t.fetches).toHaveLength(0);
    expect(t.bar.classList.contains('open')).toBe(false);
  });
  it('geste sous le seuil d\'amorce (≤ 12 px) : rien ne s\'ouvre', () => {
    const t = setup(); t.el.fire('touchstart', { ...touch(100), target: t.el }); t.el.fire('touchmove', touch(108));
    expect(t.bar.classList.contains('open')).toBe(false);
  });
  it('geste commencé sur une position ou une carte de compte, ou écran déjà défilé : jamais armé', async () => {
    const t = setup(); const row = t.el.querySelector('.hold-item');
    pull(t, 100, 200, row); await vi.advanceTimersByTimeAsync(1000);
    expect(t.fetches).toHaveLength(0);
    const u = setup(); u.el.scrollTop = 50; pull(u, 100, 200); await vi.advanceTimersByTimeAsync(1000);
    expect(u.fetches).toHaveLength(0);
    const v = setup(); const card = new El('div', { class: 'acc-card' }, v.el); v.el.children.push(card);
    pull(v, 100, 200, card); await vi.advanceTimersByTimeAsync(1000);
    expect(v.fetches).toHaveLength(0);
  });
  it('une carte de compte déplacée (glisser-déposer actif) annule le tirage en cours', async () => {
    const t = setup();
    t.el.fire('touchstart', { ...touch(100), target: t.el }); t.el.fire('touchmove', touch(140));
    expect(t.bar.classList.contains('open')).toBe(true);
    t.setDrag({ active: true });
    t.el.fire('touchmove', touch(200)); t.el.fire('touchend', {});
    expect(t.bar.classList.contains('open')).toBe(false);
    await vi.advanceTimersByTimeAsync(1000);
    expect(t.fetches).toHaveLength(0);
  });
  it('écouteurs posés une seule fois par écran ; le rappel est celui du dernier rendu', async () => {
    fake();
    const t = make().mount();
    const first = t.el.listeners.touchstart.length;
    const cb = vi.fn();
    t.initPTR(t.el, cb); t.initPTR(t.el, cb);
    expect(t.el.listeners.touchstart).toHaveLength(first);
    t.el.scrollTop = 0; t.el.fire('touchstart', { touches: [{ clientY: 0 }], target: t.el }); t.el.fire('touchmove', { touches: [{ clientY: 100 }] }); t.el.fire('touchend', {});
    await vi.advanceTimersByTimeAsync(900);
    expect(cb).toHaveBeenCalledTimes(1);
  });
});

// ═══════════════════════════════════════════════
describe('Compte : règles par type (maquettes du 13/12)', () => {
  const flows = [{ id: 'c1', date: '2021-03-15', type: 'DEP', amount: 1500 }, { id: 'c2', date: '2026-02-01', type: 'DEP', amount: 1000 }];
  it('assurance-vie : cartes Fonds euros / Unités de compte, « Versement / Rachat », transmission, dernier versement, liste « Supports »', () => {
    fake();
    const t = make({ acc: { type: 'Assurance-Vie', cashflows: flows, holdings: [hold({ id: 'e', ticker: 'EURO', type: 'Fonds euros', valueRef: 1500, value: 1500 }), hold({ valueRef: 500, value: 500 })] }, S: { user: { birthYear: 1980 } } });
    const dom = parseHTML(t.renderAccount());
    const cards = dom.querySelectorAll('.acc-card-mini').map(c => c.textContent);
    expect(cards[0]).toContain('Fonds euros'); expect(cards[0]).toContain('75 % · capital garanti');
    expect(cards[1]).toContain('Unités de compte'); expect(cards[1]).toContain('25 % · en bourse');
    expect(dom.querySelector('#js-cf-btn').textContent).toBe('+Versement / Rachat');
    const det = dom.querySelector('#js-acc-details-body').textContent;
    expect(det).toContain('Transmission'); expect(det).toMatch(/152\s500 €/); expect(det).toContain('Versé avant 70 ans');
    expect(det).toContain('Dernier versement'); expect(det).not.toContain('Liquidités régularisées');
    expect(dom.textContent).toContain('Supports');
  });
  it('assurance-vie sans année de naissance : invitation à la saisir dans Profil', () => {
    const t = make({ acc: { type: 'Assurance-Vie', cashflows: flows } });
    expect(t.renderAccount()).toContain('année de naissance dans Profil');
  });
  it('pilier 3a : disponibilité à 60 ans, année calculée d\'après le profil', () => {
    fake();
    const t = make({ acc: { type: 'Pilier 3a', currency: 'CHF', cashflows: flows }, S: { user: { risk: { birthYear: 1985 } } } });
    const det = parseHTML(t.renderAccount()).querySelector('#js-acc-details-body').textContent;
    expect(det).toContain('Bloqué jusqu\'à 60 ans'); expect(det).toContain('Disponible à partir de 2045');
    expect(det).toContain('Apport net');
  });
  it('PER : versements de l\'année et plafond saisi, enregistré sur le compte', () => {
    fake();
    const t = make({ acc: { type: "Plan d'Épargne Retraite (PER)", cashflows: flows } }).mount();
    expect(t.el.textContent).toContain('Bloqué jusqu\'à la retraite');
    expect(t.html).toContain('Versements 2026');
    const inp = t.el.querySelector('#js-per-cap');
    inp.value = '4000'; inp.fire('change', { target: inp });
    expect(t.acc.perCaps).toEqual({ 2026: 4000 });
    expect(t.names()).toContain('saveAccounts');
    const again = make({ acc: { type: "Plan d'Épargne Retraite (PER)", cashflows: flows, perCaps: { 2026: 4000 } } });
    expect(again.renderAccount()).toContain('Reste');
  });
  it('compte-titres : fiscalité au PFU 31,4 %', () => {
    expect(make({ acc: { type: CTO } }).renderAccount()).toContain('31,4 %');
  });
});

describe('cartes des autres branches (3e pilier, 2e pilier)', () => {
  it('accOptionalCardHTML : chaîne vide sans la fonction, son HTML quand elle est chargée', () => {
    const D = loadClassic('js/screens/account-details.ts', { globals: { S: { accounts: [] } }, exports: ['accOptionalCardHTML'] });
    expect(D.accOptionalCardHTML('pillar3aCardHTML', { id: 'a' })).toBe('');
    globalThis.pillar3aCardHTML = a => `<P3 ${a.id}/>`;
    try { expect(D.accOptionalCardHTML('pillar3aCardHTML', { id: 'a' })).toBe('<P3 a/>'); }
    finally { delete globalThis.pillar3aCardHTML; }
  });
});

