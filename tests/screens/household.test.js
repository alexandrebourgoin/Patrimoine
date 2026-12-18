import { describe, it, expect } from 'vitest';
import { loadClassic } from '../helpers/load-classic.js';

const make = (mode, nets) => {
  let full = false;
  const withFullShares = fn => { full = true; try { return fn(); } finally { full = false; } };
  const H = loadClassic('js/features/household.ts', { globals: { withFullShares }, exports: ['householdMode', 'householdSetMode', 'householdDiffers'] });
  const wealthNow = () => (full ? { net: nets[1], gross: nets[1] } : { net: nets[0], gross: nets[0] });
  return loadClassic('js/screens/household.ts', {
    globals: { ...H, S: {}, masked: v => `${v} €`, localStorage: { getItem: () => JSON.stringify({ mode }), setItem() {} }, wealthNow },
    exports: ['householdActive', 'householdChipsHTML', 'householdHomeLineHTML'],
  });
};

describe('bascule « Ma part / Foyer »', () => {
  it('rien à basculer si tout est détenu à 100 %', () => {
    const t = make('household', [1000, 1000]);
    expect(t.householdChipsHTML()).toBe('');
    expect(t.householdActive()).toBe(false);
    expect(t.householdHomeLineHTML()).toBe('');
  });
  it('vue Ma part : boutons, total du foyer indiqué ; pas de rappel sur l Accueil', () => {
    const t = make('mine', [5000, 10000]);
    const h = t.householdChipsHTML();
    expect(h).toContain('data-foyer="household"');
    expect(h).toContain('10000 €');
    expect(t.householdHomeLineHTML()).toBe('');
  });
  it('vue Foyer : ma part rappelée sur la carte, total du foyer sur l Accueil', () => {
    const t = make('household', [5000, 10000]);
    expect(t.householdActive()).toBe(true);
    expect(t.householdChipsHTML()).toContain('Ma part : 5000 €');
    expect(t.householdHomeLineHTML()).toContain('Foyer (100 %) : <b>10000 €</b>');
  });
});
