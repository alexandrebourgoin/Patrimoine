import { describe, expect, it, beforeEach } from 'vitest';
import { loadClassic } from '../helpers/load-classic.js';

// Écran du simulateur (js/screens/rent-vs-buy.ts) avec le VRAI moteur
const E = loadClassic('js/features/rent-vs-buy-calc.ts', { exports: ['rvbSimulate', 'rvbSensitivity', 'RVB_DEFAULTS'] });
function memoryStorage() { const m = new Map(); return { m, getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; }

describe('simulateur acheter / louer / investir', () => {
  let S, storage, toasts, confirm, api;
  beforeEach(() => {
    S = { isDemo: false, screen: 'immo' }; storage = memoryStorage(); toasts = []; confirm = null;
    api = loadClassic('js/screens/rent-vs-buy.ts', {
      globals: { ...E, S, localStorage: storage, toast: m => toasts.push(m), esc: s => String(s), go() {}, back() {},
        openConfirm: (m, cb, ok) => { confirm = { m, cb, ok }; }, backBarHTML: l => `<BACK ${l}>`, document: { addEventListener() {}, getElementById: () => null } },
      exports: ['renderRvb', 'rvbResultsHTML', 'rvbRead', 'rvbWrite', 'rvbEntryHTML', 'RVB_GROUPS'],
    });
  });
  it('valeurs par défaut : les trois scénarios, le point d\'équilibre et la sensibilité', () => {
    const html = api.renderRvb();
    expect(html).toContain('Acheter, louer ou investir ?');
    expect(html).toContain('Louer et placer');
    expect(html).toContain("ne rattrape pas la location placée en 20 ans");
    expect(html).toContain('Rendement de la bourse');
    expect(html).toContain('disabled');   // rien à réinitialiser
  });
  it('chaque hypothèse du moteur a un champ (rien de caché)', () => {
    const keys = api.RVB_GROUPS.flatMap(g => g.f.map(f => f[0]));
    expect(Object.keys(E.RVB_DEFAULTS).filter(k => !keys.includes(k))).toEqual([]);
  });
  it('enregistre seulement ce qui diffère des valeurs par défaut, par mode', () => {
    api.rvbWrite({ horizon: 20, rent: 1500 });
    expect(JSON.parse(storage.getItem('patrimoine-rvb-real'))).toEqual({ rent: 1500 });
    expect(api.rvbRead()).toEqual({ rent: 1500 });
    S.isDemo = true;
    expect(api.rvbRead()).toEqual({});
    S.isDemo = false;
    api.rvbWrite({ rent: 1200 });
    expect(storage.getItem('patrimoine-rvb-real')).toBeNull();
  });
  it('un loyer élevé et une bourse faible mettent l\'achat en tête', () => {
    const html = api.rvbResultsHTML({ rent: 2200, stockReturn: 3, rpGrowth: 2.5 });
    expect(html).toMatch(/Acheter sa résidence<\/div><div class="t-num rvb-big">[^<]+<\/div><div class="rvb-tag">en tête/);
  });
  it('données illisibles : valeurs par défaut, sans planter', () => {
    storage.setItem('patrimoine-rvb-real', '{oops');
    expect(api.rvbRead()).toEqual({});
    expect(api.renderRvb()).toContain('Hypothèses');
  });
  it('entrée depuis Immo & crédits', () => {
    expect(api.rvbEntryHTML()).toContain('data-rvb-open');
  });
});
