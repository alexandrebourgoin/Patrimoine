// Plafonds en euros quelle que soit la devise de l'appli (12/12 : devise d'affichage CHF)
import { describe, it, expect } from 'vitest';
import '../../src/utils.ts';
import { loadClassic } from '../helpers/load-classic.js';

const FX = { EUR: 1, USD: 1.08, CHF: 0.94 };   // unités par euro
const make = currency => loadClassic('js/features/tax-envelope.ts', {
  globals: {
    S: { currency }, toRefCcy: (v, c) => globalThis.PU.toRefCcy(v, c, FX, currency),
    masked: v => `${v.toFixed(0)} ${currency}`, maskedNative: (v, c) => `${v.toFixed(0)} ${c}`,
  },
  exports: ['envConvEur', 'maskedEur'],
});

describe('envConvEur / maskedEur', () => {
  it('appli en euros : rien ne change', () => {
    const T = make('EUR');
    expect(T.envConvEur(1000, 'EUR')).toBeCloseTo(1000, 8);
    expect(T.maskedEur(150000)).toBe('150000 EUR');
  });
  it('appli en CHF : un versement en euros reste en euros, un versement en CHF est converti', () => {
    const T = make('CHF');
    expect(T.envConvEur(1000, 'EUR')).toBeCloseTo(1000, 8);
    expect(T.envConvEur(940, 'CHF')).toBeCloseTo(1000, 8);
    expect(T.maskedEur(150000)).toBe('150000 EUR');   // plafond du PEA affiché en euros
  });
});
