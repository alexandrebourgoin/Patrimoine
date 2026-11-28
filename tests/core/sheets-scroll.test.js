// Fenêtres du bas : jamais plus hautes que l'écran visible, contenu défilant ; listes d'autocomplétion défilantes
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

const css = readFileSync('mon-patrimoine.css', 'utf8');
describe('fenêtres défilantes', () => {
  it('toutes les fenêtres du bas : hauteur limitée à l\'écran visible et défilement', () => {
    expect(css).toContain('.add-modal-sheet,.modal-sheet,.confirm-sheet{max-height:92vh;max-height:92dvh;overflow-y:auto;overscroll-behavior:contain');
  });
  it('listes d\'autocomplétion : hauteur limitée et défilement (plus de overflow:hidden)', () => {
    const rule = css.match(/\n\.ac-list\{[^}]*\}/)[0];
    expect(rule).toContain('overflow-y:auto');
    expect(rule).toContain('max-height:');
    expect(rule).not.toContain('overflow:hidden');
  });
});
