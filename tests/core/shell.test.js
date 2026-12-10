import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// fileURLToPath : URL.pathname garderait les espaces encodés (%20) du chemin Windows.
const root = fileURLToPath(new URL('../../src/', import.meta.url));
const read = f => readFileSync(join(root, f), 'utf8');

const html = read('mon-patrimoine.html');
const SCRIPTS = [...html.matchAll(/<script src="([^"]+)"><\/script>/g)].map(m => m[1]);

function walk(dir) {
  return readdirSync(join(root, dir)).flatMap(n => {
    const rel = `${dir}/${n}`;
    return statSync(join(root, rel)).isDirectory() ? walk(rel) : [rel];
  });
}

it('chaque script de js/ est chargé une fois dans le HTML source', () => {
  expect(new Set(SCRIPTS).size).toBe(SCRIPTS.length);
  for (const file of walk('js').filter(file => /\.[jt]s$/.test(file) && !file.endsWith('.d.ts'))) expect(SCRIPTS).toContain(file);
});

describe('ordre de chargement des scripts', () => {
  const idx = f => SCRIPTS.indexOf(f);
  it('utils.ts → data → core → services/features → écrans → application', () => {
    expect(idx('utils.ts')).toBeGreaterThanOrEqual(0);
    expect(idx('utils.ts')).toBeLessThan(idx('js/data/securities.ts'));
    expect(idx('js/core/screens.ts')).toBeLessThan(idx('js/screens/dashboard.ts'));
    for (const s of SCRIPTS.filter(s => s.startsWith('js/screens/')))
      expect(idx('js/core/screens.ts'), s).toBeLessThan(idx(s));
    expect(SCRIPTS.at(-1)).toBe('mon-patrimoine.ts');
  });
  it('dom-guard.js juste après utils.ts, avant tout autre fichier de js/ (il crée les éléments que les suivants ciblent)', () => {
    expect(idx('js/core/dom-guard.ts')).toBe(idx('utils.ts') + 1);
  });
  it('les fichiers de js/core/ qui définissent les constantes/fonctions communes précèdent services, features, modales et écrans', () => {
    for (const core of ['js/core/storage.ts', 'js/core/ui.ts', 'js/core/navigation.ts', 'js/core/shell.ts', 'js/core/modals.ts', 'js/core/screens.ts'])
      for (const s of SCRIPTS.filter(s => /^js\/(services|features|modals|screens)\//.test(s)))
        expect(idx(core), `${core} avant ${s}`).toBeLessThan(idx(s));
  });
});
