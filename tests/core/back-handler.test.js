import { describe, it, expect, afterEach, vi } from 'vitest';
import { loadClassic } from '../helpers/load-classic.js';

// Bouton retour Android (popstate) et touche Échap (js/core/back-handler.ts).
// Ordre de priorité : verrou → sélecteur de type → tiroir ☰ → fenêtres (avec garde « saisie en cours ») → navigation → sortie en deux appuis.

const T0 = new Date(2026, 0, 1, 12).getTime();
const classList = (initial = []) => { const s = new Set(initial); return { contains: c => s.has(c), add: c => s.add(c), remove: c => s.delete(c) }; };

function make({ screen = 'dashboard', stack = ['dashboard'], locked = false, lockState = null, drawerOpen = false, drawerEdit = false, modalOpen = false, typePicker = false, dirty = false, noDirtyGuard = false, noTypePicker = false } = {}) {
  const S = { screen, stack: [...stack] };
  const h = {};          // écouteurs : window.popstate, document.keydown
  const drawer = { classList: classList(drawerOpen ? ['show'] : []) };
  const state = { locked, drawerOpen, modalOpen, typePicker, dirty };
  const history = { replaceState: vi.fn(), pushState: vi.fn() };
  const fns = {
    back: vi.fn(() => {}), toast: vi.fn(), closeTypePicker: vi.fn(() => { state.typePicker = false; }), closeDrawer: vi.fn(), renderDrawer: vi.fn(),
    closeAllModals: vi.fn(), isLocked: () => state.locked, anyModalOpen: () => state.modalOpen,
  };
  const globals = {
    S, history, NAV_SCREENS: ['dashboard', 'comptes', 'recherche', 'analysis'], ...fns, _lockState: lockState, _drawerEdit: drawerEdit,
    window: { addEventListener: (t, f) => { h[t] = f; } },
    document: { getElementById: id => (id === 'drawer' ? drawer : null), addEventListener: (t, f) => { h[t] = f; } },
    ...(noTypePicker ? {} : { typePickerOpen: () => state.typePicker }),
    ...(noDirtyGuard ? {} : { dirtyGuard: vi.fn(proceed => state.dirty) }),
  };
  loadClassic('js/core/back-handler.ts', { globals, exports: [] });
  // Le tiroir ouvert se ferme réellement quand closeDrawer est appelée
  fns.closeDrawer.mockImplementation(() => drawer.classList.remove('show'));
  const keydown = (key) => h.keydown({ key });
  return { S, h, history, state, drawer, fns, dirtyGuard: globals.dirtyGuard, popstate: () => h.popstate(), keydown };
}

afterEach(() => { vi.useRealTimers(); });
const clock = () => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(T0); };
const later = ms => vi.setSystemTime(Date.now() + ms);

describe('amorçage de l\'historique', () => {
  it('3 entrées (profondeur 0, 1, 2) : un double retour rapide n\'atteint jamais la sortie de la PWA', () => {
    const t = make();
    expect(t.history.replaceState).toHaveBeenCalledWith({ appNav: true, depth: 0 }, '');
    expect(t.history.pushState.mock.calls.map(c => c[0].depth)).toEqual([1, 2]);
  });
  it('chaque retour ré-empile une entrée (il reste toujours un « suivant » à consommer)', () => {
    clock();
    const t = make();
    t.history.pushState.mockClear();
    t.popstate();
    expect(t.history.pushState).toHaveBeenCalledWith({ appNav: true, depth: 2 }, '');
  });
  it('même verrouillé, l\'entrée est ré-empilée', () => {
    const t = make({ locked: true });
    t.history.pushState.mockClear();
    t.popstate();
    expect(t.history.pushState).toHaveBeenCalledTimes(1);
  });
});

describe('priorités du bouton retour', () => {
  it('appli verrouillée : ne fait RIEN d\'autre (pas de navigation, pas de fermeture, pas de message)', () => {
    clock();
    const t = make({ locked: true, modalOpen: true, drawerOpen: true, stack: ['dashboard', 'settings'], screen: 'settings' });
    t.popstate();
    expect(t.fns.back).not.toHaveBeenCalled();
    expect(t.fns.closeAllModals).not.toHaveBeenCalled();
    expect(t.fns.closeDrawer).not.toHaveBeenCalled();
    expect(t.fns.toast).not.toHaveBeenCalled();
  });
  it('sélecteur de type ouvert (empilé AU-DESSUS d\'une fenêtre) : il se ferme seul, la fenêtre dessous reste', () => {
    clock();
    const t = make({ typePicker: true, modalOpen: true });
    t.popstate();
    expect(t.fns.closeTypePicker).toHaveBeenCalledTimes(1);
    expect(t.fns.closeAllModals).not.toHaveBeenCalled();
  });
  it('tiroir ☰ ouvert : le retour le ferme', () => {
    clock();
    const t = make({ drawerOpen: true, modalOpen: true });
    t.popstate();
    expect(t.fns.closeDrawer).toHaveBeenCalledTimes(1);
    expect(t.fns.closeAllModals).not.toHaveBeenCalled();
    expect(t.fns.back).not.toHaveBeenCalled();
  });
  it('tiroir en édition des raccourcis : le retour revient au menu (sans fermer), puis le suivant le ferme', () => {
    clock();
    const t = make({ drawerOpen: true, drawerEdit: true });
    t.popstate();
    expect(t.fns.renderDrawer).toHaveBeenCalledTimes(1);
    expect(t.fns.closeDrawer).not.toHaveBeenCalled();
    later(300);
    t.popstate();
    expect(t.fns.closeDrawer).toHaveBeenCalledTimes(1);
    expect(t.fns.renderDrawer).toHaveBeenCalledTimes(1);
  });
  it('fenêtre ouverte : toutes les fenêtres sont fermées, la navigation n\'est pas touchée', () => {
    clock();
    const t = make({ modalOpen: true, stack: ['dashboard', 'settings'], screen: 'settings' });
    t.popstate();
    expect(t.fns.closeAllModals).toHaveBeenCalledTimes(1);
    expect(t.fns.back).not.toHaveBeenCalled();
  });
  it('fenêtre avec saisie en cours : la garde demande confirmation, rien n\'est fermé', () => {
    clock();
    const t = make({ modalOpen: true, dirty: true });
    t.popstate();
    expect(t.dirtyGuard).toHaveBeenCalledWith(t.fns.closeAllModals);
    expect(t.fns.closeAllModals).not.toHaveBeenCalled();
    expect(t.fns.back).not.toHaveBeenCalled();
  });
  it('garde de saisie absente (fichier non chargé) : la fenêtre se ferme normalement', () => {
    clock();
    const t = make({ modalOpen: true, noDirtyGuard: true });
    t.popstate();
    expect(t.fns.closeAllModals).toHaveBeenCalledTimes(1);
  });
  it('sélecteur de type non chargé : pas d\'erreur', () => {
    clock();
    const t = make({ noTypePicker: true, stack: ['dashboard', 'settings'], screen: 'settings' });
    expect(() => t.popstate()).not.toThrow();
    expect(t.fns.back).toHaveBeenCalled();
  });
});

describe('anti double-appui (250 ms)', () => {
  it('deux retours en moins de 250 ms : le second est absorbé', () => {
    clock();
    const t = make({ stack: ['comptes', 'account'], screen: 'account' });
    t.popstate();
    later(100);
    t.popstate();
    expect(t.fns.back).toHaveBeenCalledTimes(1);
  });
  it('au-delà de 250 ms : pris en compte', () => {
    clock();
    const t = make({ stack: ['comptes', 'account'], screen: 'account' });
    t.popstate();
    later(300);
    t.popstate();
    expect(t.fns.back).toHaveBeenCalledTimes(2);
  });
  it('une rafale d\'appuis rapprochés reste absorbée tant qu\'elle dure', () => {
    clock();
    const t = make({ stack: ['comptes', 'account'], screen: 'account' });
    t.popstate();
    for (let i = 0; i < 5; i++) { later(200); t.popstate(); }
    expect(t.fns.back).toHaveBeenCalledTimes(1);
  });
});

describe('navigation par le retour', () => {
  it('pile > 1 : revient à l\'écran précédent', () => {
    clock();
    const t = make({ stack: ['dashboard', 'settings'], screen: 'settings' });
    t.popstate();
    expect(t.fns.back).toHaveBeenCalledTimes(1);
    expect(t.fns.toast).not.toHaveBeenCalled();
  });
  it('pile corrompue (1 entrée) sur un écran non racine : back() applique ses replis', () => {
    clock();
    const t = make({ stack: ['stock'], screen: 'stock' });
    t.popstate();
    expect(t.fns.back).toHaveBeenCalledTimes(1);
  });
  it.each(['dashboard', 'comptes', 'recherche', 'analysis'])('écran racine « %s » : 1er appui = « Appuyez à nouveau pour quitter », sans naviguer', screen => {
    clock();
    const t = make({ screen, stack: [screen] });
    t.popstate();
    expect(t.fns.toast).toHaveBeenCalledWith('Appuyez à nouveau pour quitter');
    expect(t.fns.back).not.toHaveBeenCalled();
  });
  it('2e appui dans les 2,2 s : on invite à utiliser le sélecteur d\'apps (l\'appli ne se ferme pas toute seule)', () => {
    clock();
    const t = make();
    t.popstate();
    later(1000);
    t.popstate();
    expect(t.fns.toast.mock.calls.map(c => c[0])).toEqual(['Appuyez à nouveau pour quitter', 'Utilisez le sélecteur d\'apps pour fermer']);
  });
  it('2e appui après 2,2 s : on repart du premier message', () => {
    clock();
    const t = make();
    t.popstate();
    later(2300);
    t.popstate();
    expect(t.fns.toast.mock.calls.map(c => c[0])).toEqual(['Appuyez à nouveau pour quitter', 'Appuyez à nouveau pour quitter']);
  });
  it('après le message de sortie, le compteur est remis à zéro', () => {
    clock();
    const t = make();
    t.popstate(); later(1000); t.popstate(); later(300); t.popstate();
    expect(t.fns.toast.mock.calls.map(c => c[0]).at(-1)).toBe('Appuyez à nouveau pour quitter');
  });
  it('un vrai retour en arrière remet aussi le compteur de sortie à zéro', () => {
    clock();
    const t = make();
    t.popstate();                        // 1er appui sur l'écran racine
    later(500);
    t.S.stack = ['dashboard', 'settings']; t.S.screen = 'settings';
    t.popstate();                        // retour normal
    later(500);
    t.S.stack = ['dashboard']; t.S.screen = 'dashboard';
    t.popstate();                        // de nouveau sur la racine : premier message, pas le second
    expect(t.fns.toast.mock.calls.map(c => c[0])).toEqual(['Appuyez à nouveau pour quitter', 'Appuyez à nouveau pour quitter']);
  });
});

describe('touchez Échap (ordinateur)', () => {
  it('overlay de verrouillage actif : ignorée (il gère ses propres touches)', () => {
    const t = make({ lockState: { mode: 'unlock' }, modalOpen: true, stack: ['dashboard', 'settings'] });
    t.keydown('Escape');
    expect(t.fns.closeAllModals).not.toHaveBeenCalled();
    expect(t.fns.back).not.toHaveBeenCalled();
  });
  it('autre touche : ignorée', () => {
    const t = make({ modalOpen: true });
    t.keydown('Enter');
    expect(t.fns.closeAllModals).not.toHaveBeenCalled();
  });
  it('sélecteur de type ouvert : il se ferme seul', () => {
    const t = make({ typePicker: true, modalOpen: true });
    t.keydown('Escape');
    expect(t.fns.closeTypePicker).toHaveBeenCalledTimes(1);
    expect(t.fns.closeAllModals).not.toHaveBeenCalled();
  });
  it('fenêtre ouverte : fermée ; saisie en cours : confirmation d\'abord', () => {
    const a = make({ modalOpen: true });
    a.keydown('Escape');
    expect(a.fns.closeAllModals).toHaveBeenCalledTimes(1);
    const b = make({ modalOpen: true, dirty: true });
    b.keydown('Escape');
    expect(b.fns.closeAllModals).not.toHaveBeenCalled();
  });
  it('aucune fenêtre, pile > 1 : retour ; écran racine : rien (jamais de message de sortie au clavier)', () => {
    const a = make({ stack: ['dashboard', 'settings'], screen: 'settings' });
    a.keydown('Escape');
    expect(a.fns.back).toHaveBeenCalledTimes(1);
    const b = make();
    b.keydown('Escape');
    expect(b.fns.back).not.toHaveBeenCalled();
    expect(b.fns.toast).not.toHaveBeenCalled();
  });
  it('contrairement au bouton retour, Échap n\'utilise pas les replis de pile corrompue', () => {
    const t = make({ stack: ['stock'], screen: 'stock' });
    t.keydown('Escape');
    expect(t.fns.back).not.toHaveBeenCalled();
  });
});
