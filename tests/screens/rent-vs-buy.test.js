import { describe, expect, it, beforeEach } from 'vitest';
import { loadClassic } from '../helpers/load-classic.js';

// Écran du simulateur simplifié (js/screens/rent-vs-buy.ts) avec le VRAI moteur
const E = loadClassic('js/features/rent-vs-buy-calc.ts', { exports: ['rvbSimulate', 'rvbSensitivity', 'RVB_DEFAULTS'] });
function memoryStorage() { const m = new Map(); return { m, getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; }

describe('simulateur acheter ou placer', () => {
  let S, storage, api;
  beforeEach(() => {
    S = { isDemo: false, screen: 'immo' }; storage = memoryStorage();
    api = loadClassic('js/screens/rent-vs-buy.ts', {
      globals: { ...E, S, localStorage: storage, toast() {}, esc: s => String(s), go() {}, back() {}, openConfirm() {},
        backBarHTML: l => `<BACK ${l}>`, document: { addEventListener() {}, getElementById: () => null } },
      exports: ['renderRvb', 'rvbResultsHTML', 'rvbRead', 'rvbWrite', 'rvbMix', 'rvbEngineInput', 'rvbWhy', 'rvbSimple', 'rvbEntryHTML', 'RVB_SIMPLE_DEFAULTS'],
    });
  });
  it('saisie courte : ni assurance emprunteur, ni caution, ni entretien, ni enveloppe, ni frais de placement', () => {
    const html = api.renderRvb();
    for (const k of ['apport', 'rent', 'rentGrowth', 'horizon', 'rpPrice', 'rpRate', 'rpYears', 'rpCharges', 'rpGrowth', 'riskyRet', 'safeRet', 'riskyVal', 'withRental'])
      expect(html).toContain(`data-rvb="${k}"`);
    expect(html).not.toMatch(/Assurance emprunteur|Caution|Entretien|Enveloppe|Frais \(enveloppe/);
    expect(html).not.toContain('data-rvb="lPrice"');   // locatif replié tant qu'il n'est pas coché
    const p = api.rvbEngineInput(api.rvbSimple({}));
    expect([p.rpIns, p.rpGuarantee, p.rpUpkeep, p.stockFees]).toEqual([0, 0, 0, 0]);
  });
  it('l\'apport se saisit une fois et se retrouve en lecture seule (achat, placement, locatif)', () => {
    api.rvbWrite({ apport: 45000, withRental: true });
    const html = api.renderRvb();
    expect(html.match(/data-rvb="apport"/g)).toHaveLength(1);
    expect(html.match(/45\s000\s€/g).length).toBeGreaterThanOrEqual(3);
    const p = api.rvbEngineInput(api.rvbSimple(api.rvbRead()));
    expect([p.savings, p.rpDown, p.lDown]).toEqual([45000, 45000, 45000]);
    expect([p.lRate, p.lYears]).toEqual([p.rpRate, p.rpYears]);
  });
  it('répartition risqué / sans risque, en % ou en montant ; rendement moyen', () => {
    const q = api.rvbSimple({ apport: 45000, riskyRet: 6, safeRet: 2, riskyMode: 'amt', riskyVal: 30000 });
    const m = api.rvbMix(q);
    expect(m.w).toBeCloseTo(2 / 3, 10);
    expect(m.safe).toBeCloseTo(15000, 6);
    expect(m.ret).toBeCloseTo(6 * 2 / 3 + 2 / 3, 10);
    expect(api.rvbMix(api.rvbSimple({ riskyMode: 'pct', riskyVal: 150 })).w).toBe(1);
    expect(api.rvbEngineInput(q).stockReturn).toBeCloseTo(m.ret, 10);
  });
  it('sans locatif : deux scénarios, budget égalisé entre acheter et louer seulement', () => {
    const html = api.rvbResultsHTML({});
    expect(html).toContain('Louer et placer');
    expect(html).not.toContain('Louer et investir dans un locatif');
    const s2 = E.rvbSimulate(api.rvbEngineInput(api.rvbSimple({}))), r = s2.rows[0];
    expect(r.budget).toBeCloseTo(Math.max(r.outA, r.outB), 6);
    expect(api.rvbResultsHTML({ withRental: true })).toContain('Louer et investir dans un locatif');
  });
  it('conclusion : un gros apport placé mieux que l\'immobilier fait pencher vers la bourse, et c\'est dit', () => {
    const q = api.rvbSimple({ apport: 120000, rpPrice: 300000, rent: 900, riskyRet: 7, rpGrowth: 1 });
    const w = api.rvbWhy(E.rvbSimulate(api.rvbEngineInput(q)), q);
    expect(w.verdict).toMatch(/louer et placer vous laisse/);
    expect(w.reasons[0]).toMatch(/apport est conséquent : 40 % du prix/);
    expect(w.against).toMatch(/^En face : /);
  });
  it('conclusion : loyer élevé et immobilier qui monte font gagner l\'achat', () => {
    const q = api.rvbSimple({ rent: 2000, riskyRet: 3, rpGrowth: 3 });
    const w = api.rvbWhy(E.rvbSimulate(api.rvbEngineInput(q)), q);
    expect(w.verdict).toMatch(/acheter vous laisse/);
    expect(w.reasons.join(' ')).toMatch(/loyers versés|mensualité/);
  });
  it('enregistre seulement ce qui diffère, par mode ; anciennes données ignorées', () => {
    api.rvbWrite({ apport: 60000, rent: 1500 });
    expect(JSON.parse(storage.getItem('patrimoine-rvb-real'))).toEqual({ rent: 1500 });
    S.isDemo = true; expect(api.rvbRead()).toEqual({}); S.isDemo = false;
    storage.setItem('patrimoine-rvb-real', JSON.stringify({ rpIns: 0.5, envelope: 'cto', rent: 'x', horizon: 15 }));
    expect(api.rvbRead()).toEqual({ horizon: 15 });
    storage.setItem('patrimoine-rvb-real', '{oops');
    expect(api.rvbRead()).toEqual({});
    expect(api.renderRvb()).toContain('Acheter ou placer ?');
  });
  it('hausse du loyer saisie et transmise au moteur (loyers versés de la conclusion)', () => {
    expect(api.rvbEngineInput(api.rvbSimple({ rentGrowth: 3 })).rentGrowth).toBe(3);
    const lo = E.rvbSimulate(api.rvbEngineInput(api.rvbSimple({ rentGrowth: 0 }))), hi = E.rvbSimulate(api.rvbEngineInput(api.rvbSimple({ rentGrowth: 4 })));
    expect(hi.last.netA - hi.last.netB).toBeGreaterThan(lo.last.netA - lo.last.netB);   // des loyers qui montent favorisent l'achat
  });
  it('entrée depuis Immo & crédits', () => {
    expect(api.rvbEntryHTML()).toContain('data-rvb-open');
  });
});
