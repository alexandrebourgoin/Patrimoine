import { describe, expect, it } from 'vitest';
import { loadClassic } from '../helpers/load-classic.js';

// « Crédits » fusionné dans « Immo & crédits » : un ancien raccourci ou un ancien lien « credits » ouvre le module immo
describe('module « Immo & crédits » (ancien « Crédits »)', () => {
  const calls = [];
  const S = { assistantEnabled: true, navItems: ['dashboard', 'credits', 'comptes', 'immo'], screen: 'dashboard' };
  const sh = loadClassic('js/core/shell.ts', {
    globals: { S, assistantAlertCount: () => 0, NAV_SCREENS: ['dashboard', 'comptes', 'recherche', 'analysis'], go: (k, d) => calls.push(k) },
    exports: ['NAV_CATALOG', 'sanitizeNavItems', 'runShortcut', 'navLabel'],
  });
  it('une seule entrée de menu, libellé court', () => {
    expect(sh.NAV_CATALOG.credits).toBeUndefined();
    expect(sh.navLabel('immo')).toBe('Immo & crédits');
  });
  it('raccourci « credits » enregistré : remplacé par « immo », sans doublon', () => {
    expect(sh.sanitizeNavItems(['dashboard', 'credits', 'comptes', 'immo'])).toEqual(['dashboard', 'immo', 'comptes']);
  });
  it('lien « credits » (accueil, À surveiller) : ouvrez le module immo', () => {
    sh.runShortcut('credits');
    expect(calls).toEqual(['immo']);
  });
});
