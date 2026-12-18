import { describe, it, expect } from 'vitest';
import '../../src/utils.ts';
import { loadClassic } from '../helpers/load-classic.js';
import { LOAN } from '../helpers/loan.js';

const L = loadClassic('js/features/lpp.ts', {
  exports: ['LPP_TYPE', 'LPP_FREE_TYPE', 'LPP_TYPES', 'isLppAccount', 'lppAmount', 'lppCertificateInput', 'lppSummary', 'lppCertificateStale'],
});
const R = loadClassic('js/features/account-rules.ts', { exports: ['ACCOUNT_TYPES', 'ACC_TYPE_CCY', 'assetTypeError', 'accJointAllowed', 'accDefaultName', 'accTypeTone'] });
const taxEnv = loadClassic('js/features/tax-envelope.ts', { exports: ['TAX_ENVELOPES'] });
const accPerf = loadClassic('js/features/account-perf.ts', { globals: { PU: globalThis.PU }, exports: ['accFlows'] });
const SV = loadClassic('js/features/savings.ts', { globals: { ...taxEnv, ...accPerf }, exports: ['SAVINGS_TYPES', 'savingsView', 'savingsBalanceAt'] });
const calc = loadClassic('js/features/realestate-calc.ts', { globals: LOAN, exports: ['immoCalc'] });
const W = loadClassic('js/features/wealth.ts', { globals: { ...calc, accJointAllowed: R.accJointAllowed }, exports: ['accPocket', 'analysisData', 'financialWealth'] });
const fmtPct = v => (v >= 0 ? '+' : '') + v.toFixed(1) + ' %';
const A = loadClassic('js/features/assistant.ts', {
  globals: { S: {}, accCash: a => a.cash || 0, fmtPct, isLppAccount: L.isLppAccount },
  exports: ['analyzePortfolio'],
});

const TODAY = '2026-12-11';
const lppAcc = (o = {}) => ({ id: 'lpp', name: '2e pilier', type: L.LPP_TYPE, currency: 'CHF', value: 80000, holdings: [], cashflows: [], ...o });

describe('2e pilier et libre passage : types de compte', () => {
  it('proposés dans la liste, groupe Assurance-vie et retraite, devise CHF imposée, un seul titulaire', () => {
    L.LPP_TYPES.forEach(t => {
      expect(R.ACCOUNT_TYPES).toContain(t);
      expect(R.accTypeTone(t)).toBe('retraite');
      expect(R.accJointAllowed(t)).toBe(false);
      expect(R.ACC_TYPE_CCY[t]).toEqual(['CHF', true]);
    });
  });
  it('comptes à solde : versements, intérêts, aucun titre', () => {
    L.LPP_TYPES.forEach(t => {
      expect(SV.SAVINGS_TYPES).toContain(t);
      expect(R.assetTypeError({ type: t }, 'ETF')).not.toBe('');
    });
    expect(SV.savingsView(lppAcc())).toBe(true);
  });
  it('nom proposé : « 2e pilier » suivi de la caisse', () => {
    expect(R.accDefaultName(L.LPP_TYPE, 'CPEG', [])).toBe('2e pilier CPEG');
    expect(R.accDefaultName(L.LPP_FREE_TYPE, '', [])).toBe('Libre passage');
  });
});

describe('certificat de prévoyance', () => {
  it('montants : espaces, apostrophes suisses, virgule décimale ; vide = null ; texte = NaN', () => {
    expect(L.lppAmount("85'000")).toBe(85000);
    expect(L.lppAmount('85 000,50')).toBe(85000.5);
    expect(L.lppAmount('CHF 1200')).toBe(1200);
    expect(L.lppAmount('')).toBeNull();
    expect(L.lppAmount('abc')).toBeNaN();
    expect(L.lppAmount('-5')).toBeNaN();
  });
  it('saisie : date obligatoire et passée, au moins un montant, montants lisibles', () => {
    expect(L.lppCertificateInput({ date: '', avoir: '1' }, TODAY).error).toMatch(/date/);
    expect(L.lppCertificateInput({ date: '2027-01-01', avoir: '1' }, TODAY).error).toMatch(/futur/);
    expect(L.lppCertificateInput({ date: '2026-01-01' }, TODAY).error).toMatch(/au moins un montant/);
    expect(L.lppCertificateInput({ date: '2026-01-01', buyIn: 'x' }, TODAY).error).toMatch(/Rachat possible/);
    expect(L.lppCertificateInput({ date: '2026-01-01', avoir: "82'000", capital: '410000', pension: '', buyIn: '85000' }, TODAY))
      .toEqual({ cert: { date: '2026-01-01', avoir: 82000, capital: 410000, buyIn: 85000 } });
  });
  it('écart entre l avoir du certificat et le solde saisi à sa date', () => {
    const acc = lppAcc({ cashflows: [{ type: 'DEP', amount: 70000, date: '2025-12-31' }, { type: 'INT', amount: 900, date: '2025-12-31' }] });
    const at = d => SV.savingsBalanceAt(acc, d);
    expect(L.lppSummary({ ...acc, lpp: { date: '2026-01-01', avoir: 82000 } }, at).gap).toBe(11100);
    expect(L.lppSummary({ ...acc, lpp: { date: '2026-01-01', avoir: 70900 } }, at).gap).toBe(0);
    expect(L.lppSummary({ ...acc, lpp: { date: '2026-01-01', capital: 1 } }, at).gap).toBeNull();
    expect(L.lppSummary(acc, at)).toBeNull();
  });
  it('certificat ancien au-delà de 15 mois', () => {
    expect(L.lppCertificateStale({ date: '2025-08-31' }, TODAY)).toBe(true);
    expect(L.lppCertificateStale({ date: '2026-01-01' }, TODAY)).toBe(false);
    expect(L.lppCertificateStale(null, TODAY)).toBe(false);
  });
});

describe('patrimoine : l avoir LPP est de la prévoyance, pas du cash', () => {
  it('grande classe « Prévoyance » ; le 3e pilier reste en Bourse', () => {
    expect(W.accPocket({ type: L.LPP_TYPE })).toBe('Prévoyance');
    expect(W.accPocket({ type: L.LPP_FREE_TYPE })).toBe('Prévoyance');
    expect(W.accPocket({ type: 'Pilier 3a' })).toBe('Bourse');
  });
  it('analysisData : le solde va en Prévoyance, jamais en Cash', () => {
    const d = W.analysisData([lppAcc()], [], TODAY, a => a.value);
    expect(d.byPocket).toEqual({ 'Prévoyance': 80000 });
    expect(d.byAsset['Prévoyance']).toBe(80000);
    expect(d.byAsset.Cash).toBeUndefined();
    expect(W.financialWealth([lppAcc()])).toBe(80000);
  });
  it('assistant : un gros avoir LPP ne déclenche pas « Liquidités importantes »', () => {
    const S = { currency: 'EUR', targets: {}, watchlist: [], accounts: [
      lppAcc({ cash: 80000 }),
      { id: 'pea', holdings: [1, 2, 3, 4, 5, 6].map(i => ({ id: 'h' + i, ticker: 'T' + i, name: 'T' + i, valueRef: 1000, sector: 'S' + i, country: 'C' + i, currency: 'EUR', type: 'Action', pnlPct: 0 })) },
    ] };
    expect(A.analyzePortfolio(S).map(r => r.title)).not.toContain('Liquidités importantes');
  });
});
