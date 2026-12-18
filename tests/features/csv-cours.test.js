import { describe, expect, it } from 'vitest';
import '../../src/utils.ts';
import { loadClassic } from '../helpers/load-classic.js';

// CSV « Mon Patrimoine » : cours saisis à la main, symboles de cotation, indice de comparaison, « garder le type »
// (js/features/csv-full.ts). Ce qui se perdait à l'export puis au réimport.
const PU = globalThis.PU;
const rules = loadClassic('js/features/account-rules.ts', { exports: ['ACCOUNT_TYPES', 'accTypeLimitError', 'assetTypeError'] });
const txc = loadClassic('js/features/transaction-check.ts', { globals: { PU, fmtDate: d => d }, exports: ['txCheckAdd'] });
const BENCHMARKS = { SPX: { label: 'S&P 500' }, WORLD: { label: 'MSCI World' }, CAC40: { label: 'CAC 40' } };
const G = { ...rules, ...txc, BENCHMARKS, SECURITIES_DB: {}, ISIN_MAP: {}, FX_RATES: { EUR: 1, CHF: 1.05, USD: 1.08 } };
const F = loadClassic('js/features/csv-full.ts', { globals: G, exports: ['csvfTable', 'csvfParse', 'csvfPlan', 'csvfExport', 'CSVF_COLS'] });

const TODAY = '2026-12-15';
let n = 0;
const ids = p => `${p}${++n}`;
const st = over => ({ accounts: [], properties: [], credits: [], today: TODAY, appCcy: 'EUR', ids, ...over });
const HDR = F.CSVF_COLS.map(([, l]) => l).join(';');
const row = o => F.CSVF_COLS.map(([k]) => o[k] ?? '').join(';');
const plan = (lines, s = st()) => F.csvfPlan(F.csvfParse(F.csvfTable([HDR, ...lines].join('\n'))), s);
const strip = o => JSON.parse(JSON.stringify(o, (k, v) => (k === 'id' ? undefined : v)));

const P3A = [
  row({ nature: 'Compte', compte: 'Pilier 3a', typecompte: 'Pilier 3a', devise: 'CHF', indice: 'MSCI World' }),
  row({ nature: 'Achat', compte: 'Pilier 3a', date: '2026-08-04', code: 'CH0429081620', nom: 'UBS World ex CH', categorie: 'ETF', devise: 'CHF', quantite: '2,551', prix: '2158,95' }),
  row({ nature: 'Achat', compte: 'Pilier 3a', date: '2026-08-04', code: 'IBIT', nom: 'iShares Bitcoin Trust', categorie: 'ETF', devise: 'USD', quantite: '12', prix: '36,1842' }),
  row({ nature: 'Cours', compte: 'Pilier 3a', date: '2026-11-27', code: 'CH0429081620', prix: '2058,88' }),
  row({ nature: 'Cours', compte: 'Pilier 3a', code: 'IBIT', symbole: 'IBIT' }),
  row({ nature: 'Symbole', code: 'GPEA', symbole: 'GPEA.PA' }),
  row({ nature: 'Symbole', code: 'AAVE', symbole: 'aave', categorie: 'Crypto' }),
];

describe('import des cours, symboles et indice', () => {
  it('cours saisi à la main : position en cours manuel, à la date du fichier', () => {
    const p = plan(P3A);
    expect(p.errors).toEqual([]);
    const a = p.accounts[0], ubs = a.holdings.find(h => h.ticker === 'CH0429081620'), ibit = a.holdings.find(h => h.ticker === 'IBIT');
    expect(ubs).toMatchObject({ currentPrice: 2058.88, manualPrice: true });
    expect(new Date(ubs.manualAt).toISOString().slice(0, 10)).toBe('2026-11-27');
    expect(ibit.manualPrice).toBeUndefined();
    expect(ibit.yahooSymbol).toBe('IBIT');
    expect(a.benchmark).toBe('WORLD');
    expect(p.symbols).toEqual({ GPEA: { yahoo: 'GPEA.PA' }, AAVE: { cg: 'aave' } });
    expect(p.stats).toMatchObject({ prices: 2, symbols: 2 });
  });
  it('cours d\'un titre jamais acheté, ou daté dans le futur : ligne refusée', () => {
    const p = plan([P3A[0], row({ nature: 'Cours', compte: 'Pilier 3a', code: 'XYZ', prix: '10' }),
      P3A[1], row({ nature: 'Cours', compte: 'Pilier 3a', code: 'CH0429081620', prix: '10', date: '2027-01-01' })]);
    expect(p.errors.map(e => e.line)).toEqual([3, 5]);
    expect(p.errors[0].msg).toMatch(/absent du compte/);
  });
  it('ni prix ni symbole : ligne illisible', () => {
    const p = plan([P3A[0], P3A[1], row({ nature: 'Cours', compte: 'Pilier 3a', code: 'CH0429081620' })]);
    expect(p.errors[0].msg).toMatch(/Prix .* ou Symbole/);
  });
  it('compte déjà présent : un cours plus récent est conservé, le même cours est un doublon', () => {
    const base = plan(P3A);
    const again = plan([row({ nature: 'Cours', compte: 'Pilier 3a', date: '2026-10-01', code: 'CH0429081620', prix: '2000' }),
      row({ nature: 'Cours', compte: 'Pilier 3a', date: '2026-11-27', code: 'CH0429081620', prix: '2058,88' })], st({ accounts: base.accounts }));
    expect(again.warnings[0].msg).toMatch(/plus récent/);
    expect(again.dups).toHaveLength(2);
    expect(again.accounts[0].holdings[0].currentPrice).toBe(2058.88);
  });
  it('symbole déjà choisi : jamais remplacé', () => {
    const p = plan([row({ nature: 'Symbole', code: 'GPEA', symbole: 'GPEA.AS' }), row({ nature: 'Symbole', code: 'AAVE', symbole: 'aave', categorie: 'Crypto' })],
      st({ symbols: { GPEA: { yahoo: 'GPEA.PA' }, AAVE: { cg: 'aave' } } }));
    expect(p.symbols).toEqual({});
    expect(p.warnings[0].msg).toMatch(/déjà choisi/);
    expect(p.dups).toHaveLength(1);
  });
  it('indice : « Aucun », code ou libellé ; inconnu → indice par défaut, signalé', () => {
    const p = plan([row({ nature: 'Compte', compte: 'A', typecompte: 'Compte-Titres Ordinaire', indice: 'Aucun' }),
      row({ nature: 'Compte', compte: 'B', typecompte: 'Compte-Titres Ordinaire', indice: 'spx' }),
      row({ nature: 'Compte', compte: 'C', typecompte: 'Compte-Titres Ordinaire', indice: 'Nikkei' })]);
    expect(p.accounts.map(a => a.benchmark)).toEqual(['', 'SPX', undefined]);
    expect(p.warnings[0]).toMatchObject({ line: 4 });
  });
  it('« Garder le type » : un type retiré reste tel quel, sans proposition de reclassement', () => {
    const p = plan([row({ nature: 'Compte', compte: 'SCPI', typecompte: 'SCPI / Immobilier', gardertype: 'oui' })]);
    expect(p.accounts[0].keepType).toBe('SCPI / Immobilier');
  });
});

describe('export puis réimport', () => {
  it('cours manuels, symboles, indice et type gardé : retrouvés à l\'identique sur un appareil vide', () => {
    const p = plan([...P3A, row({ nature: 'Compte', compte: 'SCPI', typecompte: 'SCPI / Immobilier', gardertype: 'oui', indice: 'Aucun' })]);
    expect(p.errors).toEqual([]);
    const symbols = { ...p.symbols };
    const out = F.csvfExport({ accounts: p.accounts, properties: [], credits: [], symbols });
    const again = F.csvfPlan(F.csvfParse(F.csvfTable(out.text)), st());
    expect(again.errors).toEqual([]);
    expect(strip(again.accounts)).toEqual(strip(p.accounts));
    expect(again.symbols).toEqual(symbols);
    // et réimporté par-dessus : tout est doublon
    const over = F.csvfPlan(F.csvfParse(F.csvfTable(out.text)), st({ accounts: again.accounts, symbols }));
    expect(over.stats).toMatchObject({ accounts: 0, tx: 0, prices: 0, symbols: 0 });
    expect(over.warnings).toEqual([]);
  });
});
