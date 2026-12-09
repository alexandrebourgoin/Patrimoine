// Fenêtres du bas : jamais plus hautes que l'écran visible, contenu défilant ; listes d'autocomplétion défilantes
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { loadClassic } from '../helpers/load-classic.js';

const css = readFileSync('src/mon-patrimoine.css', 'utf8');
describe('fenêtres défilantes', () => {
  it('toutes les fenêtres du bas : hauteur limitée à l\'écran visible et défilement', () => {
    expect(css).toContain('.add-modal-sheet,.modal-sheet,.confirm-sheet,.acc-action-sheet,.rename-sheet{max-height:92vh;max-height:92dvh;overflow-y:auto;overscroll-behavior:contain');
  });
  it('listes d\'autocomplétion : hauteur limitée et défilement (plus de overflow:hidden)', () => {
    const rule = css.match(/\n\.ac-list\{[^}]*\}/)[0];
    expect(rule).toContain('overflow-y:auto');
    expect(rule).toContain('max-height:');
    expect(rule).not.toContain('overflow:hidden');
  });
});

describe('toutes les fenêtres du bas sont couvertes (retour d\'Alexandre : .rename-sheet oubliée)', () => {
  it('chaque classe de fenêtre fixée en bas de l\'écran figure dans la règle de défilement et dans celle du clavier', () => {
    const classes = [...css.matchAll(/\n\.([a-z-]+)\{position:fixed;bottom:0/g)].map(m => m[1]);
    expect(classes).toEqual(expect.arrayContaining(['modal-sheet', 'confirm-sheet', 'acc-action-sheet', 'rename-sheet', 'add-modal-sheet']));
    const scroll = css.match(/\n(\.add-modal-sheet,[^{]*)\{max-height:92vh/)[1].split(',').map(x => x.slice(1));
    const kb = css.match(/\n(\.kb-open [^{]*)\{bottom:var\(--kb/)[1].split(',').map(x => x.replace('.kb-open .', ''));
    classes.forEach(c => { expect(scroll).toContain(c); expect(kb).toContain(c); });
  });
});

describe('clavier virtuel', () => {
  const { viewportKeyboard, applyViewportKeyboard } = loadClassic('js/core/modals.ts', { globals: { window: undefined, document: undefined }, exports: ['viewportKeyboard', 'applyViewportKeyboard'] });
  const win = (h, vh, top = 0) => ({ innerHeight: h, visualViewport: { height: vh, offsetTop: top } });
  it('clavier ouvert : hauteur du clavier et zone visible', () => {
    expect(viewportKeyboard(win(800, 480))).toEqual({ open: true, kb: 320, vvh: 480 });
    expect(viewportKeyboard(win(800, 480, 40))).toEqual({ open: true, kb: 280, vvh: 480 });   // page décalée (iOS)
  });
  it('barre du navigateur qui bouge, ou pas de visualViewport : pas de clavier', () => {
    expect(viewportKeyboard(win(800, 740))).toEqual({ open: false, kb: 0, vvh: 740 });
    expect(viewportKeyboard({ innerHeight: 700 })).toEqual({ open: false, kb: 0, vvh: 700 });
  });
  it('publie --vvh, --kb et la classe kb-open sur <html>', () => {
    const props = {}, cls = new Set();
    const root = { style: { setProperty: (k, v) => { props[k] = v; } }, classList: { toggle: (c, on) => (on ? cls.add(c) : cls.delete(c)) } };
    applyViewportKeyboard(win(800, 480), root);
    expect(props).toEqual({ '--vvh': '480px', '--kb': '320px' }); expect(cls.has('kb-open')).toBe(true);
    applyViewportKeyboard(win(800, 800), root);
    expect(props['--kb']).toBe('0px'); expect(cls.has('kb-open')).toBe(false);
  });
});
