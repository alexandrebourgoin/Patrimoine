import { describe, it, expect, afterEach, vi } from 'vitest';
import '../../src/utils.ts';
import { loadClassic } from '../helpers/load-classic.js';

// Import / export CSV au format « Mon Patrimoine » côté application (js/services/csv-import.ts) : aperçu, confirmation,
// application sur l'état du moment, annulation d'une écriture partielle, export. L'analyse du fichier lui-même (csvfParse,
// csvfPlan, csvfExport) est testée dans features/csv-full.test.js ; ici elle est utilisée telle quelle (vrais fichiers de l'appli).

const PU = globalThis.PU;
const FX = { EUR: 1, USD: 1.08, GBP: 1.16, CHF: 1.05, JPY: 163 };
const rules = loadClassic('js/features/account-rules.ts', { exports: ['ACCOUNT_TYPES', 'accTypeLimitError', 'assetTypeError', 'csvRejectedTickers', 'csvGuessSecurity'] });
const txc = loadClassic('js/features/transaction-check.ts', { globals: { PU, fmtDate: d => d }, exports: ['txCheckAdd'] });
const perf = loadClassic('js/features/account-perf.ts', { globals: { PU }, exports: ['accFlows'] });
const env = loadClassic('js/features/tax-envelope.ts', { globals: { PU, ...perf }, exports: ['envelopeDepositError'] });
const cash = loadClassic('js/features/cash-pockets.ts', { globals: { PU }, exports: ['cashAdjustApply', 'cashAdjustDateError'] });
const loan = loadClassic('js/features/loan-calc.ts', { exports: ['loanSchedule', 'loanAddMonths'] });
const im = loadClassic('js/features/realestate-calc.ts', { globals: { ...loan }, exports: ['immoValid', 'immoLoans', 'IMMO_KINDS'] });
const cr = loadClassic('js/features/credits.ts', { globals: { ...loan, S: {} }, exports: ['creditValid', 'CREDIT_KINDS'] });
const sec = loadClassic('js/data/securities.ts', { exports: ['SECURITIES_DB', 'ISIN_MAP'] });
const G = { ...rules, ...txc, ...env, ...cash, ...im, ...cr, ...sec, FX_RATES: FX };
const F = loadClassic('js/features/csv-full.ts', { globals: G, exports: ['csvfTable', 'csvfIsFormat', 'csvfParse', 'csvfPlan', 'csvfExport', 'csvfDate', 'CSVF_COLS'] });

const HDR = F.CSVF_COLS.map(([, l]) => l).join(';');
const row = o => F.CSVF_COLS.map(([k]) => o[k] ?? '').join(';');
const CTO = { nature: 'Compte', compte: 'CTO', typecompte: 'Compte-Titres Ordinaire', devise: 'EUR', date: '2024-01-02' };
const BASE = [
  row(CTO),
  row({ nature: 'Apport', compte: 'CTO', date: '2024-01-03', montant: '10000' }),
  row({ nature: 'Achat', compte: 'CTO', date: '2024-01-04', code: 'CW8', quantite: '2', prix: '450' }),
];
const file = (...lines) => [HDR, ...lines].join('\n');

const classList = () => { const s = new Set(); return { add: c => s.add(c), remove: c => s.delete(c), contains: c => s.has(c), toggle: (c, f) => { (f === undefined ? !s.has(c) : f) ? s.add(c) : s.delete(c); } }; };

function make({ accounts = [], properties = [], credits = [], imError = '', crError = '', imSaveOk = true, crSaveOk = true, isDemo = false } = {}) {
  const S = { accounts, currency: 'EUR', isDemo, screen: 'dashboard' };
  const store = { props: properties, credits };
  const flags = { crError };
  const els = {};
  const mk = () => ({ textContent: '', innerHTML: '', value: '', classList: classList(), handlers: {}, addEventListener(t, f) { this.handlers[t] = f; } });
  const byId = id => (els[id] ??= mk());
  const anchor = { click: vi.fn() };
  const document = { getElementById: byId, querySelectorAll: () => [], createElement: vi.fn(() => anchor), body: { appendChild: vi.fn(), removeChild: vi.fn() } };
  const hold = {};
  const fns = {
    toast: vi.fn(), saveData: vi.fn(), refreshMain: vi.fn(), renderScreen: vi.fn(), registerModal: vi.fn(), haptic: vi.fn(),
    openConfirm: vi.fn((msg, run, label, onCancel) => { Object.assign(hold, { msg, run, label, onCancel }); }),
    imSave: vi.fn(list => { if (!imSaveOk) return false; store.props = list; return true; }),
    crSave: vi.fn(list => { if (!crSaveOk) return false; store.credits = list; return true; }),
  };
  const m = loadClassic('js/services/csv-import.ts', {
    globals: {
      ...G, ...F, S, document, esc: PU.esc, PU, ...fns,
      imRead: () => JSON.parse(JSON.stringify(store.props)), crRead: () => JSON.parse(JSON.stringify(store.credits)),
      crReadError: () => flags.crError, _imError: imError,
      toRefCcy: (a, c) => PU.toRefCcy(a, c, FX, 'EUR'),
      recalcHolding: h => PU.recalcHolding(h, FX, 'EUR'),
      accTotal: a => PU.accTotal(a, FX, 'EUR'),
      _dayKey: d => PU.dayKey(d), openAccModal() {},
    },
    exports: ['parseCSV', 'confirmImport', 'closeCsvModal', 'exportCsvFull', 'openFullImport'],
  });
  return { S, store, flags, els, document, anchor, hold, ...fns, ...m,
    shown: () => byId('csv-modal-sheet').classList.contains('show'),
    title: () => byId('csv-modal-title').textContent,
    body: () => byId('csv-modal-body').innerHTML };
}

afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

it('affichez les dates rejetées et réactive l’import au fichier valide suivant', () => {
  const t = make({ accounts: [{ id: 'a', type: 'Compte-Titres Ordinaire', name: 'Compte', holdings: [] }] });
  t.parseCSV('Date;Produit;ISIN;Quantité;Cours\n31/02/2026;Apple;US0378331005;1;10');
  expect(t.els['csv-import-btn'].disabled).toBe(true);
  t.parseCSV('ticker;date;qty;prix\nMC;2026-02-281;1;10');
  expect(t.body()).toContain('Ligne 2 · Date invalide');
  expect(t.els['csv-import-btn'].disabled).toBe(true);
  t.parseCSV('ticker;date;qty;prix\nMC;2024-02-29;1;10\nMC;31/02/2026;1;10');
  expect(t.title()).toContain('1 mouvement détecté');
  expect(t.body()).toContain('Ligne 3 · Date invalide');
  expect(t.els['csv-import-btn'].disabled).toBe(false);
  t.confirmImport();
  expect(t.hold.msg).toContain('date invalide');
  expect(t.S.accounts[0].holdings).toEqual([]);
  t.hold.onCancel();
  expect(t.saveData).not.toHaveBeenCalled();
  expect(t.shown()).toBe(true);
  t.confirmImport();
  t.hold.run();
  expect(t.S.accounts[0].holdings[0].transactions.map(tx => tx.date)).toEqual(['2024-02-29']);
});

it('limite l’aperçu à 30 dates invalides et compte les autres', () => {
  const t = make();
  t.parseCSV(['ticker;date;qty;prix', ...Array(45).fill('MC;31/02/2026;1;10')].join('\n'));
  expect(t.body().match(/Date invalide/g)).toHaveLength(30);
  expect(t.body()).toContain('15 de plus');
});

// ═══════════════════════════════════════════════
describe('aperçu de l\'import (parseCSV → openFullImport)', () => {
  it('un fichier au format Mon Patrimoine est reconnu : aperçu détaillé, RIEN n\'est écrit avant « Importer »', () => {
    const t = make();
    t.parseCSV(file(...BASE));
    expect(t.shown()).toBe(true);
    expect(t.title()).toBe('3 éléments à importer');
    expect(t.body()).toContain('Format Mon Patrimoine');
    expect(t.body()).toContain('1 compte');
    expect(t.body()).toContain('1 achat, vente ou dividende');
    expect(t.body()).toContain('1 apport ou retrait');
    expect(t.body()).toContain('CTO');
    expect(t.S.accounts).toEqual([]);
    expect(t.saveData).not.toHaveBeenCalled();
    expect(t.imSave).not.toHaveBeenCalled();
  });

  it('un seul élément : singulier dans le titre', () => {
    const t = make();
    t.parseCSV(file(row(CTO)));
    expect(t.title()).toBe('1 élément à importer');
  });

  it('lignes refusées : listées avec leur numéro de ligne et la raison', () => {
    const t = make();
    t.parseCSV(file(...BASE, row({ nature: 'Apport', compte: 'Inconnu', date: '2025-01-01', montant: '100' })));
    expect(t.body()).toContain('1 ligne non importée');
    expect(t.body()).toContain('Ligne 5');
    expect(t.body()).toContain('Compte « Inconnu » inconnu');
  });

  it('noms venant du fichier échappés dans l\'aperçu (fichier piégé)', () => {
    const t = make();
    t.parseCSV(file(row({ ...CTO, compte: '<img src=x onerror=alert(1)>' })));
    expect(t.body()).not.toContain('<img');
    expect(t.body()).toContain('&lt;img');
  });

  it('tout est déjà présent : « Rien à importer », doublons comptés', () => {
    const t = make();
    t.parseCSV(file(...BASE));
    t.confirmImport();   // 1er import
    t.parseCSV(file(...BASE));
    expect(t.title()).toBe('Rien à importer');
    expect(t.body()).toMatch(/\d+ lignes? déjà présentes?/);
  });

  it('biens immobiliers illisibles sur l\'appareil : un fichier avec un bien est refusé (il écraserait la liste existante)', () => {
    const t = make({ imError: 'JSON invalide' });
    t.parseCSV(file(row({ nature: 'Bien', nom: 'Appart', categorie: 'Résidence principale', date: '2021-03-01', prix: '300000' })));
    expect(t.toast).toHaveBeenCalledWith('Import impossible : biens immobiliers illisibles sur cet appareil. Restaurez une sauvegarde d\'abord.');
    expect(t.shown()).toBe(false);
  });
  it('crédits illisibles : un fichier avec un crédit est refusé ; les deux erreurs sont citées ensemble', () => {
    const t = make({ crError: 'x' });
    t.parseCSV(file(row({ nature: 'Crédit', nom: 'Auto', categorie: 'Crédit auto', montant: '10000', taux: '3', duree: '5', date: '2024-01-10' })));
    expect(t.toast).toHaveBeenCalledWith(expect.stringContaining('crédits illisibles'));
    const both = make({ imError: 'x', crError: 'x' });
    both.parseCSV(file(row({ nature: 'Crédit', nom: 'Auto', categorie: 'Crédit auto', montant: '10000', taux: '3', duree: '5', date: '2024-01-10' })));
    expect(both.toast).toHaveBeenCalledWith(expect.stringContaining('biens immobiliers illisibles et crédits illisibles'));
  });
  it('mais un fichier de comptes / mouvements s\'importe normalement même si biens ou crédits sont illisibles', () => {
    const t = make({ imError: 'x', crError: 'x' });
    t.parseCSV(file(...BASE));
    expect(t.shown()).toBe(true);
    expect(t.title()).toBe('3 éléments à importer');
  });
});

// ═══════════════════════════════════════════════
describe('application de l\'import (bouton « Importer »)', () => {
  it('remplacez les comptes par le plan : positions et soldes recalculés, enregistré, aperçu fermé, toast pluriel', () => {
    const t = make();
    t.parseCSV(file(...BASE));
    t.confirmImport();
    expect(t.S.accounts).toHaveLength(1);
    const a = t.S.accounts[0];
    expect(a.name).toBe('CTO');
    const h = a.holdings[0];
    expect(h.ticker).toBe('CW8');
    expect(h.quantity).toBe(2);
    expect(h.avgBuyPrice).toBe(450);
    expect(a.cashflows).toHaveLength(1);
    expect(a.value).toBe(PU.accTotal(a, FX, 'EUR'));   // solde d'après les vraies règles (titres + liquidités)
    expect(a.value).toBeGreaterThan(0);
    expect(t.saveData).toHaveBeenCalledTimes(1);
    expect(t.refreshMain).toHaveBeenCalledTimes(1);
    expect(t.shown()).toBe(false);
    expect(t.toast).toHaveBeenLastCalledWith('3 éléments importés ✓');
  });

  it('les comptes existants sont conservés, ni dupliqués ni modifiés', () => {
    const existing = { id: 'a0', name: 'PEA', type: 'Compte-Titres Ordinaire', currency: 'EUR', value: 0, holdings: [], cashflows: [{ id: 'f', date: '2023-01-01', type: 'DEP', amount: 50 }] };
    const t = make({ accounts: [existing] });
    t.parseCSV(file(...BASE));
    t.confirmImport();
    expect(t.S.accounts.map(a => a.name)).toEqual(['PEA', 'CTO']);
    expect(t.S.accounts[0].cashflows).toEqual(existing.cashflows);
  });

  it('un seul élément : toast au singulier', () => {
    const t = make();
    t.parseCSV(file(row(CTO)));
    t.confirmImport();
    expect(t.toast).toHaveBeenLastCalledWith('1 élément importé ✓');
  });

  it('plan vide : « Rien à importer », rien d\'écrit', () => {
    const t = make();
    t.parseCSV(file(...BASE));
    t.confirmImport();
    t.saveData.mockClear();
    t.parseCSV(file(...BASE));
    t.confirmImport();
    expect(t.toast).toHaveBeenLastCalledWith('Rien à importer');
    expect(t.saveData).not.toHaveBeenCalled();
  });

  it('un 2e import du même fichier n\'ajoute rien (aucun doublon de compte, d\'apport ni de mouvement)', () => {
    const t = make();
    t.parseCSV(file(...BASE)); t.confirmImport();
    const snapshot = JSON.stringify(t.S.accounts);
    t.parseCSV(file(...BASE)); t.confirmImport();
    expect(JSON.stringify(t.S.accounts)).toBe(snapshot);
  });

  it('biens et crédits : écrits dans leur stockage', () => {
    const t = make();
    t.parseCSV(file(
      row({ nature: 'Bien', nom: 'Appartement', categorie: 'Résidence principale', date: '2021-03-01', prix: '320000', notaire: '24000' }),
      row({ nature: 'Crédit immobilier', bien: 'Appartement', nom: 'Prêt', montant: '250000', taux: '1,35', duree: '20', premiere: '2021-04-05' }),
      row({ nature: 'Crédit', nom: 'Voiture', categorie: 'Crédit auto', montant: '20000', taux: '3,9', duree: '5', date: '2024-01-10' }),
    ));
    expect(t.title()).toBe('3 éléments à importer');
    t.confirmImport();
    expect(t.store.props).toHaveLength(1);
    expect(t.store.props[0].name).toBe('Appartement');
    expect(t.store.props[0].loans).toHaveLength(1);
    expect(t.store.credits).toHaveLength(1);
    expect(t.store.credits[0].name).toBe('Voiture');
  });

  it('un écran Biens ou Crédits ouvert pendant l\'import est redessiné', () => {
    const t = make();
    t.S.screen = 'immo';
    t.els['s-immo'] = { classList: classList() };
    t.parseCSV(file(row({ nature: 'Bien', nom: 'Appartement', categorie: 'Résidence principale', date: '2021-03-01', prix: '320000' })));
    t.confirmImport();
    expect(t.renderScreen).toHaveBeenCalledWith('immo');
  });
});

describe('lignes refusées : confirmation avant d\'importer le reste', () => {
  const withError = () => file(...BASE, row({ nature: 'Apport', compte: 'Inconnu', date: '2025-01-01', montant: '100' }));

  it('demandez confirmation (singulier), masquez l\'aperçu pendant la question, n\'écrit rien tant que non confirmé', () => {
    const t = make();
    t.parseCSV(withError());
    t.confirmImport();
    expect(t.openConfirm).toHaveBeenCalledTimes(1);
    expect(t.hold.msg).toBe('1 ligne illisible ou incohérente ne sera pas importée. Importer le reste ?');
    expect(t.hold.label).toBe('Importer');
    expect(t.shown()).toBe(false);          // la confirmation passerait sous l'aperçu sinon
    expect(t.S.accounts).toEqual([]);
    expect(t.saveData).not.toHaveBeenCalled();
  });
  it('« Annuler » : l\'aperçu revient, rien n\'est écrit', () => {
    const t = make();
    t.parseCSV(withError());
    t.confirmImport();
    t.hold.onCancel();
    expect(t.shown()).toBe(true);
    expect(t.S.accounts).toEqual([]);
  });
  it('« Importer » : le reste est importé (3 éléments), pas la ligne refusée', () => {
    const t = make();
    t.parseCSV(withError());
    t.confirmImport();
    t.hold.run();
    expect(t.S.accounts.map(a => a.name)).toEqual(['CTO']);
    expect(t.toast).toHaveBeenLastCalledWith('3 éléments importés ✓');
  });
  it('plusieurs lignes refusées : pluriel dans la question', () => {
    const t = make();
    t.parseCSV(file(...BASE,
      row({ nature: 'Apport', compte: 'Inconnu', date: '2025-01-01', montant: '100' }),
      row({ nature: 'Apport', compte: 'Autre', date: '2025-01-01', montant: '100' })));
    t.confirmImport();
    expect(t.hold.msg).toBe('2 lignes illisibles ou incohérentes ne seront pas importées. Importer le reste ?');
  });
});

describe('sécurité de l\'écriture', () => {
  it('l\'état a changé entre l\'aperçu et « Importer » : rien n\'est appliqué, l\'aperçu est refait', () => {
    const t = make();
    t.parseCSV(file(...BASE));
    // pendant l'aperçu, le compte « CTO » est créé autrement (autre fenêtre, synchro…) : ce qui était montré n'est plus vrai
    t.S.accounts = [{ id: 'x', name: 'CTO', type: 'Compte-Titres Ordinaire', currency: 'EUR', value: 0, holdings: [], cashflows: [] }];
    t.confirmImport();
    expect(t.toast).toHaveBeenCalledWith('Les données ont changé pendant l\'aperçu : vérifiez à nouveau');
    expect(t.saveData).not.toHaveBeenCalled();
    expect(t.S.accounts).toHaveLength(1);
    expect(t.S.accounts[0].id).toBe('x');   // l'état courant n'est pas écrasé par l'ancien plan
    expect(t.shown()).toBe(true);
  });

  it('biens ou crédits devenus illisibles pendant l\'aperçu : import refusé', () => {
    const t = make();
    t.parseCSV(file(row({ nature: 'Crédit', nom: 'Auto', categorie: 'Crédit auto', montant: '10000', taux: '3', duree: '5', date: '2024-01-10' })));
    t.flags.crError = 'corrompu';
    t.confirmImport();
    expect(t.toast).toHaveBeenCalledWith('Import impossible : biens ou crédits illisibles');
    expect(t.crSave).not.toHaveBeenCalled();
    expect(t.saveData).not.toHaveBeenCalled();
  });

  it('écriture des biens refusée : aucun compte remplacé', () => {
    const t = make({ imSaveOk: false });
    t.parseCSV(file(row(CTO), row({ nature: 'Bien', nom: 'Appart', categorie: 'Résidence principale', date: '2021-03-01', prix: '300000' })));
    t.confirmImport();
    expect(t.S.accounts).toEqual([]);
    expect(t.saveData).not.toHaveBeenCalled();
  });

  it('écriture des crédits refusée après celle des biens : les biens sont remis comme avant (pas d\'import à moitié fait)', () => {
    const before = [{ id: 'p0', name: 'Ancien bien', kind: 'main', buyDate: '2010-01-01', price: 100000, loans: [] }];
    const t = make({ properties: before, crSaveOk: false });
    t.parseCSV(file(
      row({ nature: 'Bien', nom: 'Appartement', categorie: 'Résidence principale', date: '2021-03-01', prix: '320000' }),
      row({ nature: 'Crédit', nom: 'Voiture', categorie: 'Crédit auto', montant: '20000', taux: '3,9', duree: '5', date: '2024-01-10' })));
    t.confirmImport();
    expect(t.imSave).toHaveBeenCalledTimes(2);                        // écriture, puis retour arrière
    expect(t.imSave.mock.calls[1][0]).toEqual(before);
    expect(t.store.props).toEqual(before);
    expect(t.S.accounts).toEqual([]);
    expect(t.saveData).not.toHaveBeenCalled();
  });

  it('fermer l\'aperçu abandonne le plan : « Importer » ne réutilise pas un plan périmé', () => {
    const t = make();
    t.parseCSV(file(...BASE));
    t.closeCsvModal();
    expect(t.shown()).toBe(false);
    t.els['csv-acc-select'] = { value: '' };   // chemin « import générique » sans aperçu : compte introuvable
    t.confirmImport();
    expect(t.S.accounts).toEqual([]);
    expect(t.saveData).not.toHaveBeenCalled();
  });
});

// ═══════════════════════════════════════════════
describe('exportCsvFull', () => {
  async function exported(t) {
    let blob;
    vi.spyOn(URL, 'createObjectURL').mockImplementation(b => { blob = b; return 'blob:x'; });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    t.exportCsvFull();
    return { blob, text: blob ? await blob.text() : null, bytes: blob ? new Uint8Array(await blob.arrayBuffer()) : null };
  }
  const withData = () => {
    const t = make();
    t.parseCSV(file(...BASE)); t.confirmImport(); t.toast.mockClear();
    return t;
  };

  it('fichier .csv daté, avec BOM (Excel), en-têtes et lignes ; lien temporaire cliqué puis retiré', async () => {
    vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(2026, 11, 5, 12));
    const t = withData();
    const { blob, text, bytes } = await exported(t);
    expect(blob.type).toBe('text/csv;charset=utf-8');
    expect([...bytes.slice(0, 3)]).toEqual([0xEF, 0xBB, 0xBF]);   // BOM UTF-8 : Excel reconnaît les accents (Blob.text() le retire)
    expect(text).toContain('Nature;Date;Compte');
    expect(text).toContain('Achat;2024-01-04;CTO');
    expect(t.anchor.download).toBe('mon-patrimoine-2026-12-05.csv');
    expect(t.anchor.click).toHaveBeenCalledTimes(1);
    expect(t.document.body.removeChild).toHaveBeenCalledWith(t.anchor);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:x');
    expect(t.toast).toHaveBeenCalledWith('3 lignes exportées');
  });

  it('mode démo : « -demo » dans le nom du fichier (jamais confondu avec les vraies données)', async () => {
    vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(2026, 11, 5, 12));
    const t = withData();
    t.S.isDemo = true;
    await exported(t);
    expect(t.anchor.download).toBe('mon-patrimoine-2026-12-05-demo.csv');
  });

  it('comptes liés ou suivis par une adresse crypto : non exportés, et le message les nomme', async () => {
    const t = withData();
    t.S.accounts.push({ id: 'l', name: 'eToro', sync: { provider: 'etoro' }, holdings: [], cashflows: [] },
      { id: 'w', name: 'Ledger', wallets: [{ chain: 'btc', address: 'bc1q' }], holdings: [], cashflows: [] });
    const { text } = await exported(t);
    expect(text).not.toContain('eToro');
    expect(text).not.toContain('Ledger');
    expect(t.toast).toHaveBeenCalledWith('3 lignes exportées · non exportés (comptes liés ou adresse crypto) : eToro, Ledger');
  });

  it('une seule ligne : singulier', async () => {
    const t = make({ accounts: [{ id: 'a', name: 'Livret', type: 'Livret A', currency: 'EUR', holdings: [], cashflows: [] }] });
    await exported(t);
    expect(t.toast).toHaveBeenCalledWith('1 ligne exportée');
  });

  it('biens ou crédits illisibles : export refusé (le fichier serait incomplet), aucun téléchargement', async () => {
    const t = make({ imError: 'x' });
    const { blob } = await exported(t);
    expect(blob).toBeUndefined();
    expect(t.toast).toHaveBeenCalledWith('Export impossible : biens immobiliers illisibles');
    expect(t.anchor.click).not.toHaveBeenCalled();
  });

  it('aller-retour : le fichier exporté se réimporte à l\'identique sur un appareil vide', async () => {
    const t = make();
    t.parseCSV(file(
      ...BASE,
      row({ nature: 'Bien', nom: 'Appartement', categorie: 'Résidence principale', date: '2021-03-01', prix: '320000', notaire: '24000' }),
      row({ nature: 'Crédit', nom: 'Voiture', categorie: 'Crédit auto', montant: '20000', taux: '3,9', duree: '5', date: '2024-01-10' })));
    t.confirmImport();
    const { text } = await exported(t);
    const other = make();
    other.parseCSV(text);
    expect(other.title()).toBe('5 éléments à importer');   // compte + apport + achat + bien + crédit
    other.confirmImport();
    expect(other.S.accounts[0]).toMatchObject({ name: 'CTO', type: 'Compte-Titres Ordinaire' });
    expect(other.S.accounts[0].holdings[0].transactions).toEqual(t.S.accounts[0].holdings[0].transactions);
    expect(other.store.props.map(p => p.name)).toEqual(['Appartement']);
    expect(other.store.credits.map(c => c.name)).toEqual(['Voiture']);
  });
});
