import { describe, it, expect, afterEach, vi } from 'vitest';
import { loadClassic } from '../helpers/load-classic.js';

// Navigation (js/core/navigation.ts) : go() / back() et la pile S.stack, renderScreen(), refreshMain().
// Le DOM est simulé : on vérifie la pile, ce qui est redessiné (et ce qui ne l'est pas : conserver le défilement au retour),
// le sens de la transition et la barre du bas.

const SCREEN_IDS = ['dashboard', 'comptes', 'recherche', 'account', 'stock', 'analysis', 'settings', 'watchstock', 'assistant', 'dca', 'orders', 'stale', 'immo', 'immodetail', 'creditdetail', 'profile', 'basics'];
const RENDERERS = {
  dashboard: 'renderDash', comptes: 'renderComptes', recherche: 'renderRecherche', account: 'renderAccount', stock: 'renderStock', analysis: 'renderAnalysis',
  settings: 'renderSettings', watchstock: 'renderWatchStock', assistant: 'renderAssistant', dca: 'renderDca', orders: 'renderOrders', stale: 'renderStale',
  immo: 'renderImmo', immodetail: 'renderImmoDetail', creditdetail: 'renderCreditDetail', profile: 'renderProfile', basics: 'renderBasics',
};

function classList(initial = []) {
  const s = new Set(initial);
  return { add: c => s.add(c), remove: c => s.delete(c), contains: c => s.has(c), toggle: (c, f) => { (f === undefined ? !s.has(c) : f) ? s.add(c) : s.delete(c); } };
}
const screenEl = () => ({ style: { transform: '', transition: '', zIndex: '' }, innerHTML: '', scrollTop: 99, offsetHeight: 0 });

function make({ screen = 'dashboard', stack = ['dashboard'], hideNavOn = [], syn } = {}) {
  const S = { screen, stack: [...stack] };
  const els = {};
  SCREEN_IDS.forEach(id => { els['s-' + id] = screenEl(); });
  els.nav = { classList: classList() };
  const navBtns = ['dashboard', 'comptes', 'recherche', 'analysis'].map(n => ({ dataset: { nav: n }, classList: classList() }));
  const document = { getElementById: id => els[id], querySelectorAll: sel => (sel === '.nav-btn' ? navBtns : []) };
  const calls = [];
  const renderers = Object.fromEntries(Object.entries(RENDERERS).map(([id, fn]) => [fn, vi.fn(() => `<${id}/>`)]));
  const spies = {
    bindEvents: vi.fn((id, el) => calls.push(['bind', id])),
    renderNav: vi.fn(() => calls.push(['renderNav'])), saveData: vi.fn(() => calls.push(['saveData'])),
    navVisibleFor: vi.fn(id => !hideNavOn.includes(id)),
    navActiveFor: vi.fn(id => (id === 'account' ? 'comptes' : id)),
  };
  for (const [fn, spy] of Object.entries(renderers)) spy.mockImplementation(() => { calls.push(['render', fn]); return `<${fn}/>`; });
  const m = loadClassic('js/core/navigation.ts', { globals: { S, document, ...(syn ? { _syn: syn } : {}), ...renderers, ...spies }, exports: ['go', 'back', 'renderScreen', 'refreshMain', 'NAV_SCREENS', 'EASE'] });
  return { S, els, navBtns, calls, renderers, ...spies, ...m };
}

afterEach(() => { vi.useRealTimers(); });

describe('renderScreen', () => {
  it.each(Object.entries(RENDERERS))('« %s » : injecte le HTML de %s dans #s-<id> puis branche ses événements', (id, fn) => {
    const t = make();
    t.renderScreen(id);
    expect(t.renderers[fn]).toHaveBeenCalledTimes(1);
    expect(t.els['s-' + id].innerHTML).toBe(`<${fn}/>`);
    expect(t.bindEvents).toHaveBeenCalledWith(id, t.els['s-' + id]);
  });
  it('le HTML est posé AVANT le branchement des événements (sinon les écouteurs s\'attachent à d\'anciens éléments)', () => {
    const t = make();
    t.renderScreen('settings');
    expect(t.calls).toEqual([['render', 'renderSettings'], ['bind', 'settings']]);
  });
  it('écran inconnu : rien n\'est dessiné', () => {
    const t = make();
    t.els['s-fantome'] = screenEl();
    t.renderScreen('fantome');
    expect(t.bindEvents).not.toHaveBeenCalled();
    expect(t.els['s-fantome'].innerHTML).toBe('');
  });
});

describe('refreshMain', () => {
  it('Synthèse en cours de saisie des objectifs : non redessinée (la saisie serait perdue) ; sinon oui', () => {
    const t = make({ syn: { edit: true } });
    t.refreshMain();
    expect(t.renderers.renderAnalysis).not.toHaveBeenCalled();
    expect(t.renderers.renderDash).toHaveBeenCalledTimes(1);
    const u = make({ syn: { edit: false } });
    u.refreshMain();
    expect(u.renderers.renderAnalysis).toHaveBeenCalledTimes(1);
  });
  it('redessine accueil, comptes et analyse, met à jour les pastilles de la barre, enregistrez en dernier', () => {
    const t = make();
    t.refreshMain();
    expect(t.calls.filter(c => c[0] === 'render').map(c => c[1])).toEqual(['renderDash', 'renderComptes', 'renderAnalysis']);
    expect(t.calls.at(-2)).toEqual(['renderNav']);
    expect(t.calls.at(-1)).toEqual(['saveData']);
  });
  it.each([['account', 'renderAccount'], ['stock', 'renderStock'], ['immodetail', 'renderImmoDetail'], ['dca', 'renderDca']])(
    'écran de détail « %s » affiché : redessiné à jour sans en sortir, défilement conservé (08/12)', (screen, fn) => {
      const t = make({ screen });
      t.els['s-' + screen].scrollTop = 321;
      t.refreshMain();
      expect(t.renderers[fn]).toHaveBeenCalledTimes(1);
      expect(t.els['s-' + screen].scrollTop).toBe(321);
      expect(make({ screen: 'dashboard' }).renderers[fn]).not.toHaveBeenCalled();
    });
  it.each([['recherche', 'renderRecherche'], ['orders', 'renderOrders'], ['stale', 'renderStale']])('redessine aussi « %s » seulement s\'il est affiché', (screen, fn) => {
    const t = make({ screen });
    t.refreshMain();
    expect(t.renderers[fn]).toHaveBeenCalledTimes(1);
    const other = make({ screen: 'dashboard' });
    other.refreshMain();
    expect(other.renderers[fn]).not.toHaveBeenCalled();
  });
});

describe('go : navigation par onglet (sens explicite)', () => {
  it('même écran : rien ne bouge', () => {
    const t = make();
    t.go('dashboard', 'forward');
    expect(t.renderers.renderDash).not.toHaveBeenCalled();
    expect(t.S.stack).toEqual(['dashboard']);
  });
  it('onglet : pile remise à plat, écran de destination redessiné et défilé en haut', () => {
    const t = make({ screen: 'account', stack: ['dashboard', 'comptes', 'account'] });
    t.go('analysis', 'forward');
    expect(t.S.screen).toBe('analysis');
    expect(t.S.stack).toEqual(['analysis']);
    expect(t.renderers.renderAnalysis).toHaveBeenCalledTimes(1);
    expect(t.els['s-analysis'].scrollTop).toBe(0);
  });
  it('transition avant : la destination arrive de la droite, l\'ancien écran part à gauche', () => {
    const t = make();
    t.go('comptes', 'forward');
    expect(t.els['s-comptes'].style.transform).toBe('translateX(0)');
    expect(t.els['s-dashboard'].style.transform).toBe('translateX(-22%)');
    expect(t.els['s-comptes'].style.zIndex).toBe('2');
    expect(t.els['s-dashboard'].style.zIndex).toBe('1');
  });
  it('sens « back » explicite : l\'ancien écran sort à droite, destination quand même redessinée, pile à plat', () => {
    const t = make({ screen: 'account', stack: ['dashboard', 'account'] });
    t.go('comptes', 'back');
    expect(t.els['s-account'].style.transform).toBe('translateX(100%)');
    expect(t.renderers.renderComptes).toHaveBeenCalledTimes(1);
    expect(t.S.stack).toEqual(['comptes']);
  });
  it('nettoie z-index et transitions après 350 ms', () => {
    vi.useFakeTimers();
    const t = make();
    t.go('comptes', 'forward');
    expect(t.els['s-dashboard'].style.transition).toContain('transform');
    vi.advanceTimersByTime(350);
    expect(t.els['s-dashboard'].style.zIndex).toBe('');
    expect(t.els['s-dashboard'].style.transition).toBe('');
    expect(t.els['s-dashboard'].style.transform).toBe('');
    expect(t.els['s-comptes'].style.zIndex).toBe('');
  });
});

describe('go : navigation hiérarchique (sans sens)', () => {
  it('avancer : empile l\'écran et le redessine', () => {
    const t = make({ screen: 'comptes', stack: ['comptes'] });
    t.go('account');
    expect(t.S.stack).toEqual(['comptes', 'account']);
    expect(t.S.screen).toBe('account');
    expect(t.renderers.renderAccount).toHaveBeenCalledTimes(1);
    expect(t.els['s-account'].style.transform).toBe('translateX(0)');
    expect(t.els['s-comptes'].style.transform).toBe('translateX(-22%)');
  });
  it('revenir sur l\'écran précédent de la pile : redessiné à jour (une modification faite plus loin se voit), défilement conservé', () => {
    const t = make({ screen: 'account', stack: ['comptes', 'account'] });
    t.go('comptes');
    expect(t.S.stack).toEqual(['comptes']);
    expect(t.S.screen).toBe('comptes');
    expect(t.renderers.renderComptes).toHaveBeenCalledTimes(1);
    expect(t.els['s-comptes'].scrollTop).toBe(99);
    expect(t.els['s-account'].style.transform).toBe('translateX(100%)');   // sort vers la droite
  });
  it('aller vers un écran qui n\'est PAS le précédent est un déplacement en avant', () => {
    const t = make({ screen: 'stock', stack: ['comptes', 'account', 'stock'] });
    t.go('settings');
    expect(t.S.stack).toEqual(['comptes', 'account', 'stock', 'settings']);
    expect(t.renderers.renderSettings).toHaveBeenCalledTimes(1);
  });
});

describe('go : barre du bas', () => {
  it('masquée sur les écrans secondaires, visible sur les onglets', () => {
    const t = make({ hideNavOn: ['settings'] });
    t.go('settings');
    expect(t.els.nav.classList.contains('hidden')).toBe(true);
    t.go('comptes', 'forward');
    expect(t.els.nav.classList.contains('hidden')).toBe(false);
  });
  it('un seul bouton actif : celui de l\'onglet parent (« account » → comptes)', () => {
    const t = make({ screen: 'comptes', stack: ['comptes'] });
    t.go('account');
    expect(t.navBtns.filter(b => b.classList.contains('on')).map(b => b.dataset.nav)).toEqual(['comptes']);
    t.go('analysis', 'forward');
    expect(t.navBtns.filter(b => b.classList.contains('on')).map(b => b.dataset.nav)).toEqual(['analysis']);
  });
});

describe('back', () => {
  it('pile > 1 : revient à l\'écran précédent', () => {
    const t = make({ screen: 'stock', stack: ['comptes', 'account', 'stock'] });
    t.back();
    expect(t.S.screen).toBe('account');
    expect(t.S.stack).toEqual(['comptes', 'account']);
  });
  it('depuis un compte ouvert depuis ailleurs que « comptes » (accueil, recherche) : retour direct à la liste des comptes', () => {
    const t = make({ screen: 'account', stack: ['dashboard', 'account'] });
    t.back();
    expect(t.S.screen).toBe('comptes');
    expect(t.S.stack).toEqual(['comptes']);
  });
  it('depuis un compte ouvert depuis « comptes » : retour normal', () => {
    const t = make({ screen: 'account', stack: ['comptes', 'account'] });
    t.back();
    expect(t.S.stack).toEqual(['comptes']);
    expect(t.renderers.renderComptes).toHaveBeenCalledTimes(1);   // retour hiérarchique : re-rendu à jour (08/12)
  });
  it.each([
    ['account', 'comptes'], ['stock', 'account'], ['watchstock', 'dashboard'], ['settings', 'dashboard'], ['assistant', 'dashboard'],
    ['dca', 'dashboard'], ['orders', 'dashboard'], ['stale', 'dashboard'], ['immo', 'dashboard'], ['immodetail', 'immo'], ['creditdetail', 'immo'],
  ])('pile corrompue (1 seule entrée) sur « %s » : repli vers « %s »', (screen, target) => {
    const t = make({ screen, stack: [screen] });
    t.back();
    expect(t.S.screen).toBe(target);
  });
  it('pile à une entrée sur un écran racine (ou inconnu) : ne fait rien', () => {
    const t = make({ screen: 'dashboard', stack: ['dashboard'] });
    t.back();
    expect(t.S.screen).toBe('dashboard');
    expect(t.renderers.renderDash).not.toHaveBeenCalled();
  });
  it('parcourez complet : accueil → comptes → compte → titre → retours successifs', () => {
    const t = make();
    t.go('comptes', 'forward');
    t.go('account');
    t.go('stock');
    expect(t.S.stack).toEqual(['comptes', 'account', 'stock']);
    t.back(); expect(t.S.screen).toBe('account');
    t.back(); expect(t.S.screen).toBe('comptes');
    expect(t.S.stack).toEqual(['comptes']);
  });
  it('constantes : écrans à barre du bas', () => {
    expect(make().NAV_SCREENS).toEqual(['dashboard', 'comptes', 'recherche', 'analysis']);
  });
});
