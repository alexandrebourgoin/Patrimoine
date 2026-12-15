import { describe, it, expect } from 'vitest';
import { loadClassic } from '../helpers/load-classic.js';

const dict = loadClassic('js/data/i18n-en.ts', { exports: ['I18N_EN'] }).I18N_EN;
const { CHANGELOG } = loadClassic('js/data/changelog.ts', { exports: ['CHANGELOG'] });
const norm = s => s.replace(/[\s  ]+/g, ' ').trim();
const keys = new Set(Object.keys(dict).map(norm));

describe('journal des nouveautés en anglais', () => {
  it('chaque texte du journal a sa traduction (à ajouter dans js/data/i18n-en.ts avec chaque nouvelle version)', () => {
    const missing = Object.entries(CHANGELOG).flatMap(([v, list]) => list.filter(e => !keys.has(norm(e.text))).map(e => `${v} : ${e.text}`));
    expect(missing).toEqual([]);
  });
  it('libellés de la fenêtre traduits', () => {
    ['Quoi de neuf ?', 'Nouveau', 'Correctif', 'Amélioration', 'Découvrir ✨', 'Fermer'].forEach(k => expect(keys.has(k)).toBe(true));
  });
});
