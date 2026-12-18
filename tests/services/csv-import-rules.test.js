import { beforeEach, describe, expect, it } from 'vitest';
import { loadClassic } from '../helpers/load-classic.js';

// Import CSV : les règles du compte de destination sont vérifiées mais ne bloquent plus (05/12) : on prévient, on importe, on signale.
const { SECURITIES_DB, ISIN_MAP } = loadClassic('js/data/securities.ts', { exports: ['SECURITIES_DB', 'ISIN_MAP'] });
const { csvfDate } = loadClassic('js/features/csv-full.ts', { exports: ['csvfDate'] });
const rules = loadClassic('js/features/account-rules.ts', { exports: ['ACCOUNT_TYPES', 'assetTypeError', 'allowedAssetTypes', 'csvRejectedTickers', 'accTypeLimitError', 'csvGuessSecurity', 'accRuleProblems'] });
const PEA = "Plan d'Épargne en Actions (PEA)";
const row = (ticker, over = {}) => ({ ticker, name: ticker, date: '2024-01-10', type: 'BUY', qty: 1, price: 10, ...over });

// Titres de la base utilisés (type / pays réels)
const FR = Object.entries(SECURITIES_DB).find(([, s]) => s.type === 'Action' && s.country === 'France')[0];
const US = Object.entries(SECURITIES_DB).find(([, s]) => s.type === 'Action' && s.country === 'USA')[0];
const CRYPTO = Object.entries(SECURITIES_DB).find(([, s]) => s.type === 'Crypto')?.[0];

describe('csvRejectedTickers', () => {
  const pea = { type: PEA, holdings: [] };
  it('refuse un nouveau titre interdit par le type de compte, avec la raison, une seule fois par titre', () => {
    const r = rules.csvRejectedTickers(pea, [row(US), row(US, { date: '2024-02-01' }), row(FR)], SECURITIES_DB);
    expect(r).toEqual([{ ticker: US, reason: 'PEA : actions européennes uniquement' }]);
  });
  it('un titre inconnu de la base sans place de cotation (pays « Inconnu ») est signalé sur un PEA : on demande de préciser le pays', () => {
    expect(rules.csvRejectedTickers(pea, [row('ZZZUNKNOWN')], SECURITIES_DB)).toEqual([{ ticker: 'ZZZUNKNOWN', reason: 'PEA : indiquez le pays (France ou UE)' }]);
  });
  it('titre inconnu : ETF reconnu à son nom, pays de l\'action déduit de la place (.PA = France)', () => {
    expect(rules.csvGuessSecurity('PSP5.PA', 'Amundi PEA S&P 500 UCITS ETF Acc')).toEqual({ type: 'ETF', country: 'France' });
    expect(rules.csvGuessSecurity('ALKLH.PA', 'Klea Holding')).toEqual({ type: 'Action', country: 'France' });
    expect(rules.csvGuessSecurity('SAP.DE', 'SAP')).toEqual({ type: 'Action', country: 'Allemagne' });
    expect(rules.csvGuessSecurity('XYZ', 'Truc')).toEqual({ type: 'Action', country: 'Inconnu' });
  });
  it('le PEA Trade Republic de Julien (titres absents de la base, suffixe .PA) : plus rien de signalé', () => {
    const rows = [['PSP5.PA', 'Amundi PEA S&P 500 UCITS ETF Acc'], ['MC', 'LVMH'], ['AI', 'Air Liquide'], ['ALKLH.PA', 'Klea Holding (ex-Visiomed)'],
      ['GPEA.PA', 'Amundi PEA Global (MSCI ACWI) UCITS ETF Acc'], ['LQQ.PA', 'Amundi Nasdaq-100 Daily (2x) Leveraged UCITS ETF Acc'], ['SAN', 'Sanofi']]
      .map(([t, name]) => row(t, { name }));
    expect(rules.csvRejectedTickers(pea, rows, SECURITIES_DB)).toEqual([]);
  });
  it('positions non conformes d\'un compte (pour « À surveiller ») : ouvertes seulement, avec la raison', () => {
    const a = { name: 'PEA', type: PEA, holdings: [{ ticker: US, type: 'Action', country: 'USA', quantity: 2 }, { ticker: 'OLD', type: 'Action', country: 'USA', quantity: 0 }, { ticker: FR, type: 'Action', country: 'France', quantity: 1 }] };
    expect(rules.accRuleProblems([a, { type: PEA, sync: {}, holdings: a.holdings }]).map(x => x.holdings.map(y => [y.h.ticker, y.reason])))
      .toEqual([[[US, 'PEA : actions européennes uniquement']]]);
  });
  if (CRYPTO) it('refuse une crypto sur un compte-titres', () => {
    expect(rules.csvRejectedTickers({ type: 'Compte-Titres Ordinaire', holdings: [] }, [row(CRYPTO)], SECURITIES_DB)[0].reason).toBe('Crypto interdite sur ce type de compte');
  });
  it('un titre déjà présent dans le compte reçoit ses mouvements, même s\'il n\'est plus conforme', () => {
    expect(rules.csvRejectedTickers({ type: PEA, holdings: [{ ticker: US }] }, [row(US)], SECURITIES_DB)).toEqual([]);
  });
  it('type sans restriction : rien n\'est refusé', () => {
    expect(rules.csvRejectedTickers({ type: 'SCPI / Immobilier', holdings: [] }, [row(US), row('ZZZ')], SECURITIES_DB)).toEqual([]);
  });
  it('ignore les lignes sans ticker', () => expect(rules.csvRejectedTickers(pea, [{ qty: 1 }], SECURITIES_DB)).toEqual([]));
});

describe('confirmImport', () => {
  let S, toasts, calls, api, selected, dom;
  const acc = (over = {}) => ({ id: 'a1', name: 'PEA', type: PEA, holdings: [], cashflows: [], value: 0, ...over });
  beforeEach(() => {
    S = { accounts: [] }; toasts = []; calls = { confirm: null, saved: 0, main: 0 }; selected = '__new__';
    // Éléments de la fenêtre : la liste des comptes garde sa valeur (choix de l'utilisateur ou compte créé)
    const els = {};
    const el = id => (els[id] ??= { value: '', innerHTML: '', classList: { on: new Set(), add(c) { this.on.add(c); }, remove(c) { this.on.delete(c); }, toggle(c, f) { f ? this.on.add(c) : this.on.delete(c); } }, addEventListener(type, fn) { this[type] = fn; } });
    dom = { getElementById: id => { const e = el(id); if (id === 'csv-acc-select' && selected !== undefined) { e.value = selected; } return e; }, els };
    calls.accModal = 0;
    api = loadClassic('js/services/csv-import.ts', {
      globals: {
        ...rules, S, SECURITIES_DB, ISIN_MAP, csvfDate, document: { ...dom, querySelectorAll: () => [] }, toast: m => toasts.push(m), esc: s => String(s), registerModal() {},
        recalcHolding(h) { h.quantity = h.transactions.reduce((q, t) => (t.type === 'BUY' ? q + t.qty : t.type === 'SELL' ? q - t.qty : q), 0); },
        accTotal: () => 7, saveData() { calls.saved++; }, refreshMain() { calls.main++; }, haptic() {}, openConfirm: (m, cb, ok, onCancel) => { calls.confirm = { m, cb, ok, onCancel, sheetShown: dom.els['csv-modal-sheet']?.classList.on.has('show') }; },
        // Fenêtre de création de compte (js/modals/account.ts) : simulée, elle crée le compte puis rend la main à l'import
        openAccModal(onDone, opts) { calls.accModal++; calls.accDone = onDone; calls.accOpts = opts; },
      },
      exports: ['confirmImport', 'openImportPreview', 'closeCsvModal', 'parseCsvText'],
    });
  });
  // Charge les lignes en attente par le chemin réel : openImportPreview(rows, …) les mémorise
  const load = rows => { api.openImportPreview(rows, 'Générique', new Set()); };

  it('réimporte un relevé DEGIRO avec deux achats identiques et un prix décimal', () => {
    const target = acc({ type: 'Compte-Titres Ordinaire' });
    S.accounts = [target]; selected = target.id;
    const line = '10/01/2024;Apple;US0378331005;2;14,75';
    const file = ['Date;Produit;ISIN;Quantité;Cours', line, line].join('\n');
    const preview = () => {
      const { rows, format, unknownTickers } = api.parseCsvText(file);
      api.openImportPreview(rows, format, unknownTickers);
    };
    preview(); api.confirmImport();
    expect(target.holdings[0].transactions).toHaveLength(2);
    preview(); api.confirmImport();
    expect(dom.els['csv-duplicate-count'].textContent).toBe('2 déjà en compte · 0 à importer');
    expect(target.holdings[0].transactions).toHaveLength(2);
  });

  it('compte les occurrences par compte, y compris après un réimport complet', () => {
    const first = row(FR);
    const other = acc({ id: 'a2', holdings: [{ ticker: FR, transactions: [first, first] }] });
    const target = acc({ holdings: [{ ticker: FR, transactions: [first] }] });
    S.accounts = [target, other]; selected = target.id;
    const rows = [first, first, row(FR, { price: 11 })];
    load(rows);
    expect(dom.els['csv-duplicate-count'].textContent).toBe('1 déjà en compte · 2 à importer');
    api.confirmImport();
    expect(target.holdings[0].transactions.map(t => t.price)).toEqual([10, 10, 11]);
    load(rows);
    expect(dom.els['csv-import-btn'].disabled).toBe(true);
    api.confirmImport();
    expect(calls.saved).toBe(1);
    expect(other.holdings[0].transactions).toHaveLength(2);
  });

  it('permet de reconnaître une opération distincte aux mêmes caractéristiques', () => {
    const target = acc({ holdings: [{ ticker: FR.toLowerCase(), transactions: [row(FR)] }] });
    S.accounts = [target, acc({ id: 'vide' })]; selected = target.id;
    load([row(FR), row(FR, { price: 0 })]);
    dom.els['csv-include-duplicates'].checked = true;
    dom.els['csv-include-duplicates'].change();
    expect(dom.els['csv-duplicate-count'].textContent).toBe('1 à importer, opérations identiques comprises');
    api.confirmImport();
    expect(target.holdings[0].transactions).toHaveLength(2);
    dom.els['csv-acc-select'].value = 'vide';
    dom.els['csv-acc-select'].change();
    expect(dom.els['csv-include-duplicates'].checked).toBe(false);
    expect(dom.els['csv-import-btn'].disabled).toBe(false);
    expect(dom.els['csv-duplicate-choice'].hidden).toBe(true);
  });

  it('compte existant : un titre non conforme est importé quand même, après avoir prévenu (jamais bloquant)', () => {
    const a = acc(); S.accounts = [a]; selected = 'a1';
    load([row(FR), row(US)]);
    api.confirmImport();
    expect(a.holdings).toEqual([]);                           // rien avant confirmation
    expect(calls.confirm.m).toBe(`1 titre à vérifier (règles du compte) : ${US} (PEA : actions européennes uniquement). Ils sont importés quand même et signalés dans « À surveiller » : corrigez ensuite leur type ou leur pays.`);
    calls.confirm.cb();
    expect(a.holdings.map(h => h.ticker)).toEqual([FR, US]);
    expect(a.value).toBe(7);
    expect(toasts.at(-1)).toBe('2 mouvements importés ✓');
  });
  it('la question passe devant : la fenêtre d\'import est masquée pendant la confirmation, et revient si on annule', () => {
    const a = acc(); S.accounts = [a]; selected = 'a1';
    load([row(US)]);
    api.confirmImport();
    expect(calls.confirm.sheetShown).toBe(false);
    expect(calls.confirm.ok).toBe('Importer');
    calls.confirm.onCancel();
    expect(dom.els['csv-modal-sheet'].classList.on.has('show')).toBe(true);
    expect(a.holdings).toEqual([]);
  });
  it('rien de refusé : import direct, sans confirmation', () => {
    const a = acc(); S.accounts = [a]; selected = 'a1';
    load([row(FR)]);
    api.confirmImport();
    expect(calls.confirm).toBeNull();
    expect(a.holdings).toHaveLength(1);
  });
  it('tout est non conforme : importé quand même après avoir prévenu', () => {
    const a = acc(); S.accounts = [a]; selected = 'a1';
    load([row(US)]);
    api.confirmImport();
    calls.confirm.cb();
    expect(a.holdings.map(h => h.ticker)).toEqual([US]);
    expect(calls.saved).toBe(1);
  });
  it('« Créer un nouveau compte » : l\'import se masque et la fenêtre de création habituelle s\'ouvre', () => {
    load([row(FR)]);
    selected = '__new__';
    api.confirmImport();
    expect(calls.accModal).toBe(1);
    expect(dom.els['csv-modal-sheet'].classList.on.has('show')).toBe(false);
    expect(S.accounts).toEqual([]);
    expect(calls.saved).toBe(0);
  });
  it('compte préparé : l\'import revient avec ce compte sélectionné, le crée seulement à la validation, avec ses règles', () => {
    load([row(US), row(FR)]);
    selected = '__new__'; api.confirmImport();
    expect(calls.accOpts).toEqual({ draft: true });   // la fenêtre de création prépare le compte sans l'ajouter
    const created = acc({ id: 'n1', name: 'Nouveau PEA' });
    selected = undefined; calls.accDone(created);
    expect(S.accounts).toEqual([]);                    // pas encore créé
    expect(dom.els['csv-modal-sheet'].classList.on.has('show')).toBe(true);
    expect(dom.els['csv-acc-select'].value).toBe('n1');
    expect(dom.els['csv-acc-select'].innerHTML).toContain('Nouveau PEA');
    api.confirmImport();
    expect(calls.confirm.m).toContain(US);   // règles du PEA préparé : action américaine signalée
    expect(S.accounts).toEqual([]);
    calls.confirm.cb();
    expect(S.accounts).toEqual([created]);
    expect(created.holdings.map(h => h.ticker)).toEqual([US, FR]);
  });
  it('import annulé (fermeture ou refus de la confirmation) : le compte préparé n\'est jamais créé', () => {
    load([row(US), row(FR)]);
    selected = '__new__'; api.confirmImport();
    selected = undefined; calls.accDone(acc({ id: 'n1', name: 'Nouveau PEA' }));
    api.confirmImport();                      // confirmation demandée… et jamais acceptée
    api.closeCsvModal();
    expect(S.accounts).toEqual([]);
    expect(calls.saved).toBe(0);
    load([row(FR)]); selected = 'n1'; api.confirmImport();   // nouvel import : l'ancien compte préparé a disparu
    expect(toasts.at(-1)).toBe('Compte introuvable');
    expect(S.accounts).toEqual([]);
  });
  it('compte préparé, tout non conforme : prévenu, puis compte créé avec les titres', () => {
    load([row(US)]);
    selected = '__new__'; api.confirmImport();
    selected = undefined; calls.accDone(acc({ id: 'n1', name: 'Nouveau PEA' }));
    api.confirmImport();
    expect(S.accounts).toEqual([]);
    calls.confirm.cb();
    expect(S.accounts.map(a => a.holdings.length)).toEqual([1]);
  });
  it('compte préparé devenu interdit entre-temps (un seul PEA) : ni compte ni import', () => {
    load([row(FR)]);
    selected = '__new__'; api.confirmImport();
    selected = undefined; calls.accDone(acc({ id: 'n1', name: 'Nouveau PEA' }));
    const other = acc({ id: 'p0', name: 'Autre PEA' }); S.accounts.push(other);
    api.confirmImport();
    expect(S.accounts).toEqual([other]);
    expect(calls.saved).toBe(0);
  });
  it('création annulée : l\'import revient sur le compte choisi avant', () => {
    const a = acc(); S.accounts = [a];
    load([row(FR)]);
    selected = '__new__'; api.confirmImport();
    selected = undefined; calls.accDone(null);
    expect(dom.els['csv-acc-select'].value).toBe('a1');
    expect(dom.els['csv-modal-sheet'].classList.on.has('show')).toBe(true);
  });
  it('compte introuvable : prévient sans rien créer', () => {
    selected = 'inconnu'; load([row(FR)]);
    api.confirmImport();
    expect(toasts.at(-1)).toBe('Compte introuvable');
  });
  it('ignore les lignes incomplètes (sans quantité ou prix)', () => {
    const a = acc({ type: 'SCPI / Immobilier' }); S.accounts = [a]; selected = 'a1';
    load([row(FR, { qty: 0 }), row(FR, { price: 0 })]);
    api.confirmImport();
    expect(toasts.at(-1)).toBe('Aucun mouvement à importer');
  });
  it('plusieurs titres refusés : message au pluriel', () => {
    const a = acc(); S.accounts = [a]; selected = 'a1';
    load([row(FR), row('ZZZ1'), row(US)]);
    api.confirmImport();
    expect(calls.confirm.m).toMatch(/^2 titres à vérifier \(règles du compte\) : ZZZ1 \(.*\), /);
  });
});

describe('import CSV et adresses crypto', () => {
  it('un compte suivi par une adresse crypto n\'est pas proposé comme destination', () => {
    const api = loadClassic('js/services/csv-import.ts', { globals: { esc: s => String(s) }, exports: ['csvAccountOptionsHTML'] });
    const html = api.csvAccountOptionsHTML([{ id: 'a', name: 'CTO' }, { id: 'w', name: 'Ledger', wallets: [{ chain: 'btc', address: 'bc1q' }] }]);
    expect(html).toContain('>CTO<'); expect(html).not.toContain('Ledger');
  });
});
