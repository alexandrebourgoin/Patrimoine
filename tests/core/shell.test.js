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
  for (const file of walk('js').filter(file => /\.[jt]s$/.test(file))) expect(SCRIPTS).toContain(file);
});

describe('ordre de chargement des scripts', () => {
  const idx = f => SCRIPTS.indexOf(f);
  it('utils.js → data → core → services/features → écrans → application', () => {
    expect(idx('utils.js')).toBeGreaterThanOrEqual(0);
    expect(idx('utils.js')).toBeLessThan(idx('js/data/securities.js'));
    expect(idx('js/core/screens.js')).toBeLessThan(idx('js/screens/dashboard.js'));
    for (const s of SCRIPTS.filter(s => s.startsWith('js/screens/')))
      expect(idx('js/core/screens.js'), s).toBeLessThan(idx(s));
    expect(SCRIPTS.at(-1)).toBe('mon-patrimoine.js');
  });
  it('dom-guard.js juste après utils.js, avant tout autre fichier de js/ (il crée les éléments que les suivants ciblent)', () => {
    expect(idx('js/core/dom-guard.js')).toBe(idx('utils.js') + 1);
  });
  it('les fichiers de js/core/ qui définissent les constantes/fonctions communes précèdent services, features, modales et écrans', () => {
    for (const core of ['js/core/storage.js', 'js/core/ui.js', 'js/core/navigation.js', 'js/core/shell.js', 'js/core/modals.js', 'js/core/screens.js'])
      for (const s of SCRIPTS.filter(s => /^js\/(services|features|modals|screens)\//.test(s)))
        expect(idx(core), `${core} avant ${s}`).toBeLessThan(idx(s));
  });
});
