import { describe, it, expect, vi } from 'vitest';
import { runInNewContext } from 'node:vm';
import { fileURLToPath } from 'node:url';
import { readClassicScript } from '../../scripts/read-classic-script.js';
import '../../src/utils.ts';
import { loadClassic } from '../helpers/load-classic.js';

// Réseau de js/services/prices.ts : taux de change, rafraîchissement en masse (fetchLivePrices), cours d'un titre,
// résolution ticker/ISIN en ligne, historiques. `fetch` est simulé : aucun appel réseau réel.
// Les vraies tables (securities.ts) et les vrais calculs (utils.ts) sont utilisés ; seul le réseau et la persistance sont faux.

const PU = globalThis.PU;
const DB = loadClassic('js/data/securities.ts', { exports: ['SECURITIES_DB', 'YAHOO_MAP', 'CG_IDS', 'yahooSymbolFor', 'cgIdFor'] });

const ok = json => ({ ok: true, status: 200, json: async () => json });
const ko = status => ({ ok: false, status, json: async () => ({}) });
const nowSec = () => Math.floor(Date.now() / 1000);
const yq = (symbol, price, extra = {}) => ({ symbol, regularMarketPrice: price, regularMarketTime: nowSec() - 60, ...extra });
const quotes = (...qs) => ok({ quoteResponse: { result: qs } });

const tx = (date, type, qty, price) => ({ date, type, qty, price });
const hold = (ticker, o = {}) => ({
  id: 'h-' + ticker, ticker, name: ticker, type: 'Action', currency: 'EUR', currentPrice: 100, quantity: 0,
  transactions: [tx('2024-01-01', 'BUY', 10, 100)], ...o,
});
const account = (holdings, o = {}) => ({ id: 'a1', name: 'PEA', currency: 'EUR', cashflows: [], holdings, ...o });

/**
 * @param route  (url) => réponse simulée (ok()/ko()), ou lève pour simuler une panne réseau
 */
function make({ accounts = [], watchlist = [], fmpApiKey, route = () => ko(500), isDemo = false, extra = {} } = {}) {
  const S = { currency: 'EUR', isDemo, accounts, watchlist, fmpApiKey };
  const FX_RATES = { EUR: 1, USD: 1.08, GBP: 1.16, CHF: 1.05, JPY: 163 };
  const urls = [];
  const fetch = vi.fn(async url => { urls.push(String(url)); return route(String(url)); });
  const toasts = [];
  const spies = {
    saveFxRates: vi.fn(), savePrices: vi.fn(), snapshotWealth: vi.fn(), refreshMain: vi.fn(),
    renderScreen: vi.fn(), saveHistory: vi.fn(), saveAccounts: vi.fn(),
  };
  const globals = {
    S, FX_RATES, fetch, ...DB, ...spies,
    CG_VS: 'usd,eur,chf,gbp,jpy',   // js/features/symbols.ts : devises demandées à CoinGecko
    dbgLog() {}, toast: m => toasts.push(m),
    toRefCcy: (a, c) => PU.toRefCcy(a, c, FX_RATES, S.currency),
    accTotal: a => PU.accTotal(a, FX_RATES, S.currency),
    recalcHolding: h => PU.recalcHolding(h, FX_RATES, S.currency),
    fmtNative: (v, c) => `${v} ${c}`,
    _dayKey: d => PU.dayKey(d),
    loadPrices: () => null,
    linkedSyncAll: async () => ({ synced: 0, failed: 0 }),
    requestAnimationFrame() {},
    document: { querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, addEventListener() {} },
    ...extra,
  };
  const m = loadClassic('js/services/prices.ts', {
    globals,
    exports: ['fetchLivePrices', 'fetchFxRates', 'fetchTickerPrice', 'fetchWatchPrice', 'resolveTickerOnline', 'resolveIsinOnline',
      '_fetchYahooHistory', '_fetchCryptoHistory', 'fetchTickerHistory', 'fetchWatchHistory'],
  });
  return { S, FX_RATES, urls, fetch, toasts, ...spies, ...m };
}

// ═══════════════════════════════════════════════
describe('fetchFxRates', () => {
  const fxRoute = url => url.includes('EURUSD=X')
    ? quotes(yq('EURUSD=X', 1.25), yq('EURGBP=X', 0.8), yq('EURCHF=X', 0), { symbol: 'AUTRE', regularMarketPrice: 3 })
    : ko(500);

  it('met à jour FX_RATES, mémorise les taux et recalcule valueRef / pnlRef des titres', async () => {
    const h = hold('AAPL', { currency: 'USD', currentPrice: 200 });
    const a = account([h]);
    const t = make({ accounts: [a], route: fxRoute });
    PU.recalcHolding(h, t.FX_RATES, 'EUR');
    const before = h.valueRef;
    await t.fetchFxRates();
    expect(t.FX_RATES.USD).toBe(1.25);
    expect(t.FX_RATES.GBP).toBe(0.8);
    expect(t.saveFxRates).toHaveBeenCalledTimes(1);
    expect(h.valueRef).toBeCloseTo(h.value / 1.25, 2);   // 10 × 200 USD → 1 600 € au nouveau taux
    expect(h.valueRef).not.toBe(before);
    expect(a.value).toBeCloseTo(h.valueRef, 2);
  });

  it('ignore les cotations sans prix (0) et les symboles qui ne sont pas des paires EURxxx=X', async () => {
    const t = make({ route: fxRoute });
    await t.fetchFxRates();
    expect(t.FX_RATES.CHF).toBe(1.05);
    expect(t.FX_RATES.AUTRE).toBeUndefined();
  });

  it('demandez aussi les devises réellement utilisées (CAD d\'un titre résolu en ligne)', async () => {
    const t = make({ accounts: [account([hold('ZZCAD', { currency: 'CAD' })])], route: fxRoute });
    await t.fetchFxRates();
    expect(decodeURIComponent(t.urls[0])).toContain('EURCAD=X');
  });

  it('réponse HTTP en erreur : aucun taux modifié, rien de sauvegardé', async () => {
    const t = make({ route: () => ko(502) });
    await t.fetchFxRates();
    expect(t.FX_RATES.USD).toBe(1.08);
    expect(t.saveFxRates).not.toHaveBeenCalled();
  });

  it('panne réseau : pas d\'exception, taux inchangés', async () => {
    const t = make({ route: () => { throw new Error('offline'); } });
    await expect(t.fetchFxRates()).resolves.toBeUndefined();
    expect(t.FX_RATES.USD).toBe(1.08);
    expect(t.saveFxRates).not.toHaveBeenCalled();
  });

  it('réponse sans résultat exploitable : taux inchangés', async () => {
    const t = make({ route: () => quotes() });
    await t.fetchFxRates();
    expect(t.saveFxRates).not.toHaveBeenCalled();
  });
});

// ═══════════════════════════════════════════════
describe('fetchLivePrices : actions / ETF via le proxy Yahoo', () => {
  it('sans position, sans suivi, sans compte lié : aucun appel réseau', async () => {
    const t = make({ accounts: [account([])] });
    await t.fetchLivePrices();
    expect(t.fetch).not.toHaveBeenCalled();
    expect(t.toasts).toEqual([]);
  });

  it('met à jour le cours, la valeur et la date de cotation d\'un titre (MC → MC.PA)', async () => {
    const h = hold('MC');
    const a = account([h]);
    const t = make({ accounts: [a], route: u => (u.includes('symbols=') && !u.includes('EUR') ? quotes(yq('MC.PA', 120)) : quotes()) });
    await t.fetchLivePrices();
    expect(t.urls.some(u => u.includes('symbols=MC.PA'))).toBe(true);   // symbole Yahoo, pas le ticker de l'appli
    expect(h.currentPrice).toBe(120);
    expect(h.value).toBe(1200);
    expect(h.priceAt).toBeTypeOf('number');
    expect(h.quoteAt).toBeGreaterThan(Date.now() - 5 * 60 * 1000);
    expect(a.value).toBe(1200);
    expect(t.savePrices).toHaveBeenCalledWith({ MC: 120 });
    expect(t.snapshotWealth).toHaveBeenCalledTimes(1);
    expect(t.refreshMain).toHaveBeenCalledTimes(1);
    expect(t.toasts.at(-1)).toBe('1 cours mis à jour ✓');
  });

  it('plusieurs positions du même ticker (deux comptes) : toutes mises à jour, une seule requête par symbole', async () => {
    const h1 = hold('MC'), h2 = hold('MC', { id: 'h2' });
    const t = make({ accounts: [account([h1]), account([h2], { id: 'a2' })], route: u => (u.includes('MC.PA') ? quotes(yq('MC.PA', 130)) : quotes()) });
    await t.fetchLivePrices();
    expect([h1.currentPrice, h2.currentPrice]).toEqual([130, 130]);
    const call = t.urls.find(u => u.includes('MC.PA'));
    expect(call.match(/MC\.PA/g)).toHaveLength(1);
  });

  it('symbole Yahoo propre au titre (h.yahooSymbol, ex. ISIN résolu) : demandé tel quel, et la réponse retrouve bien le titre', async () => {
    // régression v1.11.92 : sans yahooRev étendu aux h.yahooSymbol, le cours de VWCE.DE n'atteignait jamais le titre « VWCE »
    const h = hold('VWCE', { type: 'ETF', yahooSymbol: 'VWCE.DE' });
    const t = make({ accounts: [account([h])], route: u => (u.includes('VWCE.DE') ? quotes(yq('VWCE.DE', 110, { currency: 'EUR' })) : quotes()) });
    await t.fetchLivePrices();
    expect(t.urls.some(u => u.includes('VWCE.DE'))).toBe(true);
    expect(h.currentPrice).toBe(110);
  });

  it('symbole choisi par l\'utilisateur (symbolUser) : prioritaire pour toutes les positions du ticker', async () => {
    const h = hold('MC');
    const symbolUser = t => (t === 'MC' ? { yahoo: 'MC.MI' } : null);
    const t = make({ accounts: [account([h])], extra: { symbolUser, yahooSymbolFor: (tk, o) => symbolUser(tk)?.yahoo || o || DB.YAHOO_MAP[tk] || tk },
      route: u => (u.includes('MC.MI') ? quotes(yq('MC.MI', 99)) : quotes()) });
    await t.fetchLivePrices();
    expect(h.currentPrice).toBe(99);
  });

  it('cours saisi à la main ou compte synchronisé : jamais demandé ni écrasé', async () => {
    const manual = hold('MC', { manualPrice: true, currentPrice: 77 });
    const synced = hold('TTE', { sync: { id: 'x' }, currentPrice: 55 });
    const t = make({ accounts: [account([manual, synced])], route: () => quotes(yq('MC.PA', 120), yq('TTE.PA', 60)) });
    await t.fetchLivePrices();
    expect(manual.currentPrice).toBe(77);
    expect(synced.currentPrice).toBe(55);
    expect(t.urls.some(u => u.includes('MC.PA') || u.includes('TTE.PA'))).toBe(false);
  });

  it('titre hors base : la devise renvoyée par Yahoo fait foi ; titre connu : sa devise est conservée', async () => {
    const inconnu = hold('ZZCAD', { currency: 'EUR' });
    const connu = hold('AAPL', { currency: 'USD' });
    const t = make({ accounts: [account([inconnu, connu])], route: () => quotes(yq('ZZCAD', 80, { currency: 'cad' }), yq('AAPL', 190, { currency: 'EUR' })) });
    await t.fetchLivePrices();
    expect(inconnu.currency).toBe('CAD');
    expect(connu.currency).toBe('USD');
  });

  it('met à jour la watchlist (prix et variation) même sans position', async () => {
    const w = { ticker: 'MC', price: 1, change1d: 0.5 };
    const t = make({ watchlist: [w], route: () => quotes(yq('MC.PA', 125, { regularMarketChangePercent: -1.2 })) });
    await t.fetchLivePrices();
    expect(w.price).toBe(125);
    expect(w.change1d).toBe(-1.2);
  });

  it('proxy en panne sans clé FMP : toast d\'erreur, aucun cours modifié', async () => {
    const h = hold('MC');
    const t = make({ accounts: [account([h])], route: () => ko(500) });
    await t.fetchLivePrices();
    expect(h.currentPrice).toBe(100);
    expect(t.toasts.at(-1)).toBe('Erreur : Proxy Yahoo Finance');
    expect(t.savePrices).not.toHaveBeenCalled();
  });

  it('proxy en panne + clé FMP : bascule sur FMP', async () => {
    const h = hold('MC');
    const t = make({ accounts: [account([h])], fmpApiKey: 'K&Y', route: u => (u.includes('financialmodelingprep') ? ok([{ symbol: 'MC.PA', price: '140.5' }]) : ko(500)) });
    await t.fetchLivePrices();
    const fmp = t.urls.find(u => u.includes('financialmodelingprep'));
    expect(fmp).toContain('apikey=K%26Y');   // clé échappée dans l'URL
    expect(h.currentPrice).toBe(140.5);
  });

  it('le proxy répond mais sans cours exploitable : FMP est tenté aussi', async () => {
    const t = make({ accounts: [account([hold('MC')])], fmpApiKey: 'k', route: u => (u.includes('financialmodelingprep') ? ok([]) : quotes()) });
    await t.fetchLivePrices();
    expect(t.urls.some(u => u.includes('financialmodelingprep'))).toBe(true);
  });

  it('cours partiel : « (1/2) » et invitation à rafraîchir', async () => {
    const a = hold('MC'), b = hold('TTE');
    const t = make({ accounts: [account([a, b])], route: () => quotes(yq('MC.PA', 120)) });
    await t.fetchLivePrices();
    expect(t.toasts.at(-1)).toContain('(1/2)');
    expect(t.toasts.at(-1)).toContain('rafraîchir pour la suite');
    expect(b.currentPrice).toBe(100);
  });

  it('rien d\'exploitable (proxy OK, aucune cotation) : « Erreur » (jamais « 0 cours mis à jour »)', async () => {
    const t = make({ accounts: [account([hold('MC')])], route: () => quotes() });
    await t.fetchLivePrices();
    expect(t.toasts.at(-1)).toMatch(/^Erreur/);
  });
});

describe('fetchLivePrices : cryptos (CoinGecko)', () => {
  const cg = (id, usd, extra = {}) => ok({ [id]: { usd, last_updated_at: nowSec() - 30, ...extra } });

  it('cours d\'une crypto détenue, en USD, par identifiant CoinGecko', async () => {
    const h = hold('BTC', { type: 'Crypto', currency: 'USD', transactions: [tx('2024-01-01', 'BUY', 0.5, 40000)] });
    const t = make({ accounts: [account([h])], route: u => (u.includes('coingecko') ? cg('bitcoin', 60000) : ko(500)) });
    await t.fetchLivePrices();
    expect(t.urls.some(u => u.includes('ids=bitcoin'))).toBe(true);
    expect(h.currentPrice).toBe(60000);
    expect(h.value).toBe(30000);
    expect(t.urls.some(u => u.includes('symbols=BTC'))).toBe(false);   // jamais envoyée à Yahoo
  });

  it('crypto simplement suivie (watchlist) : rafraîchie aussi, avec sa variation 24 h', async () => {
    const w = { ticker: 'ETH', price: 1, change1d: 0 };
    const t = make({ watchlist: [w], route: u => (u.includes('coingecko') ? cg('ethereum', 3000, { usd_24h_change: 2.5 }) : quotes()) });
    await t.fetchLivePrices();
    expect(w.price).toBe(3000);
    expect(w.change1d).toBe(2.5);
  });

  it('crypto détenue en EUR : reçoit le cours EUR de CoinGecko (plus le cours USD), mémorisé par devise', async () => {
    const h = hold('BTC', { type: 'Crypto', currency: 'EUR', transactions: [tx('2024-01-01', 'BUY', 0.5, 40000)] });
    const t = make({ accounts: [account([h])], route: u => (u.includes('coingecko') ? cg('bitcoin', 60000, { eur: 55000 }) : ko(500)) });
    await t.fetchLivePrices();
    expect(h.currentPrice).toBe(55000);
    expect(t.urls.find(u => u.includes('coingecko'))).toContain('vs_currencies=usd,eur,chf,gbp,jpy');
    const saved = t.savePrices.mock.calls.at(-1)[0];
    expect(saved['BTC@EUR']).toBe(55000);
    expect(saved.BTC).toBe(60000);   // cours USD d'origine conservé pour les anciennes lectures
  });

  it("devise absente de la réponse CoinGecko : cours USD converti avec les taux de l'app", async () => {
    const h = hold('BTC', { type: 'Crypto', currency: 'EUR', transactions: [tx('2024-01-01', 'BUY', 1, 40000)] });
    const t = make({ accounts: [account([h])], route: u => (u.includes('coingecko') ? cg('bitcoin', 54000) : ko(500)) });
    await t.fetchLivePrices();
    expect(h.currentPrice).toBeCloseTo(54000 / 1.08, 6);
  });

  it('deux positions du même ticker en devises différentes : chacune son cours', async () => {
    const eur = hold('BTC', { id: 'e', type: 'Crypto', currency: 'EUR' }), usd = hold('BTC', { id: 'u', type: 'Crypto', currency: 'USD' });
    const t = make({ accounts: [account([eur, usd])], route: u => (u.includes('coingecko') ? cg('bitcoin', 60000, { eur: 55000 }) : ko(500)) });
    await t.fetchLivePrices();
    expect([eur.currentPrice, usd.currentPrice]).toEqual([55000, 60000]);
  });

  it('crypto suivie en EUR : cours et variation 24 h dans cette devise, variation USD en repli', async () => {
    const w = { ticker: 'ETH', price: 1, change1d: 0, currency: 'EUR' };
    const t = make({ watchlist: [w], route: u => (u.includes('coingecko') ? cg('ethereum', 3000, { eur: 2800, eur_24h_change: 1.5, usd_24h_change: 2.5 }) : quotes()) });
    await t.fetchLivePrices();
    expect([w.price, w.change1d]).toEqual([2800, 1.5]);
    const w2 = { ticker: 'ETH', price: 1, change1d: 0, currency: 'EUR' };
    const t2 = make({ watchlist: [w2], route: u => (u.includes('coingecko') ? cg('ethereum', 3000, { eur: 2800, usd_24h_change: 2.5 }) : quotes()) });
    await t2.fetchLivePrices();
    expect(w2.change1d).toBe(2.5);
  });

  it('CoinGecko en erreur : l\'erreur est signalée mais les cours Yahoo restent appliqués', async () => {
    const stock = hold('MC');
    const btc = hold('BTC', { type: 'Crypto', currency: 'USD' });
    const t = make({ accounts: [account([stock, btc])], route: u => (u.includes('coingecko') ? ko(429) : quotes(yq('MC.PA', 120))) });
    await t.fetchLivePrices();
    expect(stock.currentPrice).toBe(120);
    expect(btc.currentPrice).toBe(100);
    expect(t.toasts.at(-1)).toContain('⚠ CoinGecko');
  });
});

describe('fetchLivePrices : robustesse', () => {
  it('expose le rafraîchissement aux autres scripts classiques via window', () => {
    const page = {};
    page.window = page;
    const source = readClassicScript(fileURLToPath(new URL('../../src/js/services/prices.ts', import.meta.url)));
    runInNewContext(source, page);
    expect(page.fetchLivePrices).toBeTypeOf('function');
  });

  it('un seul rafraîchissement à la fois (pas de double requête si on retape le bouton)', async () => {
    const t = make({ accounts: [account([hold('MC')])], route: () => quotes(yq('MC.PA', 120)) });
    await Promise.all([t.fetchLivePrices(), t.fetchLivePrices()]);
    const proxyCalls = t.urls.filter(u => u.includes('MC.PA')).length;
    expect(proxyCalls).toBe(1);
  });

  it('si le rendu lève une exception, le verrou est relâché (le refresh suivant fonctionne)', async () => {
    // régression : _fetching restait à true et tous les refresh suivants sortaient silencieusement
    const t = make({ accounts: [account([hold('MC')])], route: () => quotes(yq('MC.PA', 120)) });
    t.refreshMain.mockImplementationOnce(() => { throw new Error('rendu cassé'); });
    await expect(t.fetchLivePrices()).rejects.toThrow('rendu cassé');
    await t.fetchLivePrices();
    expect(t.toasts.at(-1)).toContain('cours mis à jour');
  });

  it('compte lié synchronisé : mentionné dans le toast même sans cours Yahoo', async () => {
    const t = make({ accounts: [account([], { sync: { id: 'etoro' } })], extra: { linkedSyncAll: async () => ({ synced: 1, failed: 0 }) }, route: () => quotes() });
    await t.fetchLivePrices();
    expect(t.toasts.at(-1)).toBe('1 compte lié synchronisé ✓');
  });

  it('compte lié en échec : signalé dans le toast', async () => {
    const t = make({ accounts: [account([hold('MC')], { sync: {} })], extra: { linkedSyncAll: async () => ({ synced: 0, failed: 2 }) }, route: () => quotes(yq('MC.PA', 120)) });
    await t.fetchLivePrices();
    expect(t.toasts.at(-1)).toContain('2 comptes liés');
  });
});

// ═══════════════════════════════════════════════
describe('fetchTickerPrice (un titre)', () => {
  it('met à jour le titre, mémorise le cours et réaffiche l\'écran', async () => {
    const h = hold('MC');
    const a = account([h]);
    const t = make({ accounts: [a], extra: { loadPrices: () => ({ prices: { OTHER: 1 } }) }, route: () => quotes(yq('MC.PA', 123)) });
    await t.fetchTickerPrice('MC', 'a1', h.id);
    expect(h.currentPrice).toBe(123);
    expect(a.value).toBe(1230);
    expect(t.savePrices).toHaveBeenCalledWith({ OTHER: 1, MC: 123 });
    expect(t.renderScreen).toHaveBeenCalledWith('stock');
    expect(t.toasts.at(-1)).toBe('MC · 123 EUR ✓');
  });

  it('cours saisi à la main : refus explicite, aucune requête', async () => {
    const h = hold('MC', { manualPrice: true });
    const t = make({ accounts: [account([h])], route: () => quotes(yq('MC.PA', 123)) });
    await t.fetchTickerPrice('MC', 'a1', h.id);
    expect(t.fetch).not.toHaveBeenCalled();
    expect(t.toasts.at(-1)).toContain('saisi à la main');
    expect(h.currentPrice).toBe(100);
  });

  it('aucun cours renvoyé : « Cours introuvable », titre inchangé', async () => {
    const h = hold('MC');
    const t = make({ accounts: [account([h])], route: () => quotes() });
    await t.fetchTickerPrice('MC', 'a1', h.id);
    expect(t.toasts.at(-1)).toBe('Cours introuvable');
    expect(h.currentPrice).toBe(100);
  });

  it('crypto : passez par CoinGecko, jamais par le proxy Yahoo', async () => {
    const h = hold('BTC', { type: 'Crypto', currency: 'USD' });
    const t = make({ accounts: [account([h])], route: u => (u.includes('coingecko') ? ok({ bitcoin: { usd: 61000 } }) : ko(500)) });
    await t.fetchTickerPrice('BTC', 'a1', h.id);
    expect(h.currentPrice).toBe(61000);
    expect(t.urls.every(u => u.includes('coingecko'))).toBe(true);
  });

  it('crypto en EUR : cours EUR, mémorisé sous « BTC@EUR » (un cours par devise)', async () => {
    const h = hold('BTC', { type: 'Crypto', currency: 'EUR' });
    const t = make({ accounts: [account([h])], route: u => (u.includes('coingecko') ? ok({ bitcoin: { usd: 61000, eur: 56000 } }) : ko(500)),
      extra: { loadPrices: () => ({ prices: {} }) } });
    await t.fetchTickerPrice('BTC', 'a1', h.id);
    expect(h.currentPrice).toBe(56000);
    expect(t.savePrices).toHaveBeenCalledWith({ 'BTC@EUR': 56000 });
  });

  it('proxy muet + clé FMP : le cours FMP est utilisé, sans date de cotation', async () => {
    const h = hold('MC');
    const t = make({ accounts: [account([h])], fmpApiKey: 'k', route: u => (u.includes('financialmodelingprep') ? ok([{ price: 150, changesPercentage: '1.5' }]) : ko(503)) });
    await t.fetchTickerPrice('MC', 'a1', h.id);
    expect(h.currentPrice).toBe(150);
    expect(h.quoteAt).toBeNull();
  });
});

describe('fetchWatchPrice (titre suivi)', () => {
  it('met à jour prix et variation du titre suivi', async () => {
    const w = { ticker: 'MC', price: 1, change1d: 0 };
    const t = make({ watchlist: [w], route: () => quotes(yq('MC.PA', 128, { regularMarketChangePercent: 0.7 })) });
    await t.fetchWatchPrice('MC');
    expect(w.price).toBe(128);
    expect(w.change1d).toBe(0.7);
    expect(t.saveAccounts).toHaveBeenCalled();
    expect(t.renderScreen).toHaveBeenCalledWith('watchstock');
  });
  it('échec : « Cours introuvable », rien de modifié', async () => {
    const w = { ticker: 'MC', price: 1, change1d: 0 };
    const t = make({ watchlist: [w], route: () => ko(500) });
    await t.fetchWatchPrice('MC');
    expect(w.price).toBe(1);
    expect(t.toasts.at(-1)).toBe('Cours introuvable');
  });
});

// ═══════════════════════════════════════════════
describe('resolveTickerOnline', () => {
  it('ETF / crypto / action reconnus, devise en majuscules, nom long prioritaire', async () => {
    const t = make({ route: u => (u.includes('ZZETF') ? quotes(yq('ZZETF', 50, { quoteType: 'etf', currency: 'gbp', longName: 'Long', shortName: 'Short' }))
      : u.includes('ZZC') ? quotes(yq('ZZC', 1, { quoteType: 'CRYPTOCURRENCY', currency: 'USD' })) : quotes(yq('ZZA', 5, { shortName: 'Court' }))) });
    expect(await t.resolveTickerOnline('ZZETF')).toEqual({ name: 'Long', currency: 'GBP', type: 'ETF', price: 50 });
    expect((await t.resolveTickerOnline('ZZC')).type).toBe('Crypto');
    expect(await t.resolveTickerOnline('ZZA')).toEqual({ name: 'Court', currency: 'EUR', type: 'Action', price: 5 });
  });
  it('mis en cache pour la session (un seul appel réseau)', async () => {
    const t = make({ route: () => quotes(yq('ZZA', 5)) });
    await t.resolveTickerOnline('ZZA');
    await t.resolveTickerOnline('ZZA');
    expect(t.fetch).toHaveBeenCalledTimes(1);
  });
  it('null sans appel pour un ticker vide ou déjà dans la base', async () => {
    const t = make();
    expect(await t.resolveTickerOnline('')).toBeNull();
    expect(await t.resolveTickerOnline('AAPL')).toBeNull();
    expect(t.fetch).not.toHaveBeenCalled();
  });
  it('null si HTTP en erreur, réponse vide ou panne réseau (jamais d\'exception)', async () => {
    expect(await make({ route: () => ko(500) }).resolveTickerOnline('ZZ1')).toBeNull();
    expect(await make({ route: () => quotes() }).resolveTickerOnline('ZZ2')).toBeNull();
    expect(await make({ route: () => { throw new Error('x'); } }).resolveTickerOnline('ZZ3')).toBeNull();
  });
});

describe('resolveIsinOnline', () => {
  const search = (symbol, type = 'ETF', names = {}) => ok({ quotes: [{ symbol, quoteType: type, ...names }] });
  const route = (searchResp, quoteResp) => u => (u.includes('?search=') ? searchResp : quoteResp);

  it('ISIN → ticker court + symbole Yahoo complet à part, devise et nom affinés par la cotation', async () => {
    const t = make({ route: route(search('VWCE.DE', 'ETF', { longname: 'Vanguard FTSE All-World' }), quotes(yq('VWCE.DE', 120, { currency: 'eur', longName: 'Vanguard All-World UCITS' }))) });
    expect(await t.resolveIsinOnline('IE00BK5BQT80')).toEqual({ ticker: 'VWCE', yahooSymbol: 'VWCE.DE', name: 'Vanguard All-World UCITS', currency: 'EUR', type: 'ETF' });
  });
  it('symbole sans suffixe : pas de yahooSymbol séparé', async () => {
    const t = make({ route: route(search('QQQ', 'ETF'), quotes(yq('QQQ', 400, { currency: 'USD' }))) });
    const r = await t.resolveIsinOnline('US46090E1038');
    expect(r.ticker).toBe('QQQ');
    expect(r.yahooSymbol).toBeUndefined();
    expect(r.currency).toBe('USD');
  });
  it('action → type « Action » ; la 2e étape en échec garde les valeurs de la recherche (EUR)', async () => {
    const t = make({ route: route(search('ABC.PA', 'EQUITY', { shortname: 'Abc' }), ko(500)) });
    expect(await t.resolveIsinOnline('FR0000000001')).toMatchObject({ ticker: 'ABC', type: 'Action', name: 'Abc', currency: 'EUR' });
  });
  it('ignore les résultats qui ne sont ni action ni ETF (fonds, indices…) → null', async () => {
    const t = make({ route: route(search('XYZ', 'MUTUALFUND'), quotes()) });
    expect(await t.resolveIsinOnline('FR0000000002')).toBeNull();
  });
  it('null si la recherche échoue ; résultat mis en cache sinon', async () => {
    expect(await make({ route: () => ko(400) }).resolveIsinOnline('FR0000000003')).toBeNull();
    const t = make({ route: route(search('QQQ'), quotes(yq('QQQ', 1))) });
    await t.resolveIsinOnline('FR0000000004');
    const n = t.fetch.mock.calls.length;
    await t.resolveIsinOnline('FR0000000004');
    expect(t.fetch.mock.calls.length).toBe(n);
  });
});

// ═══════════════════════════════════════════════
describe('historiques (Yahoo / CoinGecko)', () => {
  const ts = (iso) => Math.floor(new Date(iso + 'T12:00:00').getTime() / 1000);

  it('_fetchYahooHistory : série ascendante [{d, c}], valeurs nulles ignorées, clôturez ajustée prioritaire', async () => {
    const chart = { chart: { result: [{ timestamp: [ts('2024-03-02'), ts('2024-03-01'), ts('2024-03-03')],
      indicators: { adjclose: [{ adjclose: [12.123456, 10, null] }], quote: [{ close: [99, 99, 99] }] } }] } };
    const t = make({ route: () => ok(chart) });
    expect(await t._fetchYahooHistory('MC.PA', '2y')).toEqual([{ d: '2024-03-01', c: 10 }, { d: '2024-03-02', c: 12.1235 }]);
    expect(t.urls[0]).toContain('chart=MC.PA&range=2y&interval=1d');
  });
  it('_fetchYahooHistory : retombe sur « close » sans adjclose ; null si structure absente ou HTTP en erreur', async () => {
    const chart = { chart: { result: [{ timestamp: [ts('2024-03-01')], indicators: { quote: [{ close: [5] }] } }] } };
    expect(await make({ route: () => ok(chart) })._fetchYahooHistory('X')).toEqual([{ d: '2024-03-01', c: 5 }]);
    expect(await make({ route: () => ok({ chart: { result: [{}] } }) })._fetchYahooHistory('X')).toBeNull();
    expect(await make({ route: () => ko(500) })._fetchYahooHistory('X')).toBeNull();
  });
  it('_fetchCryptoHistory : durée plafonnée à 365 jours (limite CoinGecko), prix arrondis à 6 décimales', async () => {
    const t = make({ route: () => ok({ prices: [[new Date('2024-03-01T12:00:00').getTime(), 1.23456789]] }) });
    expect(await t._fetchCryptoHistory('bitcoin', 2000)).toEqual([{ d: '2024-03-01', c: 1.234568 }]);
    expect(t.urls[0]).toContain('days=365');
    expect(t.urls[0]).toContain('coins/bitcoin/market_chart');
  });
  it('_fetchCryptoHistory : série demandée dans la devise voulue (USD par défaut)', async () => {
    const t = make({ route: () => ok({ prices: [] }) });
    await t._fetchCryptoHistory('bitcoin', 30, 'EUR'); await t._fetchCryptoHistory('bitcoin', 30);
    expect(t.urls[0]).toContain('vs_currency=eur'); expect(t.urls[1]).toContain('vs_currency=usd');
  });
  it("fetchTickerHistory d'une crypto : série dans la devise de la position, devise réelle (cgCcy) enregistrée", async () => {
    const h = hold('BTC', { type: 'Crypto', currency: 'EUR' });
    const t = make({ accounts: [account([h])], route: () => ok({ prices: [[new Date('2024-03-01T12:00:00').getTime(), 10], [new Date('2024-03-02T12:00:00').getTime(), 11]] }) });
    await t.fetchTickerHistory('BTC', 'a1', h.id);
    expect(t.urls[0]).toContain('vs_currency=eur');
    expect(t.saveHistory).toHaveBeenCalledWith('BTC', [{ d: '2024-03-01', c: 10 }, { d: '2024-03-02', c: 11 }], 'EUR', { cgCcy: 'EUR' });
  });

  it('_fetchCryptoHistory : null si la réponse n\'a pas de tableau « prices »', async () => {
    expect(await make({ route: () => ok({}) })._fetchCryptoHistory('bitcoin')).toBeNull();
  });

  it('fetchTickerHistory : enregistrez la série (devise du titre) et le signale ; < 2 points → « Historique introuvable »', async () => {
    const h = hold('MC');
    const good = { chart: { result: [{ timestamp: [ts('2024-03-01'), ts('2024-03-02')], indicators: { adjclose: [{ adjclose: [10, 11] }] } }] } };
    const t = make({ accounts: [account([h])], route: () => ok(good) });
    await t.fetchTickerHistory('MC', 'a1', h.id);
    expect(t.saveHistory).toHaveBeenCalledWith('MC', [{ d: '2024-03-01', c: 10 }, { d: '2024-03-02', c: 11 }], 'EUR', null);
    expect(t.toasts.at(-1)).toContain('2 points');

    const bad = { chart: { result: [{ timestamp: [ts('2024-03-01')], indicators: { adjclose: [{ adjclose: [10] }] } }] } };
    const t2 = make({ accounts: [account([hold('MC')])], route: () => ok(bad) });
    await t2.fetchTickerHistory('MC', 'a1', 'h-MC');
    expect(t2.saveHistory).not.toHaveBeenCalled();
    expect(t2.toasts.at(-1)).toBe('Historique introuvable');
  });
  it('fetchWatchHistory : 2 ans de données Yahoo pour un titre suivi', async () => {
    const good = { chart: { result: [{ timestamp: [ts('2024-03-01'), ts('2024-03-02')], indicators: { adjclose: [{ adjclose: [10, 11] }] } }] } };
    const t = make({ watchlist: [{ ticker: 'MC', currency: 'EUR' }], route: () => ok(good) });
    await t.fetchWatchHistory('MC');
    expect(t.urls[0]).toContain('range=2y');
    expect(t.saveHistory).toHaveBeenCalledTimes(1);
    expect(t.renderScreen).toHaveBeenCalledWith('watchstock');
  });
});
