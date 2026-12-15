import { describe, it, expect } from 'vitest';
import { loadClassic } from '../helpers/load-classic.js';

const document = { createElement: () => ({ getContext: () => null }), getElementById: () => null };
const M = loadClassic('js/screens/map-labels.ts', { globals: { document, window: { addEventListener() {} }, MutationObserver: undefined }, exports: ['mapLabelFits'] });
const m = s => s.length * 8;   // 8 px par caractère

describe('carte « Où est votre argent » : nom gardé seulement s\'il tient en entier', () => {
  it('un mot composé trop large masque le nom (pas de coupure à « Compte- »)', () => {
    expect(M.mapLabelFits('Compte-Titres Degiro', 70, 2, m)).toBe(false);   // « Compte-Titres » = 104 px
  });
  it('« ETF / Fonds » sur deux lignes : gardé', () => {
    expect(M.mapLabelFits('ETF / Fonds', 50, 2, m)).toBe(true);
  });
  it('trop de lignes : masqué ; une ligne quand le bloc est bas', () => {
    expect(M.mapLabelFits('Assurance Vie Linxea Spirit', 100, 2, m)).toBe(false);
    expect(M.mapLabelFits('PEA Bourso', 100, 1, m)).toBe(true);
    expect(M.mapLabelFits('PEA Boursorama', 100, 1, m)).toBe(false);
  });
  it('largeur nulle (écran caché) : rien n\'est affirmé', () => {
    expect(M.mapLabelFits('PEA', 0, 2, m)).toBe(false);
  });
});
