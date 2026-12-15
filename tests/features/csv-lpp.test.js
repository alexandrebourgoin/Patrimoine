import { describe, expect, it } from 'vitest';
import '../../src/utils.ts';
import { loadClassic } from '../helpers/load-classic.js';

// CSV « Mon Patrimoine » : certificat de prévoyance d'un 2e pilier ou d'un libre passage (acc.lpp), sur la ligne Compte
const PU = globalThis.PU;
const rules = loadClassic('js/features/account-rules.ts', { exports: ['ACCOUNT_TYPES', 'accTypeLimitError', 'assetTypeError'] });
const lpp = loadClassic('js/features/lpp.ts', { exports: ['isLppType', 'LPP_TYPE', 'LPP_FREE_TYPE'] });
const txc = loadClassic('js/features/transaction-check.ts', { globals: { PU, fmtDate: d => d }, exports: ['txCheckAdd'] });
const G = { ...rules, ...txc, isLppType: lpp.isLppType, SECURITIES_DB: {}, ISIN_MAP: {}, FX_RATES: { EUR: 1, CHF: 1.05 } };
const F = loadClassic('js/features/csv-full.ts', { globals: G, exports: ['csvfTable', 'csvfParse', 'csvfPlan', 'csvfExport', 'CSVF_COLS'] });

const TODAY = '2026-12-15';
let n = 0;
const ids = p => `${p}${++n}`;
const st = over => ({ accounts: [], properties: [], credits: [], today: TODAY, appCcy: 'CHF', ids, ...over });
const HDR = F.CSVF_COLS.map(([, l]) => l).join(';');
const row = o => F.CSVF_COLS.map(([k]) => o[k] ?? '').join(';');
const plan = (lines, s = st()) => F.csvfPlan(F.csvfParse(F.csvfTable([HDR, ...lines].join('\n'))), s);
const strip = o => JSON.parse(JSON.stringify(o, (k, v) => (k === 'id' ? undefined : v)));
const LPP = row({ nature: 'Compte', compte: 'Caisse de pension', typecompte: lpp.LPP_TYPE, devise: 'CHF',
  lppdate: '2026-01-31', lppavoir: "85'000", lppcapital: '412 000', lpprente: '24 500', lpprachat: '120000' });

describe('certificat LPP', () => {
  it('import : le certificat est rangé dans le compte créé', () => {
    const p = plan([LPP]);
    expect(p.errors).toEqual([]);
    expect(p.accounts[0].lpp).toEqual({ date: '2026-01-31', avoir: 85000, capital: 412000, pension: 24500, buyIn: 120000 });
  });
  it('montants partiels : seuls ceux remplis sont gardés', () => {
    const p = plan([row({ nature: 'Compte', compte: 'LP', typecompte: lpp.LPP_FREE_TYPE, lppdate: '2026-03-01', lppavoir: '40000' })]);
    expect(p.accounts[0].lpp).toEqual({ date: '2026-03-01', avoir: 40000 });
  });
  it('sans date ou sans montant : ligne refusée en entier (pas de compte sans son certificat)', () => {
    const p = plan([row({ nature: 'Compte', compte: 'A', typecompte: lpp.LPP_TYPE, lppavoir: '1000' }),
      row({ nature: 'Compte', compte: 'B', typecompte: lpp.LPP_TYPE, lppdate: '2026-01-01' })]);
    expect(p.errors.map(e => e.line)).toEqual([2, 3]);
    expect(p.accounts).toEqual([]);
  });
  it('certificat sur un autre type de compte, ou daté dans le futur : compte créé, certificat ignoré et signalé', () => {
    const p = plan([row({ nature: 'Compte', compte: 'CTO', typecompte: 'Compte-Titres Ordinaire', lppdate: '2026-01-01', lppavoir: '1' }),
      row({ nature: 'Compte', compte: 'LPP', typecompte: lpp.LPP_TYPE, lppdate: '2027-01-01', lppavoir: '1' })]);
    expect(p.accounts.map(a => a.lpp)).toEqual([undefined, undefined]);
    expect(p.warnings.map(w => w.line)).toEqual([2, 3]);
  });
  it('export puis réimport sur un appareil vide : même certificat ; par-dessus : doublon', () => {
    const p = plan([LPP]);
    const out = F.csvfExport(p);
    const again = F.csvfPlan(F.csvfParse(F.csvfTable(out.text)), st());
    expect(again.errors).toEqual([]);
    expect(strip(again.accounts)).toEqual(strip(p.accounts));
    const over = F.csvfPlan(F.csvfParse(F.csvfTable(out.text)), st({ accounts: again.accounts }));
    expect(over.dups).toHaveLength(1);
    expect(over.warnings).toEqual([]);
  });
});
