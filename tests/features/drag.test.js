import { describe, it, expect, vi } from 'vitest';
import { loadClassic } from '../helpers/load-classic.js';
import { parseHTML, El } from '../helpers/mini-dom.js';

// Réorganisation des comptes par appui long + glissement (js/features/drag.js).
// Le geste est rejoué avec le mini-DOM : pointerdown → minuteur d'appui long → déplacements → relâché.
// Cartes de 88 px aux positions 0, 100, 200 (écart 12 px).

const IDS = ['a', 'b', 'c'];

function make({ ids = IDS, accounts, rowGap = '12px', vibrate = vi.fn() } = {}) {
  const S = { accounts: accounts ?? IDS.map(id => ({ id })) };
  const calls = [], timers = [];
  const docHandlers = {};
  const root = new El('html');
  const document = { documentElement: root, addEventListener: (type, fn) => { (docHandlers[type] ??= []).push(fn); }, getElementById: () => null, querySelectorAll: () => [] };
  const g = {
    S, document, navigator: { vibrate }, getComputedStyle: () => ({ rowGap }),
    saveAccounts: vi.fn(() => calls.push(['saveAccounts'])), renderScreen: vi.fn(id => calls.push(['renderScreen', id])),
    setTimeout: vi.fn((fn, ms) => { timers.push({ fn, ms, off: false }); return timers.length; }), clearTimeout: vi.fn(h => { if (timers[h - 1]) timers[h - 1].off = true; }),   // identifiants réels : toujours > 0
  };
  const m = loadClassic('js/features/drag.js', { globals: g, exports: ['bindAccDrag', 'DRAG_HOLD', 'DRAG_SLOP', 'DRAG_GAP', 'drag: () => _drag', 'suppress: () => _dragSuppressClick', 'skip: () => _skipAccAnim'] });
  const tree = parseHTML('<div id="list">' + ids.map(id => `<div class="acc-card anim" data-acc="${id}"><i class="menu" data-menu></i><b class="inner"></b></div>`).join('') + '</div>');
  const list = tree.querySelector('#list'), cards = list.querySelectorAll('.acc-card');
  const captured = [];
  cards.forEach((c, i) => {
    c.getBoundingClientRect = () => ({ top: i * 100, height: 88 });
    c.setPointerCapture = vi.fn(id => captured.push(['set', i, id])); c.releasePointerCapture = vi.fn(id => captured.push(['release', i, id]));
  });
  list.querySelectorAll = sel => (sel === ':scope > .acc-card' ? cards : tree.querySelectorAll.call(list, sel));
  m.bindAccDrag(list);
  const t = { S, g, calls, timers, docHandlers, root, list, cards, captured, vibrate, ...m, names: () => calls.map(c => c[0]) };
  t.fireTimer = (i = timers.length - 1) => { if (!timers[i].off) timers[i].fn(); };
  t.down = (i = 0, extra = {}) => cards[i].fire('pointerdown', { button: 0, clientY: 50 + i * 100, pointerId: 7, ...extra });
  t.doc = (type, e = {}) => (docHandlers[type] || []).forEach(f => f({ pointerType: 'mouse', ...e }));
  t.grab = (i = 0) => { t.down(i); t.fireTimer(); return t; };   // appui long → carte décollée
  t.pos = i => t.cards[i].style.transform;
  return t;
}

describe('appui long : décollage', () => {
  it('pointerdown arme le minuteur de 330 ms ; la carte ne bouge pas encore', () => {
    const t = make(); t.down(1);
    expect(t.timers).toHaveLength(1); expect(t.timers[0].ms).toBe(t.DRAG_HOLD); expect(t.DRAG_HOLD).toBe(330);
    expect(t.drag()).toMatchObject({ card: t.cards[1], y0: 150, pid: 7, active: false });
    expect(t.root.classList.contains('dragging-acc')).toBe(false);
  });
  it('à l\'échéance : carte décollée, voisines décalées, animation d\'apparition retirée, capture du pointeur, vibration 20 ms', () => {
    const t = make().grab(1);
    expect(t.drag()).toMatchObject({ active: true, from: 1, to: 1 });
    expect(t.root.classList.contains('dragging-acc')).toBe(true);
    expect(t.cards.map(c => c.classList.contains('anim'))).toEqual([false, false, false]);
    expect(t.cards.map(c => c.classList.contains('drag-lift'))).toEqual([false, true, false]);
    expect(t.cards.map(c => c.classList.contains('drag-shift'))).toEqual([true, false, true]);
    expect(t.captured).toEqual([['set', 1, 7]]);
    expect(t.vibrate).toHaveBeenCalledWith(20);
  });
  it('un geste sur un clic ordinaire (relâché avant 330 ms) n\'active rien et ne bloque pas le clic suivant', () => {
    const t = make(); t.down(0); t.doc('pointerup');
    expect(t.timers[0].off).toBe(true);
    expect(t.drag()).toBeNull(); expect(t.suppress()).toBe(false);
    expect(t.names()).not.toContain('saveAccounts');
  });
  it('une seule carte (rien à réordonner) : pas de décollage', () => {
    const t = make({ ids: ['a'] }); t.grab(0);
    expect(t.drag()).toBeNull(); expect(t.root.classList.contains('dragging-acc')).toBe(false);
  });
  it('clic droit / molette, bouton ⋮ et zone hors carte : ignorés', () => {
    const t = make();
    t.down(0, { button: 2 });
    t.cards[0].querySelector('.menu').fire('pointerdown', { button: 0, clientY: 10, pointerId: 1 });
    t.list.fire('pointerdown', { button: 0, clientY: 10, pointerId: 1 });
    expect(t.timers).toHaveLength(0); expect(t.drag()).toBeNull();
  });
  it('toucher un enfant de la carte fonctionne (la carte est retrouvée par closest)', () => {
    const t = make();
    t.cards[2].querySelector('.inner').fire('pointerdown', { button: 0, clientY: 250, pointerId: 3 });
    expect(t.drag().card).toBe(t.cards[2]);
  });
  it('un nouvel appui annule le geste précédent encore en attente', () => {
    const t = make(); t.down(0); t.down(1);
    expect(t.timers[0].off).toBe(true);
    expect(t.drag().card).toBe(t.cards[1]);
  });
});

describe('annulation avant décollage : l\'utilisateur défile', () => {
  it('mouvement souris dans la tolérance de 14 px : l\'appui long continue', () => {
    const t = make(); t.down(0);
    t.doc('pointermove', { clientY: 50 + 14 });
    expect(t.drag()).not.toBeNull(); expect(t.timers[0].off).toBe(false);
  });
  it('au-delà de 14 px : geste abandonné, minuteur annulé, aucun clic bloqué', () => {
    const t = make(); t.down(0);
    t.doc('pointermove', { clientY: 50 + 15 });
    expect(t.drag()).toBeNull(); expect(t.timers[0].off).toBe(true); expect(t.suppress()).toBe(false);
    expect(t.DRAG_SLOP).toBe(14);
  });
  it('vers le haut aussi (valeur absolue)', () => {
    const t = make(); t.down(0); t.doc('pointermove', { clientY: 50 - 20 });
    expect(t.drag()).toBeNull();
  });
  it('les pointermove tactiles sont ignorés (les touchmove pilotent le geste)', () => {
    const t = make(); t.down(0); t.doc('pointermove', { pointerType: 'touch', clientY: 500 });
    expect(t.drag()).not.toBeNull();
  });
  it('touchmove avant décollage hors tolérance : abandon, et défilement non bloqué (pas de preventDefault)', () => {
    const t = make(); t.down(0);
    const preventDefault = vi.fn();
    t.cards[0].fire('touchmove', { touches: [{ clientY: 50 + 30 }], cancelable: true, preventDefault });
    expect(t.drag()).toBeNull(); expect(preventDefault).not.toHaveBeenCalled();
  });
  it('pointercancel avant décollage (Android décide que c\'est un défilement) : abandon', () => {
    const t = make(); t.down(0); t.doc('pointercancel');
    expect(t.drag()).toBeNull(); expect(t.timers[0].off).toBe(true);
  });
  it('pointercancel PENDANT un glissement : ignoré, le geste continue', () => {
    const t = make().grab(1); t.doc('pointercancel');
    expect(t.drag()).toMatchObject({ active: true });
    expect(t.root.classList.contains('dragging-acc')).toBe(true);
  });
});

describe('glissement : carte qui suit le doigt, voisines qui s\'écartent', () => {
  const move = (t, dy, from = 1) => t.cards[from].fire('touchmove', { touches: [{ clientY: 50 + from * 100 + dy }], cancelable: true, preventDefault() {} });
  it('la carte tenue suit le doigt (translateY = déplacement)', () => {
    const t = make().grab(1); move(t, 37);
    expect(t.pos(1)).toBe('translateY(37px)');
    expect(t.drag().to).toBe(1);
    expect(t.pos(0)).toBe(''); expect(t.pos(2)).toBe('');
  });
  it('seuil vers le bas : le centre doit dépasser celui de la carte suivante', () => {
    const t = make().grab(1);
    move(t, 100); expect(t.drag().to).toBe(1);   // centre pile sur celui de c : pas encore
    move(t, 101); expect(t.drag().to).toBe(2);
    expect(t.pos(2)).toBe('translateY(-100px)');   // c remonte d'une carte + écart
    expect(t.pos(0)).toBe('');
  });
  it('seuil vers le haut', () => {
    const t = make().grab(1);
    move(t, -100); expect(t.drag().to).toBe(1);
    move(t, -101); expect(t.drag().to).toBe(0);
    expect(t.pos(0)).toBe('translateY(100px)');
    expect(t.pos(2)).toBe('');
  });
  it('repasser en arrière remet les voisines en place', () => {
    const t = make().grab(1); move(t, 150); expect(t.pos(2)).not.toBe('');
    move(t, 0);
    expect(t.pos(2)).toBe(''); expect(t.drag().to).toBe(1);
  });
  it('carte du haut tirée tout en bas : les deux autres remontent', () => {
    const t = make().grab(0); move(t, 300, 0);
    expect(t.drag().to).toBe(2);
    expect([t.pos(1), t.pos(2)]).toEqual(['translateY(-100px)', 'translateY(-100px)']);
  });
  it('carte du bas tirée tout en haut : les deux autres descendent', () => {
    const t = make().grab(2); move(t, -300, 2);
    expect(t.drag().to).toBe(0);
    expect([t.pos(0), t.pos(1)]).toEqual(['translateY(100px)', 'translateY(100px)']);
  });
  it('l\'écart réel entre cartes (row-gap CSS) est utilisé ; à défaut 12 px', () => {
    const t = make({ rowGap: '24px' }).grab(1); move(t, 150);
    expect(t.pos(2)).toBe('translateY(-112px)');
    const u = make({ rowGap: 'normal' }).grab(1); move(u, 150);
    expect(u.pos(2)).toBe('translateY(-100px)'); expect(u.DRAG_GAP).toBe(12);
  });
  it('mouvement souris (document) pendant le glissement : même effet', () => {
    const t = make().grab(1); t.doc('pointermove', { clientY: 150 + 150 });
    expect(t.drag().to).toBe(2);
  });
  it('touchmove pendant le glissement : défilement bloqué (preventDefault) seulement si l\'événement est annulable', () => {
    const t = make().grab(1);
    const a = vi.fn(), b = vi.fn();
    t.cards[1].fire('touchmove', { touches: [{ clientY: 160 }], cancelable: true, preventDefault: a });
    t.cards[1].fire('touchmove', { touches: [{ clientY: 170 }], cancelable: false, preventDefault: b });
    expect(a).toHaveBeenCalledTimes(1); expect(b).not.toHaveBeenCalled();
  });
  it('touchmove sans doigt ni geste en cours : ignoré', () => {
    const t = make();
    expect(() => t.cards[0].fire('touchmove', { touches: [], cancelable: true, preventDefault() {} })).not.toThrow();
    expect(() => t.cards[0].fire('touchmove', { touches: [{ clientY: 5 }], cancelable: true, preventDefault() {} })).not.toThrow();
  });
});

describe('relâché : ordre enregistré', () => {
  const drag = (t, from, dy) => { t.grab(from); t.cards[from].fire('touchmove', { touches: [{ clientY: 50 + from * 100 + dy }], cancelable: true, preventDefault() {} }); };
  it('déplacer b après c : S.accounts réordonné, enregistré, comptes et accueil redessinés sans cascade, vibration 12 ms', () => {
    const t = make(); drag(t, 1, 150); t.doc('pointerup');
    expect(t.S.accounts.map(a => a.id)).toEqual(['a', 'c', 'b']);
    expect(t.calls).toEqual([['saveAccounts'], ['renderScreen', 'comptes'], ['renderScreen', 'dashboard']]);
    expect(t.skip()).toBe(true);
    expect(t.vibrate).toHaveBeenLastCalledWith(12);
  });
  it('déplacer c en tête', () => {
    const t = make(); drag(t, 2, -250); t.doc('pointerup');
    expect(t.S.accounts.map(a => a.id)).toEqual(['c', 'a', 'b']);
  });
  it('liste partielle (un groupe) : les comptes des autres groupes gardent leur place', () => {
    const t = make({ ids: ['a', 'c'], accounts: ['a', 'b', 'c', 'd'].map(id => ({ id })) });
    t.grab(0); t.cards[0].fire('touchmove', { touches: [{ clientY: 50 + 150 }], cancelable: true, preventDefault() {} }); t.doc('pointerup');
    expect(t.S.accounts.map(a => a.id)).toEqual(['c', 'b', 'a', 'd']);
  });
  it('les objets compte sont conservés (pas recréés)', () => {
    const t = make(); const b = t.S.accounts[1]; drag(t, 1, 150); t.doc('pointerup');
    expect(t.S.accounts[2]).toBe(b);
  });
  it('relâché à la place d\'origine : rien n\'est enregistré, le clic qui suit est tout de même bloqué', () => {
    const t = make(); drag(t, 1, 20); t.doc('pointerup');
    expect(t.names()).toEqual([]); expect(t.S.accounts.map(a => a.id)).toEqual(IDS);
    expect(t.suppress()).toBe(true);
  });
  it('touchend et touchcancel relâchent comme pointerup', () => {
    for (const type of ['touchend', 'touchcancel']) {
      const t = make(); drag(t, 1, 150); t.cards[1].fire(type, {});
      expect(t.S.accounts.map(a => a.id)).toEqual(['a', 'c', 'b']);
    }
  });
  it('remise à zéro : transformations et classes retirées, capture du pointeur rendue, état « glissement » levé', () => {
    const t = make(); drag(t, 1, 150); t.doc('pointerup');
    expect(t.cards.map(c => c.style.transform)).toEqual(['', '', '']);
    for (const c of t.cards) { expect(c.classList.contains('drag-lift')).toBe(false); expect(c.classList.contains('drag-shift')).toBe(false); }
    expect(t.root.classList.contains('dragging-acc')).toBe(false);
    expect(t.captured).toContainEqual(['release', 1, 7]);
    expect(t.drag()).toBeNull();
  });
  it('relâcher deux fois de suite (pointerup puis touchend) n\'enregistre qu\'une fois', () => {
    const t = make(); drag(t, 1, 150); t.doc('pointerup'); t.cards[1].fire('touchend', {});
    expect(t.calls.filter(c => c[0] === 'saveAccounts')).toHaveLength(1);
  });
  it('relâché sans glissement ni geste : rien', () => {
    const t = make(); expect(() => t.doc('pointerup')).not.toThrow();
    expect(t.names()).toEqual([]);
  });
  it('la capture du pointeur qui échoue (pointeur déjà perdu) ne casse rien', () => {
    const t = make(); t.down(1);
    t.cards[1].setPointerCapture = () => { throw new Error('perdu'); }; t.cards[1].releasePointerCapture = () => { throw new Error('perdu'); };
    expect(() => { t.fireTimer(); t.doc('pointerup'); }).not.toThrow();
  });
  it('sans API de vibration : silencieux', () => {
    const t = make({ vibrate: undefined }); drag(t, 1, 150);
    expect(() => t.doc('pointerup')).not.toThrow();
    expect(t.S.accounts.map(a => a.id)).toEqual(['a', 'c', 'b']);
  });
});

describe('clic qui suit un glissement', () => {
  it('bloqué une fois (il ne doit pas ouvrir le compte) puis le suivant passe', () => {
    const t = make(); t.grab(1); t.doc('pointerup');
    expect(t.suppress()).toBe(true);
    const stop = vi.fn();
    t.list.fire('click', { stopPropagation: stop });
    expect(stop).toHaveBeenCalledTimes(1); expect(t.suppress()).toBe(false);
    const stop2 = vi.fn(); t.list.fire('click', { stopPropagation: stop2 });
    expect(stop2).not.toHaveBeenCalled();
  });
  it('si le clic n\'arrive pas, l\'interdiction expire seule après 400 ms', () => {
    const t = make(); t.grab(1); t.doc('pointerup');
    const timer = t.timers.at(-1);
    expect(timer.ms).toBe(400);
    timer.fn();
    expect(t.suppress()).toBe(false);
  });
  it('clic ordinaire (sans glissement) : jamais bloqué', () => {
    const t = make(); const stop = vi.fn();
    t.list.fire('click', { stopPropagation: stop });
    expect(stop).not.toHaveBeenCalled();
  });
});

describe('branchement', () => {
  it('liste absente : pas d\'erreur', () => {
    const t = make(); expect(() => t.bindAccDrag(null)).not.toThrow();
  });
  it('écouteurs du document posés une seule fois à l\'évaluation (la liste est recréée à chaque rendu)', () => {
    const t = make();
    expect(Object.fromEntries(Object.entries(t.docHandlers).map(([k, v]) => [k, v.length]))).toEqual({ pointermove: 1, pointerup: 1, pointercancel: 1 });
    t.bindAccDrag(t.list);   // second rendu
    expect(t.docHandlers.pointermove).toHaveLength(1);
  });
});
