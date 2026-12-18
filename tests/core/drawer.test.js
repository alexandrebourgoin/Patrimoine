import { describe, it, expect, afterEach, vi } from 'vitest';
import { loadClassic } from '../helpers/load-classic.js';

// Menu burger (tiroir), personnalisation de la barre du bas, masquage des montants, raccourcis, barre du bas, swipe entre
// onglets : le VRAI js/core/shell.ts, avec un DOM minimal. Les clics sont simulés sur le HTML réellement produit
// (le bouton « off » est lu dans le HTML rendu), pas sur des objets inventés.
// Libellés, pastilles, alias et rendu des barres du haut : voir nav-labels / nav-badges / nav-alias / back-bar.

const NAV_SCREENS = ['dashboard', 'comptes', 'recherche', 'analysis'];
const classList = () => { const s = new Set(); return { add: c => s.add(c), remove: c => s.delete(c), contains: c => s.has(c), toggle: (c, f) => { (f === undefined ? !s.has(c) : f) ? s.add(c) : s.delete(c); } }; };

function make({ S: s = {}, withBackup = false } = {}) {
  const S = { screen: 'dashboard', navItems: ['dashboard', 'comptes', 'recherche', 'analysis'], assistantEnabled: false, privacy: false, lastPriceUpdate: 0, ...s };
  const els = {}, docH = {};
  const el = id => (els[id] ??= { id, innerHTML: '', classList: classList(), handlers: {}, children: [], addEventListener(t, f) { this.handlers[t] = f; } });
  el('drawer').querySelector = sel => (sel === '#js-fresh-dot' && els.drawer.innerHTML.includes('id="js-fresh-dot"') ? (els.drawer.dot ??= { style: {} }) : null);
  el('nav').children = { length: 0 };
  const noNav = [];
  const document = {
    getElementById: el, addEventListener: (t, f) => { docH[t] = f; }, visibilityState: 'visible',
    querySelectorAll: sel => (sel === '.screen.no-nav' ? noNav : []),
  };
  const calls = [];
  const rec = n => (...a) => calls.push([n, ...a]);
  const g = {
    S, document, NAV_SCREENS, assistantAlertCount: () => 2,
    go: rec('go'), renderScreen: rec('renderScreen'), fetchLivePrices: rec('fetchLivePrices'), saveSettings: rec('saveSettings'), runBackup: rec('runBackup'),
    ...(withBackup ? { drawerBackupRow: () => '<div class="dr-row" id="js-drawer-backup">Sauvegarde</div>' } : {}),
  };
  const sh = loadClassic('js/core/shell.ts', {
    globals: g,
    exports: ['renderDrawer', 'openDrawer', 'closeDrawer', 'saveNavItems', 'togglePrivacy', 'renderNav', 'runShortcut', 'NAV_DEFAULT', 'NAV_MIN', 'NAV_MAX', 'NAV_CATALOG',
      'isEdit: () => _drawerEdit', 'setEdit: v => { _drawerEdit = v; }'],
  });
  const t = { S, els, docH, calls, noNav, document, ...sh, names: () => calls.map(c => c[0]) };
  // Clic dans le tiroir sur un sélecteur donné (closest) ; `map` : sélecteur → élément cliqué
  t.drawerClick = map => els.drawer.handlers.click({ target: { closest: sel => map[sel] || null } });
  t.html = () => els.drawer.innerHTML;
  // Bouton ↑ ↓ ✕ + du HTML rendu → élément cliquable fidèle (classe « off » incluse)
  t.btn = (attr, key, dir) => {
    const re = new RegExp(`<div class="dr-btn( off)?" data-${attr}="${key}"${dir ? ` data-dir="${dir}"` : ''}>`);
    const m = re.exec(t.html()); if (!m) throw new Error(`bouton introuvable : ${attr}=${key}`);
    const c = classList(); if (m[1]) c.add('off');
    return { classList: c, dataset: { [attr === 'dmove' ? 'dmove' : 'dtoggle']: key, ...(dir ? { dir } : {}) } };
  };
  t.move = (key, dir) => t.drawerClick({ '[data-dmove]': t.btn('dmove', key, dir) });
  t.toggle = key => t.drawerClick({ '[data-dtoggle]': t.btn('dtoggle', key) });
  t.row = key => t.drawerClick({ '[data-dkey]': { dataset: { dkey: key } } });
  return t;
}
afterEach(() => { vi.useRealTimers(); });

// ═══════════════════════════════════════════════
describe('tiroir : contenu normal', () => {
  it('actions (masquer, actualiser, réglages) puis écrans (onglets, DCA, ordres, non synchro, immo) + personnalisation', () => {
    const t = make(); t.renderDrawer();
    const keys = [...t.html().matchAll(/data-dkey="(\w+)"/g)].map(m => m[1]);
    expect(keys).toEqual(['privacy', 'refresh', 'settings', 'dashboard', 'comptes', 'recherche', 'analysis', 'dca', 'orders', 'stale', 'immo', 'profile']);
    expect(t.html()).toContain('id="js-drawer-edit"');
    expect(t.html()).toContain('id="js-drawer-close"');
  });
  it('assistant : proposé dans les actions seulement s\'il est activé, avec sa pastille', () => {
    const off = make(); off.renderDrawer(); expect(off.html()).not.toContain('data-dkey="assistant"');
    const on = make({ S: { assistantEnabled: true } }); on.renderDrawer();
    expect(on.html()).toContain('data-dkey="assistant"');
    expect(on.html()).toContain('<span class="dr-pill">2</span>');
  });
  it('écran courant allumé ; les actions ne le sont jamais', () => {
    const t = make({ S: { screen: 'comptes' } }); t.renderDrawer();
    expect(t.html()).toMatch(/class="dr-row on" data-dkey="comptes"/);
    expect(t.html()).not.toMatch(/dr-row on" data-dkey="(privacy|refresh|settings)"/);
  });
  it('entrée « Masquer » devient « Afficher » quand les montants sont masqués', () => {
    const t = make(); t.renderDrawer(); expect(t.html()).toContain('>Masquer<');
    t.S.privacy = true; t.renderDrawer(); expect(t.html()).toContain('>Afficher<');
  });
  it('ligne de sauvegarde ajoutée seulement si le module de sauvegarde est chargé', () => {
    const a = make(); a.renderDrawer(); expect(a.html()).not.toContain('js-drawer-backup');
    const b = make({ withBackup: true }); b.renderDrawer(); expect(b.html()).toContain('js-drawer-backup');
  });
  it('tiroir absent du DOM : rien ne plante', () => {
    const t = make(); t.document.getElementById = () => null;
    expect(() => t.renderDrawer()).not.toThrow();
  });
  it('point de fraîcheur des cours : vert < 5 min, orange < 1 h, gris au-delà ou jamais actualisé', () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 4, 12, 12));
    const t = make();
    const color = age => { t.S.lastPriceUpdate = age == null ? 0 : Date.now() - age; t.els.drawer.dot = null; t.renderDrawer(); return t.els.drawer.dot.style.background; };
    expect(color(60 * 1000)).toBe('var(--gain)');
    expect(color(5 * 60 * 1000 - 1)).toBe('var(--gain)');
    expect(color(5 * 60 * 1000)).toBe('#F59E0B');
    expect(color(59 * 60 * 1000)).toBe('#F59E0B');
    expect(color(60 * 60 * 1000)).toBe('var(--text3)');
    expect(color(null)).toBe('var(--text3)');
  });
});

describe('ouverture / fermeture', () => {
  it('ouvrir : retour au menu normal (même si la personnalisation était affichée), tiroir et fond visibles', () => {
    const t = make(); t.setEdit(true);
    t.openDrawer();
    expect(t.isEdit()).toBe(false);
    expect(t.html()).toContain('Menu');
    expect(t.els.drawer.classList.contains('show')).toBe(true);
    expect(t.els['drawer-bg'].classList.contains('show')).toBe(true);
  });
  it('fermer : tiroir et fond masqués ; clic sur le fond = fermer', () => {
    const t = make(); t.openDrawer();
    t.els['drawer-bg'].handlers.click();
    expect(t.els.drawer.classList.contains('show')).toBe(false);
    expect(t.els['drawer-bg'].classList.contains('show')).toBe(false);
  });
  it('le bouton ☰ de n\'importe quel écran ouvre le tiroir ; un autre clic non', () => {
    const t = make();
    t.docH.click({ target: { closest: () => null } });
    expect(t.els.drawer.classList.contains('show')).toBe(false);
    t.docH.click({ target: { closest: sel => (sel === '#js-burger-btn' ? {} : null) } });
    expect(t.els.drawer.classList.contains('show')).toBe(true);
  });
  it('le bouton « ? » de n\'importe quel écran ouvre le guide (si le module est chargé), sans ouvrir le tiroir', () => {
    const t = make();
    const opened = [];
    globalThis.openGuide = () => opened.push(1);
    try {
      t.docH.click({ target: { closest: sel => (sel === '.help-btn' ? {} : null) } });
    } finally { delete globalThis.openGuide; }
    expect(opened).toEqual([1]);
    expect(t.els.drawer.classList.contains('show')).toBe(false);
    expect(() => t.docH.click({ target: { closest: sel => (sel === '.help-btn' ? {} : null) } })).not.toThrow();
  });
  it('ligne « Guide de l\'application » du menu (si le guide est chargé) : fermez le tiroir et ouvrez le guide', () => {
    let t = make();
    t.renderDrawer();
    expect(t.html()).not.toContain('js-drawer-guide');
    const opened = [];
    globalThis.openGuide = () => opened.push(1);
    try {
      t = make();
      t.renderDrawer();
      expect(t.html()).toContain('id="js-drawer-guide"');
      t.openDrawer();
      t.drawerClick({ '#js-drawer-guide': {} });
    } finally { delete globalThis.openGuide; }
    expect(opened).toEqual([1]);
    expect(t.els.drawer.classList.contains('show')).toBe(false);
  });
});

describe('clics dans le tiroir', () => {
  it('✕ ferme', () => {
    const t = make(); t.openDrawer(); t.drawerClick({ '#js-drawer-close': {} });
    expect(t.els.drawer.classList.contains('show')).toBe(false);
  });
  it('« Personnaliser » affiche l\'édition ; « Retour au menu » revient au menu', () => {
    const t = make(); t.openDrawer();
    t.drawerClick({ '#js-drawer-edit': {} });
    expect(t.isEdit()).toBe(true); expect(t.html()).toContain('Barre du bas');
    t.drawerClick({ '#js-drawer-back': {} });
    expect(t.isEdit()).toBe(false); expect(t.html()).toContain('dr-title">Menu');
  });
  it('« Sauvegarde » ferme le tiroir puis lancez la sauvegarde', () => {
    const t = make({ withBackup: true }); t.openDrawer();
    t.drawerClick({ '#js-drawer-backup': {} });
    expect(t.els.drawer.classList.contains('show')).toBe(false);
    expect(t.names()).toEqual(['runBackup']);
  });
  it('« Actualiser » : lancez les cours et fermez, sans changer d\'écran', () => {
    const t = make(); t.openDrawer(); t.row('refresh');
    expect(t.names()).toEqual(['fetchLivePrices']);
    expect(t.els.drawer.classList.contains('show')).toBe(false);
  });
  it('un écran : le tiroir se ferme puis l\'écran s\'ouvre (animation vers l\'avant / l\'arrière selon l\'ordre des onglets)', () => {
    const t = make({ S: { screen: 'recherche' } }); t.openDrawer();
    t.row('comptes');
    expect(t.calls).toEqual([['go', 'comptes', 'back']]);
    expect(t.els.drawer.classList.contains('show')).toBe(false);
    t.calls.length = 0; t.row('analysis'); expect(t.calls).toEqual([['go', 'analysis', 'forward']]);
    t.calls.length = 0; t.row('dca'); expect(t.calls).toEqual([['go', 'dca']]);
  });
  it('« Masquer » : bascule la confidentialité, redessine les écrans et la barre, fermez le tiroir', () => {
    const t = make(); t.openDrawer(); t.row('privacy');
    expect(t.S.privacy).toBe(true);
    expect(t.calls.filter(c => c[0] === 'renderScreen')).toHaveLength(6);
    expect(t.els.drawer.classList.contains('show')).toBe(false);
  });
  it('clic ailleurs dans le tiroir : rien ne se passe', () => {
    const t = make(); t.openDrawer(); t.drawerClick({});
    expect(t.calls).toEqual([]);
    expect(t.els.drawer.classList.contains('show')).toBe(true);
  });
});

describe('togglePrivacy', () => {
  it('bascule, puis redessine dashboard, comptes, compte, titre, analyse, recherche et la barre du bas', () => {
    const t = make();
    t.togglePrivacy();
    expect(t.S.privacy).toBe(true);
    expect(t.calls.filter(c => c[0] === 'renderScreen').map(c => c[1])).toEqual(['dashboard', 'comptes', 'account', 'stock', 'analysis', 'recherche']);
    t.togglePrivacy();
    expect(t.S.privacy).toBe(false);
  });
});

describe('personnalisation de la barre du bas', () => {
  const edit = (s) => { const t = make(s); t.openDrawer(); t.drawerClick({ '#js-drawer-edit': {} }); return t; };

  it('affichez les raccourcis choisis (n/5), puis ceux disponibles ; indiquez les bornes 3 et 5', () => {
    const t = edit();
    expect(t.html()).toContain('(4/5)');
    expect(t.html()).toContain('entre 3 et 5');
    const shown = t.html().split('Disponibles')[0], avail = t.html().split('Disponibles')[1];
    for (const k of ['Accueil', 'Comptes', 'Recherche', 'Synthèse']) expect(shown).toContain(`>${k}<`);
    for (const k of ['Investissement programmé', 'Ordres', 'Immo & crédits', 'Non synchro', 'Assistant', 'Réglages', 'Actualiser', 'Masquer']) expect(avail).toContain(`>${k}<`);
    expect(avail).not.toContain('>Accueil<');
  });
  it('1er : « ↑ » désactivé ; dernier : « ↓ » désactivé', () => {
    const t = edit();
    expect(t.btn('dmove', 'dashboard', '-1').classList.contains('off')).toBe(true);
    expect(t.btn('dmove', 'dashboard', '1').classList.contains('off')).toBe(false);
    expect(t.btn('dmove', 'analysis', '1').classList.contains('off')).toBe(true);
  });
  it('déplacer un raccourci vers le bas / le haut : ordre sauvegardé, barre et tiroir redessinés', () => {
    const t = edit();
    t.move('dashboard', '1');
    expect(t.S.navItems).toEqual(['comptes', 'dashboard', 'recherche', 'analysis']);
    expect(t.names()).toEqual(['saveSettings']);
    expect(t.html()).toContain('(4/5)');
    t.move('analysis', '-1');
    expect(t.S.navItems).toEqual(['comptes', 'dashboard', 'analysis', 'recherche']);
  });
  it('bouton désactivé (↑ du premier) : sans effet', () => {
    const t = edit(); t.move('dashboard', '-1');
    expect(t.S.navItems).toEqual(['dashboard', 'comptes', 'recherche', 'analysis']);
    expect(t.calls).toEqual([]);
  });
  it('bord franchi malgré tout (bouton non désactivé) : jamais de sortie de tableau', () => {
    const t = edit();
    t.drawerClick({ '[data-dmove]': { classList: classList(), dataset: { dmove: 'dashboard', dir: '-1' } } });
    t.drawerClick({ '[data-dmove]': { classList: classList(), dataset: { dmove: 'analysis', dir: '1' } } });
    t.drawerClick({ '[data-dmove]': { classList: classList(), dataset: { dmove: 'inconnu', dir: '1' } } });
    expect(t.S.navItems).toEqual(['dashboard', 'comptes', 'recherche', 'analysis']);
    expect(t.calls).toEqual([]);
  });
  it('ajouter un raccourci disponible (jusqu\'à 5), retirer un raccourci (jusqu\'à 3)', () => {
    const t = edit();
    t.toggle('dca');
    expect(t.S.navItems).toEqual(['dashboard', 'comptes', 'recherche', 'analysis', 'dca']);
    expect(t.html()).toContain('(5/5)');
    t.toggle('comptes');
    expect(t.S.navItems).toEqual(['dashboard', 'recherche', 'analysis', 'dca']);
  });
  it('barre pleine : les « + » sont désactivés et ne font rien', () => {
    const t = edit({ S: { navItems: ['dashboard', 'comptes', 'recherche', 'analysis', 'dca'] } });
    t.drawerClick({ '#js-drawer-edit': {} });
    expect(t.btn('dtoggle', 'orders').classList.contains('off')).toBe(true);
    t.toggle('orders');
    expect(t.S.navItems).toHaveLength(5);
    expect(t.calls).toEqual([]);
  });
  it('barre pleine, sans bouton désactivé : la limite de 5 tient quand même', () => {
    const t = edit({ S: { navItems: ['dashboard', 'comptes', 'recherche', 'analysis', 'dca'] } });
    t.drawerClick({ '[data-dtoggle]': { classList: classList(), dataset: { dtoggle: 'orders' } } });
    expect(t.S.navItems).toHaveLength(5);
    expect(t.calls).toEqual([]);
  });
  it('3 raccourcis : les « ✕ » sont désactivés ; la limite de 3 tient même sans bouton désactivé', () => {
    const t = edit({ S: { navItems: ['dashboard', 'comptes', 'recherche'] } });
    t.drawerClick({ '#js-drawer-edit': {} });
    expect(t.btn('dtoggle', 'comptes').classList.contains('off')).toBe(true);
    t.toggle('comptes');
    t.drawerClick({ '[data-dtoggle]': { classList: classList(), dataset: { dtoggle: 'comptes' } } });
    expect(t.S.navItems).toEqual(['dashboard', 'comptes', 'recherche']);
    expect(t.calls).toEqual([]);
  });
  it('« Rétablir » : raccourcis par défaut, copiez indépendante du modèle', () => {
    const t = edit({ S: { navItems: ['dca', 'orders', 'immo', 'stale', 'settings'] } });
    t.drawerClick({ '#js-drawer-edit': {} });
    t.drawerClick({ '#js-drawer-reset': {} });
    expect(t.S.navItems).toEqual(t.NAV_DEFAULT);
    expect(t.S.navItems).not.toBe(t.NAV_DEFAULT);
    t.S.navItems.push('x');
    expect(t.NAV_DEFAULT).toHaveLength(4);
    expect(t.names()).toEqual(['saveSettings']);
  });
  it('saveNavItems : mémorise, enregistrez les réglages, redessine la barre ET le tiroir', () => {
    const t = make(); t.openDrawer(); t.els.drawer.innerHTML = 'périmé';
    t.saveNavItems(['dca', 'orders', 'immo']);
    expect(t.S.navItems).toEqual(['dca', 'orders', 'immo']);
    expect(t.names()).toEqual(['saveSettings']);
    expect(t.els.nav.innerHTML).toContain('data-nav="dca"');
    expect(t.els.drawer.innerHTML).not.toBe('périmé');
  });
});

describe('barre du bas', () => {
  it('un clic sur un bouton lance son raccourci ; ailleurs rien', () => {
    const t = make();
    t.els.nav.handlers.click({ target: { closest: () => null } });
    expect(t.calls).toEqual([]);
    t.els.nav.handlers.click({ target: { closest: () => ({ dataset: { nav: 'comptes' } }) } });
    expect(t.calls).toEqual([['go', 'comptes', 'forward']]);
  });
  it('« Actualiser » de la barre lance les cours sans changer d\'écran', () => {
    const t = make({ S: { navItems: ['dashboard', 'comptes', 'refresh'] } });
    t.els.nav.handlers.click({ target: { closest: () => ({ dataset: { nav: 'refresh' } }) } });
    expect(t.calls).toEqual([['fetchLivePrices']]);
  });
  it('onglet de l\'écran courant allumé ; écran de détail → onglet de son module ; pastille de l\'assistant', () => {
    const t = make({ S: { screen: 'stock', navItems: ['dashboard', 'comptes', 'assistant'], assistantEnabled: true } });
    t.renderNav();
    expect(t.els.nav.innerHTML).toMatch(/nav-btn on" data-nav="comptes"/);
    expect(t.els.nav.innerHTML).not.toMatch(/nav-btn on" data-nav="dashboard"/);
    expect(t.els.nav.classList.contains('hidden')).toBe(false);
    expect(t.els.nav.innerHTML).toContain('<span class="nav-badge">2</span>');
  });
  it('visibilitychange : barre reconstruite si vide, ou si sa visibilité ne correspond pas à l\'écran', () => {
    const t = make({ S: { screen: 'comptes' } });
    t.els.nav.children = { length: 0 };           // vide
    t.docH.visibilitychange();
    expect(t.els.nav.innerHTML).toContain('data-nav="comptes"');
    t.els.nav.innerHTML = 'x'; t.els.nav.children = { length: 4 };
    t.els.nav.classList.add('hidden');            // masquée alors que l'écran la réclame
    t.docH.visibilitychange();
    expect(t.els.nav.innerHTML).not.toBe('x');
    t.els.nav.innerHTML = 'x'; t.els.nav.classList.remove('hidden');   // cohérente : on n'y touche pas
    t.docH.visibilitychange();
    expect(t.els.nav.innerHTML).toBe('x');
  });
  it('visibilitychange : appli en arrière-plan → rien', () => {
    const t = make(); t.document.visibilityState = 'hidden'; t.els.nav.children = { length: 0 };
    t.docH.visibilitychange();
    expect(t.els.nav.innerHTML).toBe('');
  });
  it('les écrans sans barre qui en affichent une reçoivent la place réservée en bas', () => {
    const t = make({ S: { screen: 'dca' } });
    const mk = id => ({ id, classList: classList() });
    t.noNav.push(mk('s-dca'), mk('s-secret'));
    t.renderNav();
    expect(t.noNav[0].classList.contains('has-nav')).toBe(true);
    expect(t.noNav[1].classList.contains('has-nav')).toBe(false);
  });
});

describe('swipe entre onglets', () => {
  const touch = (x, y) => ({ touches: [{ clientX: x, clientY: y }], changedTouches: [{ clientX: x, clientY: y }] });
  const swipe = (t, dx, { dy = 0, target = { closest: () => null }, moves } = {}) => {
    const h = t.els.app.handlers;
    h.touchstart({ ...touch(200, 300), target });
    for (const m of moves || [[200 + dx / 2, 300 + dy / 2], [200 + dx, 300 + dy]]) h.touchmove(touch(...m));
    h.touchend(touch(200 + dx, 300 + dy));
  };

  it('glisser vers la gauche : onglet suivant (animation avant) ; vers la droite : précédent (animation arrière)', () => {
    const t = make({ S: { screen: 'comptes' } });
    swipe(t, -120);
    expect(t.calls).toEqual([['go', 'recherche', 'forward']]);
    const u = make({ S: { screen: 'comptes' } });
    swipe(u, 120);
    expect(u.calls).toEqual([['go', 'dashboard', 'back']]);
  });
  it('aux extrémités : rien (pas de bouclage)', () => {
    const a = make({ S: { screen: 'dashboard' } }); swipe(a, 120); expect(a.calls).toEqual([]);
    const b = make({ S: { screen: 'analysis' } }); swipe(b, -120); expect(b.calls).toEqual([]);
  });
  it('geste trop court (< 52 px) : rien ; exactement 52 px : onglet changé', () => {
    const t = make({ S: { screen: 'comptes' } });
    swipe(t, -51); expect(t.calls).toEqual([]);
    swipe(t, -52); expect(t.calls).toEqual([['go', 'recherche', 'forward']]);
  });
  it('geste vertical (scroll) ou ambigu : rien', () => {
    const t = make({ S: { screen: 'comptes' } });
    swipe(t, -120, { dy: 200, moves: [[190, 330], [80, 500]] });   // le premier mouvement est vertical → scroll
    expect(t.calls).toEqual([]);
    swipe(t, -120, { moves: [[196, 302]] });                       // jamais assez de mouvement → ambigu
    expect(t.calls).toEqual([]);
  });
  it('la direction est décidée au premier mouvement significatif', () => {
    const t = make({ S: { screen: 'comptes' } });
    swipe(t, -120, { moves: [[185, 302], [100, 380]] });   // horizontal d\'abord (dx 15 > dy 2) puis dérive verticale : reste un swipe
    expect(t.calls).toEqual([['go', 'recherche', 'forward']]);
  });
  it('hors onglets principaux (détail, module) : rien', () => {
    for (const screen of ['account', 'dca', 'settings']) {
      const t = make({ S: { screen } }); swipe(t, -120); expect(t.calls).toEqual([]);
    }
  });
  it('démarré sur les filtres (.tabs, scroll horizontal) : rien', () => {
    const t = make({ S: { screen: 'comptes' } });
    swipe(t, -120, { target: { closest: sel => (sel === '.tabs' ? {} : null) } });
    expect(t.calls).toEqual([]);
  });
  it('deux swipes à moins de 350 ms : le second est ignoré (animation en cours)', () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 4, 12, 12));
    const t = make({ S: { screen: 'comptes' } });
    swipe(t, -120);
    vi.advanceTimersByTime(349); swipe(t, -120);
    expect(t.calls).toHaveLength(1);
    vi.advanceTimersByTime(1); swipe(t, -120);
    expect(t.calls).toHaveLength(2);
  });
  it('un touchend sans nouveau touchstart ne rejoue pas l\'ancien geste', () => {
    const t = make({ S: { screen: 'comptes' } });
    swipe(t, -120);
    t.els.app.handlers.touchstart({ ...touch(200, 300), target: { closest: () => null } });
    t.els.app.handlers.touchend(touch(100, 300));   // pas de touchmove : état « ambigu » remis à zéro
    expect(t.calls).toHaveLength(1);
  });
});
