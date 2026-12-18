import { describe, it, expect } from 'vitest';
import { loadClassic } from '../helpers/load-classic.js';

const P = loadClassic('js/features/pillar3a.ts', { exports: ['isPillar3aAccount', 'pillar3aStatus'] });
const make = (accounts, today) => loadClassic('js/screens/pillar3a.ts', {
  globals: { ...P, S: { accounts }, maskedNative: (v, c) => `${Math.round(v)} ${c}`, esc: s => String(s), _dayKey: () => today, toRefCcy: v => v },
  exports: ['pillar3aCardHTML'],
});
const dep = (date, amount) => ({ type: 'DEP', amount, date, ccy: 'CHF' });
const acc = (cashflows, o = {}) => ({ id: 'p', type: 'Pilier 3a', currency: 'CHF', cashflows, ...o });

describe('carte « Versements 3a »', () => {
  it('absente hors pilier 3a et sur un compte observé', () => {
    expect(make([], '2026-12-11').pillar3aCardHTML({ id: 'x', type: 'Livret A' })).toBe('');
    expect(make([], '2026-12-11').pillar3aCardHTML(acc([], { observer: true }))).toBe('');
  });
  it('reste à verser, lacune 2025, rachat possible une fois le plafond versé', () => {
    const a = acc([dep('2025-06-01', 5000), dep('2026-06-01', 5500)]);
    const h = make([a], '2026-12-11').pillar3aCardHTML(a);
    expect(h).toContain('Reste à verser en 2026');
    expect(h).toContain('1758 CHF');
    expect(h).toContain("jusqu'en 2035");
    expect(h).toContain('après les 1758 CHF restants');
  });
  it('plafond atteint ; plusieurs comptes 3a additionnés', () => {
    const a = acc([dep('2025-06-01', 7258), dep('2026-01-05', 4000)]), b = acc([dep('2026-02-01', 3258)], { id: 'b' });
    const h = make([a, b], '2026-12-11').pillar3aCardHTML(a);
    expect(h).toContain('Plafond 2026 atteint');
    expect(h).toContain('vos 2 comptes 3a');
    expect(h).not.toContain('Lacunes rattrapables');
  });
  it('lacune rachetée en partie : le reste perdu est signalé (12/12)', () => {
    const a = acc([dep('2027-01-15', 7373 * 2)]);
    expect(make([a], '2027-02-01').pillar3aCardHTML(a)).toContain('une lacune ne se rachète qu\'une fois');
  });
  it('plafond de l année pas encore enregistré : signalé', () => {
    expect(make([acc([])], '2028-01-10').pillar3aCardHTML(acc([]))).toContain('pas encore enregistré');
  });
});
