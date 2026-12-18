import { beforeEach, describe, expect, it } from 'vitest';
import '../../src/utils.ts';
import { loadClassic } from '../helpers/load-classic.js';

// Guide de l'application : contenu (js/data/guide.ts) et écran (js/screens/guide.ts).
const G = loadClassic('js/data/guide.ts', { exports: ['GUIDE_ARTICLES', 'GUIDE_GLOSSARY', 'guideArticles', 'guideArticleFor', 'guideNorm', 'guideSearch'] });

describe('contenu du guide', () => {
  it('chaque rubrique a un titre, un sous-titre, un résumé, au moins une section ; identifiants uniques', () => {
    const ids = G.GUIDE_ARTICLES.map(a => a.id);
    expect(new Set(ids).size).toBe(ids.length);
    G.GUIDE_ARTICLES.forEach(a => {
      expect(a.title && a.sub && a.summary).toBeTruthy();
      expect(a.sections.length).toBeGreaterThan(0);
      a.sections.forEach(s => expect(s.text || s.steps?.length || s.tips?.length).toBeTruthy());
    });
  });
  it('les liens entre rubriques pointent vers des rubriques existantes (ou le lexique)', () => {
    const ids = new Set(G.GUIDE_ARTICLES.map(a => a.id));
    G.GUIDE_ARTICLES.forEach(a => a.related.forEach(r => expect(r === 'glossary' || ids.has(r)).toBe(true)));
  });
  it('un écran mène à une seule rubrique ; les écrans principaux et modules ont leur aide', () => {
    const seen = G.GUIDE_ARTICLES.flatMap(a => a.screens);
    expect(new Set(seen).size).toBe(seen.length);
    for (const s of ['dashboard', 'comptes', 'account', 'stock', 'analysis', 'recherche', 'dca', 'orders', 'immo', 'immodetail', 'creditdetail', 'stale', 'settings'])
      expect(G.guideArticleFor(s)).not.toBe(null);
    expect(G.guideArticleFor('dca').title).toContain('Investissement programmé');
    expect(G.guideArticleFor('inconnu')).toBe(null);
  });
  it('rubriques des fonctionnalités livrées à part : visibles seulement si la fonctionnalité existe (12/12)', () => {
    const ids = G.guideArticles().map(a => a.id);
    for (const id of ['fire', 'lpp', 'pillar3a', 'abroad', 'proches']) expect(ids).not.toContain(id);
    expect(G.guideArticles().find(a => a.id === 'synthesis').related).not.toContain('fire');
    expect(G.guideArticles().find(a => a.id === 'synthesis').sections.some(x => /Personnaliser/.test(x.title || ''))).toBe(false);
    // Dans l'appli, les fonctions des scripts classiques sont globales (window) : simulées ici sur globalThis
    const fns = ['lppCardHTML', 'openAbroad', 'synLayoutOrder'];
    fns.forEach(f => { globalThis[f] = () => {}; });
    try {
      const all = G.guideArticles().map(a => a.id);
      expect(all).toContain('lpp'); expect(all).toContain('abroad'); expect(all).not.toContain('pillar3a');
      expect(G.guideArticleFor('abroad').id).toBe('abroad');
      expect(G.guideArticles().find(a => a.id === 'lpp').related).toEqual(['abroad', 'glossary']);
      expect(G.guideArticles().find(a => a.id === 'synthesis').sections.some(x => /Personnaliser/.test(x.title || ''))).toBe(true);
    } finally { fns.forEach(f => { delete globalThis[f]; }); }
  });
  it('les textes n\'utilisent que des balises <b> (contenu affiché tel quel)', () => {
    const all = JSON.stringify([G.GUIDE_ARTICLES, G.GUIDE_GLOSSARY]);
    expect(all.replace(/<\/?b>/g, '')).not.toMatch(/<[a-z/]/i);
  });
  it('lexique : mots triés, chacun avec une définition', () => {
    const terms = G.GUIDE_GLOSSARY.map(([t]) => t);
    expect(terms).toEqual([...terms].sort((a, b) => a.localeCompare(b, 'fr')));
    G.GUIDE_GLOSSARY.forEach(([, d]) => expect(d.length).toBeGreaterThan(20));
  });
});

describe('recherche', () => {
  it('sans accents ni majuscules, tous les mots requis, balises ignorées', () => {
    expect(G.guideNorm('Épargne <b>PRU</b>')).toBe('epargne  pru ');
    const r = G.guideSearch('pru');
    expect(r.terms.map(([t]) => t)).toContain('PRU');
    expect(r.articles.map(a => a.id)).not.toContain('immo');   // « emprunté » ne répond pas à « pru »
    expect(G.guideSearch('epargne precaution').terms.map(([t]) => t)).toContain('Épargne de précaution');
    expect(G.guideSearch('capital restant').articles.map(a => a.id)).toContain('immo');
    expect(G.guideSearch('zzzz')).toEqual({ articles: [], terms: [] });
    expect(G.guideSearch('   ')).toEqual({ articles: [], terms: [] });
  });
});

describe('écran Guide', () => {
  let S, calls;
  const load = () => loadClassic('js/screens/guide.ts', {
    globals: { ...G, S, SCREEN_BIND: {}, esc: s => globalThis.PU.esc(s), burgerBtnHTML: () => '<BURGER/>', go: id => calls.push(['go', id]), back: () => calls.push(['back']), bindEvents: () => {} },
    exports: ['openGuide', 'renderGuide', '_gd'],
  });
  beforeEach(() => { S = { screen: 'dca' }; calls = []; });
  it('« ? » ouvre directement l\'article de l\'écran affiché', () => {
    const m = load();
    m.openGuide();
    expect(calls).toEqual([['go', 'guide']]);
    expect(m._gd).toMatchObject({ view: 'article', id: 'dca', from: 'dca' });
    const html = m.renderGuide();
    expect(html).toContain('<h2>Investissement programmé (DCA)</h2>');
    expect(html).toContain('<b>Bon à savoir</b>');
    expect(html).toContain('‹ Tout le guide');
    expect(html).not.toContain('data-gd-open="dca"');   // déjà sur cet écran
  });
  it('écran sans rubrique : accueil du guide ; depuis le guide lui-même : rien', () => {
    const m = load();
    S.screen = 'inconnu'; m.openGuide();
    expect(m._gd.view).toBe('home');
    S.screen = 'guide'; calls.length = 0; m.openGuide();
    expect(calls).toEqual([]);
  });
  it('accueil : recherche, « Vous étiez sur », toutes les rubriques, lexique', () => {
    const m = load();
    Object.assign(m._gd, { view: 'home', id: null, q: '', from: 'immo' });
    const html = m.renderGuide();
    expect(html).toContain('id="gd-q"');
    expect(html).toMatch(/Vous étiez sur<\/span><b>Immobilier et crédits<\/b>/);
    expect((html.match(/class="gd-tile"/g) || []).length).toBe(G.guideArticles().length);
    expect(html).toContain(`${G.GUIDE_GLOSSARY.length} mots expliqués`);
  });
  it('accueil avec une recherche : résultats affichés, échappés', () => {
    const m = load();
    Object.assign(m._gd, { view: 'home', q: '<x>', from: null });
    const html = m.renderGuide();
    expect(html).toContain('Rien trouvé pour « &lt;x&gt; »');
    m._gd.q = 'dividende';
    expect(m.renderGuide()).toContain('<b>Dividende</b>');
  });
  it('article : liens vers les rubriques liées, le lexique et l\'écran concerné', () => {
    const m = load();
    Object.assign(m._gd, { view: 'article', id: 'synthesis', from: null });
    const html = m.renderGuide();
    expect(html).toContain('data-gd="profile"');
    expect(html).toContain('id="gd-gloss"');
    expect(html).toContain('data-gd-open="analysis"');
  });
  it('lexique : tous les mots', () => {
    const m = load();
    m._gd.view = 'glossary';
    expect((m.renderGuide().match(/class="gd-term"/g) || []).length).toBe(G.GUIDE_GLOSSARY.length);
  });
});
