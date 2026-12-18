import { describe, expect, it } from 'vitest';
import '../../src/utils.ts';
import { loadClassic } from '../helpers/load-classic.js';

// CSV « Mon Patrimoine » : PEA jeune et année de naissance du titulaire (acc.peaYoung, acc.holderBirthYear), sur la ligne Compte
const PU = globalThis.PU;
const rules = loadClassic('js/features/account-rules.ts', { exports: ['ACCOUNT_TYPES', 'accTypeLimitError', 'assetTypeError'] });
const txc = loadClassic('js/features/transaction-check.ts', { globals: { PU, fmtDate: d => d }, exports: ['txCheckAdd'] });
const G = { ...rules, ...txc, SECURITIES_DB: {}, ISIN_MAP: {}, FX_RATES: { EUR: 1 } };
const F = loadClassic('js/features/csv-full.ts', { globals: G, exports: ['csvfTable', 'csvfParse', 'csvfPlan', 'csvfExport', 'CSVF_COLS'] });

let n = 0;
const ids = p => `${p}${++n}`;
const st = over => ({ accounts: [], properties: [], credits: [], today: '2026-12-15', appCcy: 'EUR', ids, ...over });
const HDR = F.CSVF_COLS.map(([, l]) => l).join(';');
const row = o => F.CSVF_COLS.map(([k]) => o[k] ?? '').join(';');
const plan = (lines, s = st()) => F.csvfPlan(F.csvfParse(F.csvfTable([HDR, ...lines].join('\n'))), s);
const strip = o => JSON.parse(JSON.stringify(o, (k, v) => (k === 'id' ? undefined : v)));
const PEA = "Plan d'Épargne en Actions (PEA)";
const LINES = [
  row({ nature: 'Compte', compte: 'PEA de Léa', typecompte: PEA, peajeune: 'oui', naissance: '2005' }),
  row({ nature: 'Compte', compte: 'Livret Jeune de Tom', typecompte: 'Livret Jeune', naissance: '2012' }),
];

describe('comptes jeunes', () => {
  it('import : case PEA jeune et année de naissance du titulaire', () => {
    const p = plan(LINES);
    expect(p.errors).toEqual([]);
    expect(p.accounts.map(a => [a.peaYoung, a.holderBirthYear])).toEqual([[true, 2005], [undefined, 2012]]);
  });
  it('année illisible : ligne refusée ; sur un autre type : compte créé, valeur ignorée et signalée', () => {
    const p = plan([row({ nature: 'Compte', compte: 'A', typecompte: PEA, naissance: '20O5' }),
      row({ nature: 'Compte', compte: 'B', typecompte: 'Compte-Titres Ordinaire', peajeune: 'oui', naissance: '2005' })]);
    expect(p.errors.map(e => e.line)).toEqual([2]);
    expect(p.accounts.map(a => a.name)).toEqual(['B']);
    expect(p.accounts[0].peaYoung).toBeUndefined();
    expect(p.accounts[0].holderBirthYear).toBeUndefined();
    expect(p.warnings).toHaveLength(2);
  });
  it('export puis réimport sur un appareil vide : mêmes valeurs', () => {
    const p = plan(LINES);
    const again = F.csvfPlan(F.csvfParse(F.csvfTable(F.csvfExport(p).text)), st());
    expect(again.errors).toEqual([]);
    expect(strip(again.accounts)).toEqual(strip(p.accounts));
  });
});
