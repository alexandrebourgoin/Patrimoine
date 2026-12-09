import { describe, expect, it } from 'vitest';
import { loadClassic } from '../helpers/load-classic.js';

// Balayage gauche / droite : suit l'ordre des onglets affichés dans la barre du bas (demande de Julien, 09/12)
describe('ordre de balayage = barre du bas', () => {
  const calls = [];
  const S = { assistantEnabled: false, navItems: ['dashboard', 'analysis', 'refresh', 'dca', 'comptes'], screen: 'dca' };
  const sh = loadClassic('js/core/shell.js', {
    globals: { S, assistantAlertCount: () => 0, NAV_SCREENS: ['dashboard', 'comptes', 'recherche', 'analysis'], go: (k, d) => calls.push([k, d]) },
    exports: ['navSwipeOrder', 'runShortcut'],
  });
  it('les écrans dans l\'ordre affiché, sans les actions ni l\'assistant désactivé', () => {
    expect(sh.navSwipeOrder()).toEqual(['dashboard', 'analysis', 'dca', 'comptes']);
    S.navItems = ['dashboard', 'assistant', 'comptes'];
    expect(sh.navSwipeOrder()).toEqual(['dashboard', 'comptes']);
    S.navItems = ['dashboard', 'analysis', 'refresh', 'dca', 'comptes'];
  });
  it('toucher un onglet : animation dans le sens de la barre (à gauche → « back »)', () => {
    calls.length = 0;
    sh.runShortcut('analysis');            // depuis dca, analysis est à gauche
    sh.runShortcut('comptes');             // depuis dca, comptes est à droite
    expect(calls).toEqual([['analysis', 'back'], ['comptes', 'forward']]);
  });
});
