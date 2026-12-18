import { describe, it, expect } from 'vitest';
import { loadClassic } from '../helpers/load-classic.js';

const L = loadClassic('js/features/synthesis-layout.ts', {
  exports: ['STORE_SYN_LAYOUT', 'synLayoutRead', 'synLayoutWrite', 'synLayoutOrder', 'synLayoutMove', 'synLayoutToggle'],
});
const mem = (init = {}) => { const m = { ...init }; return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; }, m }; };
const DEF = ['patrimoine', 'repartition', 'exposition', 'cible', 'projection'];
const none = { order: [], hidden: [] };

describe('Synthèse personnalisable : lecture et écriture', () => {
  it('clé patrimoine-synthese (sauvegardée) ; absente ou illisible → défaut', () => {
    expect(L.STORE_SYN_LAYOUT).toBe('patrimoine-synthese');
    expect(L.synLayoutRead(mem())).toEqual(none);
    expect(L.synLayoutRead(mem({ 'patrimoine-synthese': '{oups' }))).toEqual(none);
    expect(L.synLayoutRead(mem({ 'patrimoine-synthese': '{"order":"x","hidden":[1,"cible","cible"]}' }))).toEqual({ order: [], hidden: ['cible'] });
  });
  it('aller-retour ; ordre par défaut → clé supprimée', () => {
    const s = mem();
    L.synLayoutWrite(s, { order: ['cible', 'patrimoine'], hidden: ['projection'] });
    expect(L.synLayoutRead(s)).toEqual({ order: ['cible', 'patrimoine'], hidden: ['projection'] });
    L.synLayoutWrite(s, null);
    expect(s.m).toEqual({});
  });
});

describe('Synthèse personnalisable : ordre', () => {
  it('sans choix : ordre de l\'appli', () => expect(L.synLayoutOrder(DEF, none)).toEqual(DEF));
  it('ordre enregistré ; les sections disparues sont ignorées', () => {
    expect(L.synLayoutOrder(DEF, { order: ['projection', 'patrimoine', 'vieille', 'repartition', 'exposition', 'cible'], hidden: [] }))
      .toEqual(['projection', 'patrimoine', 'repartition', 'exposition', 'cible']);
  });
  it('une section nouvelle se place après celle qui la précède par défaut', () => {
    const present = ['patrimoine', 'repartition', 'dividendes', 'exposition', 'cible', 'projection'];
    expect(L.synLayoutOrder(present, { order: ['projection', 'patrimoine', 'repartition', 'exposition', 'cible'], hidden: [] }))
      .toEqual(['projection', 'patrimoine', 'repartition', 'dividendes', 'exposition', 'cible']);
    expect(L.synLayoutOrder(['nouveau', ...DEF], { order: [...DEF].reverse(), hidden: [] })[0]).toBe('nouveau');
  });
  it('monter et descendre parmi les sections affichées (les masquées gardent leur place)', () => {
    const l = { order: [], hidden: ['repartition'] };
    expect(L.synLayoutMove(DEF, l, 'exposition', -1).order).toEqual(['exposition', 'repartition', 'patrimoine', 'cible', 'projection']);
    expect(L.synLayoutMove(DEF, l, 'patrimoine', -1).order).toEqual(DEF);      // déjà en haut
    expect(L.synLayoutMove(DEF, l, 'cible', 1).order).toEqual(['patrimoine', 'repartition', 'exposition', 'projection', 'cible']);
  });
  it('masquer, réafficher ; jamais la dernière section affichée', () => {
    let l = L.synLayoutToggle(DEF, none, 'cible');
    expect(l.hidden).toEqual(['cible']);
    l = L.synLayoutToggle(DEF, l, 'cible');
    expect(l.hidden).toEqual([]);
    const all = { order: [], hidden: ['repartition', 'exposition', 'cible', 'projection'] };
    expect(L.synLayoutToggle(DEF, all, 'patrimoine').hidden).not.toContain('patrimoine');
  });
});

describe('Synthèse personnalisable : clés des sections et édition', () => {
  const store = mem();
  const S = loadClassic('js/screens/synthesis-layout.ts', {
    globals: { SCREEN_BIND: { analysis: () => 'base' }, esc: s => String(s), localStorage: store, ...L },
    exports: ['synSectionKey', '_synLayoutEditorHTML', 'SCREEN_BIND'],
  });
  const el = (o) => ({ id: o.id || '', classList: { contains: c => (o.cls || []).includes(c) }, querySelector: () => (o.title ? { textContent: o.title } : null) });
  it('par identifiant, classe ou titre (tu ou vous)', () => {
    expect(S.synSectionKey(el({ cls: ['analysis-top'] }))).toBe(null);
    expect(S.synSectionKey(el({ cls: ['wl-card'] }))).toBe('patrimoine');
    expect(S.synSectionKey(el({ id: 'syn-expo-fold' }))).toBe('exposition');
    expect(S.synSectionKey(el({ cls: ['syn-card'], title: 'Où est votre argent' }))).toBe('repartition');
    expect(S.synSectionKey(el({ cls: ['syn-card'], title: 'Où est votre argent' }))).toBe('repartition');
    expect(S.synSectionKey(el({ cls: ['syn-card'], title: 'Exposition' }))).toBe('exposition');
    expect(S.synSectionKey(el({ cls: ['syn-card'], title: 'Une nouveauté' }))).toBe('t:une nouveauté');
  });
  it('édition : affichées avec ↑ ↓ ✕, masquées avec +', () => {
    const h = S._synLayoutEditorHTML(DEF.map(k => ({ key: k, name: k.toUpperCase() })), { order: [], hidden: ['cible'] });
    expect(h).toContain('Personnaliser la Synthèse');
    expect(h).toContain('data-synl-move="patrimoine" data-dir="-1"');
    expect(h).toMatch(/Masquées[\s\S]*CIBLE[\s\S]*data-synl-toggle="cible"/);
    expect(h).toContain('Ordre par défaut');
  });
  it('le binding de la Synthèse est enveloppé et toujours appelé', () => {
    expect(S.SCREEN_BIND.analysis({ querySelector: () => null }, 'analysis')).toBe('base');
  });
});
