import { describe, expect, it, beforeEach } from 'vitest';
import '../../src/utils.ts';
import { loadClassic } from '../helpers/load-classic.js';

// +/- values en devise du compte (js/features/pnl-ccy.ts)
const PU = globalThis.PU;
const FX_RATES = { EUR: 1, USD: 1.08, GBP: 1.16, CHF: 0.94, JPY: 163 };
function memoryStorage() { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; }
let hist, renders, listeners;
const load = () => loadClassic('js/features/pnl-ccy.ts', {
  globals: {
    PU, FX_RATES, S: { screen: 'account', currency: 'EUR' }, localStorage: memoryStorage(), esc: s => String(s),
    getHistorySeries: id => hist[id] || null, saveHistory: (id, s, c) => { hist[id] = { series: s, currency: c }; },
    _fetchYahooHistory: async () => [{ d: '2020-01-01', c: 1.2 }, { d: '2026-12-15', c: 1.08 }], renderScreen: s => renders.push(s), dbgLog() {},
    pctClass: v => (v >= 0 ? 't-gain' : 't-loss'), fmtPct: v => `${v.toFixed(2)} %`, maskedNative: (v, c) => `${v.toFixed(2)} ${c}`,
    document: { addEventListener: (t, fn) => listeners.push(fn) },
  },
  exports: ['pnlInCcy', 'pnlFxRateOn', 'pnlView', 'pnlSetView', 'pnlOfHolding', 'pnlAccountPct', 'pnlRowPctHTML', 'pnlStockHTML', 'pnlForeign'],
});
const usd = (txs, price = 120) => {
  const h = { id: 'h', ticker: 'AAPL', type: 'Action', currency: 'USD', currentPrice: price, quantity: 0, transactions: txs };
  PU.recalcHolding(h, FX_RATES, 'EUR');
  return h;
};

describe('calcul en devise du compte', () => {
  beforeEach(() => { hist = {}; renders = []; listeners = []; });
  it('achat converti au taux de son jour ; effet du titre et effet de change', () => {
    const F = load();
    // 10 AAPL à 100 $ quand 1 € = 1,25 $ (coût 800 €) ; aujourd'hui 120 $ et 1 € = 1,08 $
    const rate = (from, to) => (from === 'USD' && to === 'EUR' ? 1 / 1.25 : null);
    const r = F.pnlInCcy(usd([{ date: '2024-01-02', type: 'BUY', qty: 10, price: 100 }]), 'EUR', rate, 1 / 1.08);
    expect(r.cost).toBeCloseTo(800, 8);
    expect(r.value).toBeCloseTo(1200 / 1.08, 8);
    expect(r.pnl).toBeCloseTo(1200 / 1.08 - 800, 8);
    expect(r.asset).toBeCloseTo(200 / 1.08, 8);
    expect(r.fx).toBeCloseTo(1000 / 1.08 - 800, 8);   // la baisse du dollar coûte
    expect(r.pru).toBeCloseTo(80, 8);
    expect(r.approx).toBe(false);
  });
  it('vente : le coût restant est réduit au prorata (prix moyen)', () => {
    const F = load();
    const rate = (f, t, d) => (d < '2025-01-01' ? 0.8 : 0.9);
    const r = F.pnlInCcy(usd([{ date: '2024-01-02', type: 'BUY', qty: 10, price: 100 }, { date: '2025-02-02', type: 'BUY', qty: 10, price: 100 }, { date: '2025-06-01', type: 'SELL', qty: 5, price: 110 }]), 'EUR', rate, 0.9);
    expect(r.qty).toBe(15);
    expect(r.cost).toBeCloseTo((800 + 900) * 15 / 20, 8);
  });
  it('montant réellement débité dans la devise du compte : utilisé tel quel ; frais compris', () => {
    const F = load();
    const r = F.pnlInCcy(usd([{ date: '2024-01-02', type: 'BUY', qty: 10, price: 100, fee: 5, settle: { ccy: 'EUR', amount: 812 } }]), 'EUR', () => 0.8, 0.9);
    expect(r.cost).toBe(812);
    const r2 = F.pnlInCcy(usd([{ date: '2024-01-02', type: 'BUY', qty: 10, price: 100, fee: 5 }]), 'EUR', () => 0.8, 0.9);
    expect(r2.cost).toBeCloseTo(1005 * 0.8, 8);
  });
  it('sans historique de change : taux du jour, signalé approximatif', () => {
    const F = load();
    const r = F.pnlInCcy(usd([{ date: '2024-01-02', type: 'BUY', qty: 10, price: 100 }]), 'EUR', () => null, 0.9);
    expect(r.approx).toBe(true);
    expect(r.cost).toBeCloseTo(900, 8);
    expect(r.fx).toBeCloseTo(0, 8);
  });
  it('taux historiques lus dans FX:EUR{devise} (dernier cours connu à la date)', () => {
    hist['FX:EURUSD'] = { series: [{ d: '2024-01-01', c: 1.25 }, { d: '2024-06-01', c: 1.1 }] };
    hist['FX:EURCHF'] = { series: [{ d: '2024-01-01', c: 0.95 }, { d: '2024-06-01', c: 0.97 }] };
    const F = load();
    expect(F.pnlFxRateOn('USD', 'EUR', '2024-03-01')).toBeCloseTo(0.8, 10);
    expect(F.pnlFxRateOn('USD', 'CHF', '2024-07-01')).toBeCloseTo(0.97 / 1.1, 10);
    expect(F.pnlFxRateOn('USD', 'EUR', '2023-12-01')).toBeNull();
    expect(F.pnlFxRateOn('GBP', 'EUR', '2024-03-01')).toBeNull();
  });
});

describe('affichage et bascule', () => {
  beforeEach(() => { hist = { 'FX:EURUSD': { series: [{ d: '2020-01-01', c: 1.25 }, { d: '2026-12-15', c: 1.08 }] } }; renders = []; listeners = []; });
  const acc = h => ({ id: 'a', currency: 'EUR', holdings: [h] });
  it('vue par défaut : devise du titre (rien ne change)', () => {
    const F = load(), h = usd([{ date: '2024-01-02', type: 'BUY', qty: 10, price: 100 }]);
    expect(F.pnlView()).toBe('asset');
    expect(F.pnlRowPctHTML(acc(h), h)).toContain(`${h.pnlPct.toFixed(2)} %`);
    expect(F.pnlAccountPct(acc(h))).toBeNull();
    expect(F.pnlStockHTML(acc(h), h)).toContain('data-pnlview="account"');
    expect(F.pnlStockHTML(acc(h), h)).not.toContain('dont change');
  });
  it('vue devise du compte : ligne, fiche et liste en euros, change compris ; bascule mémorisée', () => {
    const F = load(), h = usd([{ date: '2024-01-02', type: 'BUY', qty: 10, price: 100 }]);
    F.pnlSetView('account');
    expect(F.pnlView()).toBe('account');
    const exp = (1200 / 1.08 / 800 - 1) * 100;
    expect(F.pnlRowPctHTML(acc(h), h)).toContain(`${exp.toFixed(2)} %`);
    expect(F.pnlAccountPct(acc(h))).toBeCloseTo(exp, 8);
    const card = F.pnlStockHTML(acc(h), h);
    expect(card).toContain('dont change');
    expect(card).toContain('PRU (EUR)');
  });
  it('même devise que le compte : pas de bascule ni de conversion', () => {
    const F = load(), h = { ...usd([{ date: '2024-01-02', type: 'BUY', qty: 1, price: 10 }]), currency: 'EUR' };
    expect(F.pnlForeign(acc(h), h)).toBe(false);
    expect(F.pnlStockHTML(acc(h), h)).toBe('');
  });
  it('historique de change manquant : chargé une fois puis l\'écran redessiné', async () => {
    hist = {};
    const F = load(), h = usd([{ date: '2024-01-02', type: 'BUY', qty: 10, price: 100 }]);
    F.pnlSetView('account');
    F.pnlOfHolding(acc(h), h);
    F.pnlOfHolding(acc(h), h);
    await new Promise(r => setTimeout(r, 0));
    expect(hist['FX:EURUSD'].series).toHaveLength(2);
    expect(renders).toEqual(['account']);
  });
  it('clic sur la bascule : vue enregistrée et écran redessiné', () => {
    const F = load();
    const btn = { dataset: { pnlview: 'account' } };
    listeners.forEach(fn => fn({ target: { closest: () => btn } }));
    expect(F.pnlView()).toBe('account');
    expect(renders).toEqual(['account']);
  });
});
