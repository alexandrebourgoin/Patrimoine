import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { loadClassic } from '../helpers/load-classic.js';

// Écrans secondaires (Ordres, Immobilier, DCA, Assistant, Réglages, Compte, fiche titre, titre suivi) :
// la barre « Retour » doit toujours proposer le menu burger, comme la barre du haut des écrans principaux.
const S = { assistantEnabled: false };
const shell = loadClassic('js/core/shell.ts', {
  globals: { S, assistantAlertCount: () => 0 },
  exports: ['backBarHTML', 'burgerBtnHTML', 'renderTopBar'],
});

describe('barre « Retour » des écrans secondaires', () => {
  it('contient le lien retour (id js-back) et le bouton burger (id js-burger-btn)', () => {
    const html = shell.backBarHTML();
    expect(html).toContain('id="js-back"');
    expect(html).toContain('Retour');
    expect(html).toContain('id="js-burger-btn"');
  });
  it('acceptez un libellé de retour (nom du compte, « Retour aux biens »)', () => {
    expect(shell.backBarHTML('Retour aux biens')).toContain('Retour aux biens');
  });
  it('même bouton burger que la barre du haut, pastille de l\'assistant comprise', () => {
    S.assistantEnabled = true;
    const sh = loadClassic('js/core/shell.ts', {
      globals: { S, assistantAlertCount: () => 3 },
      exports: ['backBarHTML', 'renderTopBar'],
    });
    expect(sh.backBarHTML()).toContain('<span class="assistant-badge">3</span>');
    expect(sh.renderTopBar()).toContain('<span class="assistant-badge">3</span>');
    S.assistantEnabled = false;
  });
  it.each([
    'js/screens/account.ts', 'js/screens/stock.ts', 'js/screens/watch.ts', 'js/screens/immo.ts',
  ])('écran de détail %s : barre « Retour » + burger (backBarHTML)', (f) => {
    const src = readFileSync('src/' + f, 'utf8');
    expect(src).toContain('backBarHTML(');
    expect(src).not.toContain('class="back tap"');
  });
  it.each([
    ['orders', 'js/screens/orders.ts'], ['immo', 'js/screens/immo.ts'], ['dca', 'js/features/dca.ts'],
    ['assistant', 'js/screens/assistant.ts'], ['settings', 'js/screens/settings.ts'], ['stale', 'js/screens/stale.ts'],
  ])('écran de module %s : nom du module + burger, sans « Retour » (moduleBarHTML)', (key, f) => {
    const src = readFileSync('src/' + f, 'utf8');
    expect(src).toContain(`moduleBarHTML('${key}'`);
    expect(src).not.toContain('class="back tap"');
  });
  it('moduleBarHTML : titre du module et burger, aucun lien retour', () => {
    const sh = loadClassic('js/core/shell.ts', { globals: { S, assistantAlertCount: () => 0 }, exports: ['moduleBarHTML'] });
    const html = sh.moduleBarHTML('immo', 'Sous-titre');
    expect(html).toContain('<div class="top-bar-title">Immo & crédits</div>');
    expect(html).toContain('id="js-burger-btn"');
    expect(html).toContain('<div class="module-sub">Sous-titre</div>');
    expect(html).not.toContain('js-back');
  });
});

describe('barre du bas sur les écrans de module', () => {
  const S2 = { assistantEnabled: true, navItems: ['dashboard', 'comptes', 'orders'] };
  const sh = loadClassic('js/core/shell.ts', {
    globals: { S: S2, assistantAlertCount: () => 0, NAV_SCREENS: ['dashboard', 'comptes', 'recherche', 'analysis'] },
    exports: ['navVisibleFor', 'navActiveFor'],
  });
  it('visible sur un module même absent des raccourcis (DCA, Immobilier, Réglages…)', () => {
    for (const k of ['dca', 'immo', 'settings', 'assistant', 'orders']) expect(sh.navVisibleFor(k)).toBe(true);
  });
  it('visible partout : écrans principaux et écrans de détail (on ne perd jamais le menu)', () => {
    expect(sh.navVisibleFor('dashboard')).toBe(true);
    for (const k of ['account', 'stock', 'watchstock', 'immodetail', 'creditdetail']) expect(sh.navVisibleFor(k)).toBe(true);
  });
  it('sur un écran de détail, l\'onglet de son module est allumé', () => {
    expect(sh.navActiveFor('account')).toBe('comptes');
    expect(sh.navActiveFor('stock')).toBe('comptes');
    expect(sh.navActiveFor('immodetail')).toBe('immo');
    expect(sh.navActiveFor('creditdetail')).toBe('immo');   // les crédits sont dans « Immo & crédits »
    expect(sh.navActiveFor('orders')).toBe('orders');
  });
});
