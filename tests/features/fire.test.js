import { describe, it, expect } from 'vitest';
import { loadClassic } from '../helpers/load-classic.js';

const F = loadClassic('js/features/fire.ts', { exports: ['fireTarget', 'fireMonths', 'fireWhen', 'firePlan', 'fireInput', 'fireRead', 'fireSave', 'STORE_FIRE_PREFIX'] });
const store = (init = {}) => { const m = { ...init }; return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, m }; };

describe('indépendance financière : capital visé', () => {
  it('3 000 €/mois à 4 % → 900 000 € (25 fois les dépenses annuelles) ; à 3 % → 1 200 000 €', () => {
    expect(F.fireTarget(3000, 4)).toBe(900000);
    expect(F.fireTarget(3000, 3)).toBeCloseTo(1200000, 6);
    expect(F.fireTarget(0)).toBeNull();
  });
});

describe('indépendance financière : date d arrivée d après la projection (12/12)', () => {
  // projection simple : capital + 1 000 par mois, l'écart de rendement ajoute 100 par mois et par point
  const project = (m, delta) => 100000 + m * (1000 + 100 * delta);
  it('premier mois où la projection atteint le capital visé ; 0 si déjà atteint ; null au-delà de 60 ans', () => {
    expect(F.fireMonths(160000, project, 0)).toBe(60);
    expect(F.fireMonths(50000, project, 0)).toBe(0);
    expect(F.fireMonths(10e9, project, 0)).toBeNull();
    expect(F.fireMonths(160000, () => { throw new RangeError('x'); }, 0)).toBeNull();
  });
  it('mois et année d arrivée', () => {
    expect(F.fireWhen(60, '2026-12-11')).toEqual({ months: 60, years: 5, year: 2031, month: 12 });
    expect(F.fireWhen(1, '2026-12-11')).toMatchObject({ year: 2027, month: 1 });
    expect(F.fireWhen(null, '2026-12-11')).toBeNull();
  });
  it('plan : capital visé, progression, et les trois scénarios de la projection (prudent plus tard, optimiste plus tôt)', () => {
    const p = F.firePlan(100000, { spending: 1000, rate: 4 }, '2026-12-11', project);
    expect(p.target).toBe(300000);
    expect(p.progress).toBeCloseTo(1 / 3, 6);
    expect(p.reach.central.months).toBe(200);
    expect(p.reach.prudent.months).toBe(286);     // 200 000 ÷ 700 par mois → 285,7
    expect(p.reach.optimistic.months).toBe(154);  // 200 000 ÷ 1 300 → 153,8
    expect(F.firePlan(1, { spending: null }, '2026-12-11')).toBeNull();
    expect(F.firePlan(100000, { spending: 1000 }, '2026-12-11').reach).toBeNull();   // sans projection : pas de date
  });
  it('taux de retrait hors liste : 4 % retenu', () => {
    expect(F.firePlan(0, { spending: 1000, rate: 7 }, '2026-01-01').rate).toBe(4);
  });
});

describe('indépendance financière : saisie et stockage par mode', () => {
  it('saisie : dépenses et taux seulement ; vide = non renseigné ; texte refusé', () => {
    expect(F.fireInput({ spending: '3 000', rate: '3.5' })).toEqual({ settings: { spending: 3000, rate: 3.5 } });
    expect(F.fireInput({ spending: '' })).toEqual({ settings: { spending: null, rate: 4 } });
    expect(F.fireInput({ spending: 'abc' }).error).toMatch(/Dépenses/);
  });
  it('l épargne vient de l investissement programmé : une ancienne épargne saisie ici est ignorée', () => {
    const st = store({ 'patrimoine-fire-real': '{"spending":3000,"saving":800,"rate":4}' });
    expect(F.fireRead(st, 'real')).toEqual({ spending: 3000, rate: 4 });
    expect(F.firePlan(0, F.fireRead(st, 'real'), '2026-12-11')).not.toHaveProperty('saving');
  });
  it('clé patrimoine-fire-<mode> (sauvegardée) ; données illisibles → réglages vides', () => {
    const st = store({ 'patrimoine-fire-demo': '{oops' });
    expect(F.fireRead(st, 'demo')).toEqual({});
    F.fireSave(st, 'real', { spending: 2500, rate: 4 });
    expect(st.m['patrimoine-fire-real']).toBe('{"spending":2500,"rate":4}');
    expect(F.fireRead(st, 'real')).toEqual({ spending: 2500, rate: 4 });
    expect(F.STORE_FIRE_PREFIX.startsWith('patrimoine-')).toBe(true);
  });
});
