import { describe, it, expect } from 'vitest';
import { loadClassic } from '../helpers/load-classic.js';
import { LOAN } from '../helpers/loan.js';

const CR = loadClassic('js/features/credits.ts', { globals: { ...LOAN, S: {} }, exports: ['creditTotals'] });
const calc = loadClassic('js/features/realestate-calc.ts', { globals: LOAN, exports: ['immoCalc'] });
const W = loadClassic('js/features/wealth.ts', {
  globals: { ...calc, ...CR, accJointAllowed: t => t !== 'Livret A' },
  exports: ['withFullShares', 'accShare', 'financialWealth', 'wealthBreakdown', 'analysisData'],
});
const H = loadClassic('js/features/household.ts', { globals: { withFullShares: W.withFullShares }, exports: ['householdMode', 'householdSetMode', 'householdDiffers', 'STORE_VIEW'] });
const store = (init = {}) => { const m = { ...init }; return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, m }; };

const TODAY = '2026-12-11';
const joint = { id: 'j', type: 'Compte-Titres Ordinaire', value: 10000, share: 50, holdings: [] };
const livret = { id: 'l', type: 'Livret A', value: 5000, share: 50, holdings: [] };
const house = { id: 'p', name: 'Maison', kind: 'main', buyDate: '2020-01-01', price: 400000, growth: 0, share: 50, loan: null };

describe('vue Foyer : calcul à 100 % le temps d un rendu', () => {
  it('comptes joints et biens partagés comptés entiers ; un livret reste à 100 % dans les deux vues', () => {
    expect(W.financialWealth([joint, livret])).toBe(10000);
    expect(W.withFullShares(() => W.financialWealth([joint, livret]))).toBe(15000);
    const mine = W.wealthBreakdown([joint], [house], TODAY), all = W.withFullShares(() => W.wealthBreakdown([joint], [house], TODAY));
    expect(mine.property).toBe(200000);
    expect(all.property).toBe(400000);
    expect(all.net - mine.net).toBe(205000);
  });
  it('crédit partagé : dette entière en vue Foyer', () => {
    const car = { id: 'c1', name: 'Voiture', kind: 'auto', amount: 15000, rate: 4.5, years: 5, signDate: '2025-03-10', insurance: 12, debtShare: 50 };
    const mine = W.wealthBreakdown([], [], TODAY, [car]).otherDebt, all = W.withFullShares(() => W.wealthBreakdown([], [], TODAY, [car])).otherDebt;
    expect(mine).toBeGreaterThan(0);
    expect(all).toBeCloseTo(mine * 2, 6);
  });
  it('hors du calcul, tout revient à ma part (historique et performances non touchés), même après une erreur', () => {
    W.withFullShares(() => W.accShare(joint));
    expect(W.accShare(joint)).toBe(0.5);
    expect(() => W.withFullShares(() => { throw new Error('x'); })).toThrow('x');
    expect(W.accShare(joint)).toBe(0.5);
  });
  it('répartitions de la Synthèse à 100 % en vue Foyer', () => {
    const d = W.withFullShares(() => W.analysisData([joint], [], TODAY, () => 0));
    expect(d.byAccType['Compte-Titres Ordinaire']).toBe(10000);
    expect(W.analysisData([joint], [], TODAY, () => 0).byAccType['Compte-Titres Ordinaire']).toBe(5000);
  });
});

describe('vue Foyer : préférence et utilité', () => {
  it('préférence sous patrimoine-vue ; absente ou illisible → ma part', () => {
    const st = store({ 'patrimoine-vue': '{oops' });
    expect(H.householdMode(st)).toBe('mine');
    H.householdSetMode(st, 'household');
    expect(H.householdMode(st)).toBe('household');
    expect(H.STORE_VIEW).toBe('patrimoine-vue');
  });
  it('la bascule ne sert que s il existe un compte, un bien ou un crédit partagé', () => {
    expect(H.householdDiffers(() => W.wealthBreakdown([joint], [], TODAY))).toEqual({ differs: true, mine: 5000, household: 10000 });
    expect(H.householdDiffers(() => W.wealthBreakdown([{ ...joint, share: 100 }], [], TODAY)).differs).toBe(false);
  });
});
