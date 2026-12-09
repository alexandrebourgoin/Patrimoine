// Cours en direct, taux de change et historiques (proxy Cloudflare, CoinGecko, FMP).
// Dépend, À L APPEL seulement, de S, FX_RATES, dbgLog, toast, refreshMain… (mon-patrimoine.ts).
// Chargé AVANT mon-patrimoine.ts : les let globaux (_fetching, _fxUpdatedAt…) doivent exister avant l init.

// ═══════════════════════════════════════════════
// LIVE PRICES  (PWA / HTTPS uniquement)
// ═══════════════════════════════════════════════
const PROXY_URL = 'https://patrimoine-prices.al-the-best.workers.dev';

// Cache session des titres résolus en ligne (hors SECURITIES_DB)
interface TickerInfo { name: string; currency: string; type: string; price: number }
interface IsinInfo extends DcaIsinQuote { name: string; currency: string; type: string }
interface YahooQuote {
  symbol: string; regularMarketPrice: number; regularMarketTime?: number;
  regularMarketChangePercent?: number; currency?: string; quoteType?: string; longName?: string; shortName?: string;
}
interface YahooData { quoteResponse?: { result?: YahooQuote[] } }
interface YahooSearch { quotes?: { symbol: string; quoteType: string; longname?: string; shortname?: string }[] }

const _tickerMeta: Record<string, TickerInfo | IsinInfo> = {}; // ticker → {name, currency, type, price}

// Résout un ticker absent de la base via le proxy (route ?symbols= déjà déployée).
// Renvoie {name, currency, type, price} ou null. Best-effort, silencieux.
async function resolveTickerOnline(ticker: string): Promise<TickerInfo | null>{
  if(!ticker || SECURITIES_DB[ticker]) return null;
  if(_tickerMeta[ticker]) return _tickerMeta[ticker] as TickerInfo;
  try{
    const r = await fetch(PROXY_URL + '?symbols=' + encodeURIComponent(yahooSymbolFor(ticker)),
      { signal: AbortSignal.timeout(12000) });  // 12 s : absorbe le cold-start du worker (auth crumb Yahoo)
    if(!r.ok) return null;
    const data: YahooData = await r.json();
    const q = data?.quoteResponse?.result?.find(x => x.regularMarketPrice);
    if(!q) return null;
    const qt = (q.quoteType||'').toUpperCase();
    const info = {
      name:     q.longName || q.shortName || ticker,
      currency: (q.currency||'EUR').toUpperCase(),
      type:     qt==='ETF' ? 'ETF' : qt==='CRYPTOCURRENCY' ? 'Crypto' : 'Action',
      price:    q.regularMarketPrice,
    };
    _tickerMeta[ticker] = info;
    return info;
  }catch(_){ return null; }
}

// Résout un ISIN absent de ISIN_MAP via le proxy (route ?search=, recherche Yahoo).
// Étape 1 : ISIN → symbole Yahoo (search, ex. "PANX.PA"). Étape 2 : symbole → devise/nom précis (quote, déjà déployée).
// Le ticker AFFICHÉ/stocké est la partie avant le suffixe d'place ("PANX") — cohérent avec le reste de
// l'appli (tickers courts partout : badges 4 caractères, etc.) — le suffixe est renvoyé à part
// dans `yahooSymbol` pour que l'appelant puisse fiabiliser les prochains rafraîchissements de cours.
// Renvoie {ticker, yahooSymbol?, name, currency, type} ou null. Best-effort, silencieux.
async function resolveIsinOnline(isin: string): Promise<IsinInfo | null>{
  if(_tickerMeta['ISIN:'+isin]) return _tickerMeta['ISIN:'+isin] as IsinInfo;
  try{
    const r = await fetch(PROXY_URL + '?search=' + encodeURIComponent(isin),
      { signal: AbortSignal.timeout(12000) });
    if(!r.ok) return null;
    const data: YahooSearch = await r.json();
    const q = (data?.quotes||[]).find(x => x.symbol && (x.quoteType==='EQUITY'||x.quoteType==='ETF'));
    if(!q) return null;
    const type = q.quoteType==='ETF' ? 'ETF' : 'Action';
    const fullSymbol = q.symbol;
    const baseTicker = fullSymbol.split('.')[0].toUpperCase();
    const yahooSymbol = fullSymbol.toUpperCase()!==baseTicker ? fullSymbol : undefined;
    let info = { ticker:baseTicker, yahooSymbol, name:q.longname||q.shortname||fullSymbol, currency:'EUR', type };
    // Affine devise/nom via la route quote existante (le search Yahoo ne renvoie pas la devise)
    try{
      const r2 = await fetch(PROXY_URL + '?symbols=' + encodeURIComponent(fullSymbol),
        { signal: AbortSignal.timeout(12000) });
      if(r2.ok){
        const data2: YahooData = await r2.json();
        const q2 = data2?.quoteResponse?.result?.find(x => x.regularMarketPrice);
        if(q2) info = { ...info, name:q2.longName||q2.shortName||info.name, currency:(q2.currency||'EUR').toUpperCase() };
      }
    }catch(_){}
    _tickerMeta['ISIN:'+isin] = info;
    return info;
  }catch(_){ return null; }
}

// Affecte une valeur à un <select>, en créant l'option si absente (ex: devise CAD/JPY).
function setSelectValue(sel: HTMLSelectElement | null, val: string, label?: string){
  if(!sel) return;
  if(![...sel.options].some(o => o.value === val)){
    const o = document.createElement('option');
    o.value = val; o.textContent = label || val;
    sel.appendChild(o);
  }
  sel.value = val;
}

let _fetching = false;
let _tdRateLimited = 0;
let _fxUpdatedAt: number | null = null;

// Cours CoinGecko dans la devise voulue (réponse de simple/price pour une crypto : { usd, eur, chf, … }).
// Devise absente de la réponse : cours USD converti avec les taux de l'app. → nombre ou null
function cgPriceIn(q: Record<string, number> | undefined, ccy: string): number | null {
  const c = String(ccy || 'USD').toLowerCase();
  if (q && typeof q[c] === 'number' && q[c] > 0) return q[c];
  return q && q.usd > 0 ? PU.toRefCcy(q.usd, 'USD', FX_RATES, c.toUpperCase()) : null;
}
function cgChangeIn(q: Record<string, number> | undefined, ccy: string): number | null { const c = String(ccy || 'USD').toLowerCase(); return q?.[c + '_24h_change'] ?? q?.usd_24h_change ?? null; }

// Helper partagé : fetch un cours unique via Twelve Data ou Yahoo. ccy : devise de la position (crypto : cours dans cette devise)
async function _fetchSinglePrice(yhSym: string | null, cgId: string | null | undefined, ccy: string) {
  let price: number | null = null, change1d: number | null = null, quoteAt: number | null = null;
  const sym = yhSym || cgId;
  dbgLog('[INF]', `─── Refresh individuel: ${sym} ───`);

  if (cgId) {
    try {
      dbgLog('[INF]', `CoinGecko → ${cgId}`);
      const r  = await fetch(
        `https://api.coingecko.com/api/v3/simple/price?ids=${cgId}&vs_currencies=${CG_VS}&include_24hr_change=true&include_last_updated_at=true`,
        { signal: AbortSignal.timeout(8000) }
      );
      dbgLog(r.ok?'[OK]':'[WRN]', `CoinGecko status=${r.status}`);
      if (r.ok) {
        const d = await r.json();
        price    = cgPriceIn(d[cgId], ccy);
        quoteAt  = quoteTime(d[cgId]?.last_updated_at);
        change1d = cgChangeIn(d[cgId], ccy);
        dbgLog(price?'[OK]':'[WRN]', `CoinGecko prix=${price} change=${change1d}`);
      }
    } catch(e) { dbgLog('[ERR]', `CoinGecko: ${(e as Error | null)?.message||e}`); }
    return { price, change1d, quoteAt };
  }

  // Proxy Cloudflare (Yahoo Finance sans CORS)
  try {
    dbgLog('[INF]', `Proxy → ${yhSym}`);
    const r = await fetch(`${PROXY_URL}?symbols=${encodeURIComponent(yhSym!)}`,
      { signal: AbortSignal.timeout(8000) });
    dbgLog(r.ok?'[OK]':'[WRN]', `Proxy status=${r.status}`);
    if (r.ok) {
      const d: YahooData = await r.json();
      const q = d?.quoteResponse?.result?.[0];
      if (q?.regularMarketPrice) {
        price    = q.regularMarketPrice;
        quoteAt  = quoteTime(q.regularMarketTime);
        change1d = q.regularMarketChangePercent || 0;
        dbgLog('[OK]', `Proxy prix=${price} change=${change1d?.toFixed(2)}%`);
      }
    }
  } catch(e) { dbgLog('[ERR]', `Proxy: ${(e as Error | null)?.message||e}`); }

  // Fallback FMP (si proxy en panne) : pas de date de cotation fournie → quoteAt reste null
  if (!price && S.fmpApiKey) {
    try {
      dbgLog('[INF]', `FMP fallback → ${yhSym}`);
      const r = await fetch(
        `https://financialmodelingprep.com/api/v3/quote/${encodeURIComponent(yhSym!)}?apikey=${encodeURIComponent(S.fmpApiKey)}`,
        { signal: AbortSignal.timeout(8000) }
      );
      dbgLog(r.ok?'[OK]':'[WRN]', `FMP status=${r.status}`);
      if (r.ok) {
        const d = await r.json();
        const q = Array.isArray(d) ? d[0] : d;
        if (q?.price && !q?.Error) {
          price    = parseFloat(q.price);
          change1d = parseFloat(q.changesPercentage) || 0;
          dbgLog('[OK]', `FMP prix=${price} change=${change1d?.toFixed(2)}%`);
        }
      }
    } catch(e) { dbgLog('[ERR]', `FMP: ${(e as Error | null)?.message||e}`); }
  }

  if (!price) dbgLog('[ERR]', `Aucun cours trouvé pour ${sym}`);
  return { price, change1d, quoteAt };
}

// Rafraîchit le cours d'un holding (écran stock)
let _tickerFetching = false;
async function fetchTickerPrice(ticker: string, accId: string, holdingId: string) {
  if (_tickerFetching) return;
  _tickerFetching = true;
  const acc = S.accounts.find(a => a.id === accId);
  const h   = acc?.holdings.find(h => h.id === holdingId);
  const yhSym = yahooSymbolFor(ticker, h?.yahooSymbol);
  const cgId  = cgIdFor(ticker);
  if (!yhSym && !cgId) { toast('Ticker non reconnu'); _tickerFetching=false; return; }
  if (isManualPrice(h)) { toast('Cours saisi à la main : désactivez l\'option dans « Modifier » pour l\'actualiser'); _tickerFetching=false; return; }

  const btn = document.querySelector('#js-ticker-refresh svg');
  if (btn) btn.classList.add('spin');

  const { price, quoteAt } = await _fetchSinglePrice(yhSym, cgId, h?.currency || 'USD');

  if (btn) btn.classList.remove('spin');
  _tickerFetching = false;

  if (!price) { if (!_tdRateLimited || Date.now()-_tdRateLimited>61000) toast('Cours introuvable'); return; }

  if (h && acc) {
    h.currentPrice = price;
    h.priceAt = Date.now();   // heure de réception du cours
    h.quoteAt = quoteAt;      // heure de cotation fournie par la source (null si inconnue)
    recalcHolding(h);
    acc.value = accTotal(acc);
    const cached: Pick<PriceCache, "prices"> = loadPrices() || { prices: {} };
    cached.prices[cgId ? `${ticker}@${h.currency || 'USD'}` : ticker] = price;   // crypto : un cours par devise
    savePrices(cached.prices);
    S.lastPriceUpdate = Date.now();
    renderScreen('stock');
    refreshMain();
    toast(`${ticker} · ${fmtNative(price, h.currency||'EUR')} ✓`);
  }
}

// ── Reprise d'historique réel à la demande (écran titre) ──
// Choisit la profondeur Yahoo couvrant la 1ère transaction (capée à 'max')
function _histRange(h: AppHolding) {
  const txMs = h.transactions.map(t => new Date(t.date+'T00:00:00').getTime());
  const first = txMs.length ? Math.min(...txMs) : Date.now() - 365*86400000;
  const yrs = (Date.now() - first) / (365*86400000);
  return yrs <= 1 ? '1y' : yrs <= 2 ? '2y' : yrs <= 5 ? '5y' : yrs <= 10 ? '10y' : 'max';
}

// Normalise un dictionnaire {jour → close} en série ascendante [{d, c}]
function _histSeriesFromByDay(byDay: Record<string,number>) {
  return Object.keys(byDay).sort().map(d => ({ d, c: byDay[d] }));
}

async function _fetchYahooHistory(yhSym: string, range?: string) {
  range = range || '5y';
  dbgLog('[INF]', `Proxy chart → ${yhSym} range=${range}`);
  const r = await fetch(`${PROXY_URL}?chart=${encodeURIComponent(yhSym!)}&range=${range}&interval=1d`,
    { signal: AbortSignal.timeout(12000) });
  dbgLog(r.ok?'[OK]':'[WRN]', `Proxy chart status=${r.status}`);
  if (!r.ok) return null;
  const d = await r.json();
  const res = d?.chart?.result?.[0];
  const ts  = res?.timestamp;
  if (!ts) return null;
  const vals = res.indicators?.adjclose?.[0]?.adjclose || res.indicators?.quote?.[0]?.close;
  if (!vals) return null;
  const byDay: Record<string,number> = {};
  for (let i = 0; i < ts.length; i++) {
    if (vals[i] == null) continue;
    byDay[_dayKey(ts[i]*1000)] = +vals[i].toFixed(4); // clé jour locale (toISOString décalait de -1j en UTC+)
  }
  dbgLog('[OK]', `Yahoo history ${Object.keys(byDay).length} jours`);
  return _histSeriesFromByDay(byDay);
}

// ccy : devise de la série (celle de la position)
async function _fetchCryptoHistory(cgId: string, days: number, ccy: string) {
  // CoinGecko free tier : daily limité à ~365 jours
  days = Math.min(days || 365, 365);
  dbgLog('[INF]', `CoinGecko chart → ${cgId} days=${days}`);
  const r = await fetch(
    `https://api.coingecko.com/api/v3/coins/${cgId}/market_chart?vs_currency=${String(ccy || 'USD').toLowerCase()}&days=${days}&interval=daily`,
    { signal: AbortSignal.timeout(12000) });
  dbgLog(r.ok?'[OK]':'[WRN]', `CoinGecko chart status=${r.status}`);
  if (!r.ok) return null;
  const d = await r.json();
  if (!Array.isArray(d?.prices)) return null;
  const byDay: Record<string,number> = {};
  d.prices.forEach(([ms, price]: [number,number]) => {
    byDay[_dayKey(ms)] = +price.toFixed(6); // clé jour locale, cohérente avec _dayKey partout
  });
  dbgLog('[OK]', `CoinGecko history ${Object.keys(byDay).length} jours`);
  return _histSeriesFromByDay(byDay);
}

let _histFetching = false;
async function fetchTickerHistory(ticker: string, accId: string, holdingId: string) {
  if (_histFetching) return;
  const acc = S.accounts.find(a => a.id === accId);
  const h   = acc?.holdings.find(h => h.id === holdingId);
  if (!h) return;
  const yhSym = yahooSymbolFor(ticker, h.yahooSymbol);
  const cgId  = cgIdFor(ticker);
  if (!yhSym && !cgId) { toast('Ticker non reconnu'); return; }

  _histFetching = true;
  const btn = document.querySelector('#js-ticker-history svg');
  if (btn) btn.classList.add('spin');

  // Profondeur adaptée à la 1ère transaction du titre (transactions peut manquer sur données importées)
  const txMs = (h.transactions||[]).map(t => new Date(t.date+'T00:00:00').getTime());
  const first = txMs.length ? Math.min(...txMs) : Date.now() - 365*86400000;
  const cryptoDays = Math.ceil((Date.now() - first)/86400000) + 5;

  let series = null;
  try {
    series = cgId ? await _fetchCryptoHistory(cgId, cryptoDays, h.currency || 'USD') : await _fetchYahooHistory(yhSym, _histRange(h));
  } catch(e) { dbgLog('[ERR]', `Historique ${ticker}: ${(e as Error | null)?.message||e}`); }

  if (btn) btn.classList.remove('spin');
  _histFetching = false;

  if (!series || series.length < 2) { toast('Historique introuvable'); return; }
  saveHistory(ticker, series, h.currency || 'EUR', cgId ? { cgCcy: h.currency || 'USD' } : null);   // crypto : devise réelle de la série
  renderScreen('stock');
  toast(`Historique ${ticker} repris · ${series.length} points ✓`);
}

// ── Reprise d'historique réel à la demande (écran watchstock) ──
// Pas de transactions ici → profondeur fixe (Yahoo 2y / crypto 365j) couvrant toutes les périodes (1S→1A, 52 sem.)
let _watchHistFetching = false;
async function fetchWatchHistory(ticker: string) {
  if (_watchHistFetching) return;
  const w = S.watchlist.find(w => w.ticker === ticker);
  if (!w) return;
  const yhSym = yahooSymbolFor(ticker);
  const cgId  = cgIdFor(ticker);
  if (!yhSym && !cgId) { toast('Ticker non reconnu'); return; }

  _watchHistFetching = true;
  const btn = document.querySelector('#js-watch-ticker-history svg');
  if (btn) btn.classList.add('spin');

  let series = null;
  try {
    series = cgId ? await _fetchCryptoHistory(cgId, 365, w.currency || 'USD') : await _fetchYahooHistory(yhSym, '2y');
  } catch(e) { dbgLog('[ERR]', `Historique ${ticker}: ${(e as Error | null)?.message||e}`); }

  if (btn) btn.classList.remove('spin');
  _watchHistFetching = false;

  if (!series || series.length < 2) { toast('Historique introuvable'); return; }
  saveHistory(ticker, series, cgId ? (w.currency || 'USD') : (w.currency || SECURITIES_DB[ticker]?.currency || 'EUR'), cgId ? { cgCcy: w.currency || 'USD' } : null);
  renderScreen('watchstock');
  toast(`Historique ${ticker} repris · ${series.length} points ✓`);
}

// Rafraîchit le cours d'un titre suivi (écran watchstock)
let _watchFetching = false;
async function fetchWatchPrice(ticker: string) {
  if (_watchFetching) return;
  _watchFetching = true;
  const yhSym = yahooSymbolFor(ticker);
  const cgId  = cgIdFor(ticker);
  if (!yhSym && !cgId) { toast('Ticker non reconnu'); _watchFetching=false; return; }

  const btn = document.querySelector('#js-watch-ticker-refresh svg');
  if (btn) btn.classList.add('spin');

  const wCcy = S.watchlist.find(x => x.ticker === ticker)?.currency || 'USD';
  const { price, change1d } = await _fetchSinglePrice(yhSym, cgId, wCcy);

  if (btn) btn.classList.remove('spin');
  _watchFetching = false;

  if (!price) { if (!_tdRateLimited || Date.now()-_tdRateLimited>61000) toast('Cours introuvable'); return; }

  const w = S.watchlist.find(w => w.ticker === ticker);
  if (w) {
    w.price = price;
    if (change1d !== null) w.change1d = change1d;
    saveAccounts();
    renderScreen('watchstock');
    refreshMain();
    const wCur = w.currency || SECURITIES_DB[ticker]?.currency || 'EUR';
    toast(`${ticker} · ${fmtNative(price, wCur)} ✓`);
  }
}

// FX pairs to fetch: EURUSD=X → regularMarketPrice = USD per EUR = FX_RATES.USD
// Base fixe + toutes les devises réellement présentes (un titre résolu en ligne peut être
// en CAD/AUD/SEK… — sans son taux, toRefCcy retombait silencieusement sur la parité 1:1)
function fxPairsNeeded() {
  const ccys = new Set(['USD','GBP','CHF','JPY']);
  if (S.currency) ccys.add(S.currency);
  S.accounts.forEach(a => {
    if (a.currency) ccys.add(a.currency);
    a.holdings.forEach(h => { if (h.currency) ccys.add(h.currency); });
  });
  S.watchlist.forEach(w => { if (w.currency) ccys.add(w.currency); });
  ccys.delete('EUR');
  return [...ccys].map(c => `EUR${c}=X`);
}

async function fetchFxRates() {
  const FX_PAIRS = fxPairsNeeded();
  dbgLog('[INF]', `FX → ${FX_PAIRS.join(', ')}`);
  try {
    const url = PROXY_URL + '?symbols=' + FX_PAIRS.join(',');
    const r = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!r.ok) { dbgLog('[WRN]', `FX status=${r.status}`); return; }
    const data: YahooData = await r.json();
    const results = data?.quoteResponse?.result || [];
    let updated = 0;
    results.forEach(q => {
      const m = q.symbol.match(/^EUR(\w+)=X$/);
      if (m && q.regularMarketPrice) {
        FX_RATES[m[1]] = q.regularMarketPrice;
        updated++;
      }
    });
    if (updated) {
      _fxUpdatedAt = Date.now();
      saveFxRates();
      // Recalculer valueRef/pnlRef pour tous les titres avec les nouveaux taux
      S.accounts.forEach(acc => {
        acc.holdings.forEach(h => {
          h.valueRef = +toRefCcy(h.value||0, h.currency).toFixed(2);
          h.pnlRef   = +toRefCcy(h.pnl||0,   h.currency).toFixed(2);
        });
        acc.value = accTotal(acc);
      });
      dbgLog('[OK]', `FX mis à jour: ${Object.entries(FX_RATES).map(([k,v])=>`${k}=${v}`).join(', ')}`);
    } else dbgLog('[WRN]', 'FX: aucun résultat');
  } catch(e) {
    dbgLog('[ERR]', `FX: ${(e as Error | null)?.message||e}`);
  }
}

// Liste de symboles pour une URL : chacun encodé (^FCHI, EURUSD=X, BRK.B…), séparés par des virgules
function symbolsParam(list: readonly string[]) { return (list || []).map(encodeURIComponent).join(','); }

// Le portefeuille enveloppe cette fonction globale ; les scripts classiques la lisent aussi sur window.
var fetchLivePrices = async function () {
  if (_fetching) return;
  _fetching = true;

  // Indicateur visuel sur le bouton refresh
  const btnSvg = document.querySelector('#js-refresh-btn svg');
  if (btnSvg) btnSvg.classList.add('spin');

  const allH = S.accounts.flatMap(a => a.holdings).filter(h => !priceLocked(h));   // cours saisis à la main ou synchronisés : jamais écrasés
  const linked = S.accounts.some(a => a.sync);   // comptes liés à un service (js/services/linked.js)
  // Watchlist seule = toujours rafraîchie (l'ancien return coupait aussi watchlist + FX)
  if (!allH.length && !S.watchlist.length && !linked) { _fetching=false; if(btnSvg) btnSvg.classList.remove('spin'); return; }
  try {

  // Taux de change live (avant recalcHolding pour que valueRef soit correct)
  await fetchFxRates();

  // Comptes liés : solde et positions relus chez le fournisseur, par le même proxy
  const apiSync = linked ? await linkedSyncAll() : { synced: 0, failed: 0 };

  // Tickers uniques : comptes + watchlist (sauf crypto).
  // Fallback yahooSymbolFor → titres hors base envoyés avec leur ticker brut.
  const watchSymbols = S.watchlist
    .filter(w => !cgIdFor(w.ticker))           // crypto suivie → gérée par CoinGecko
    .map(w => yahooSymbolFor(w.ticker));
  const yahooSymbols = [...new Set([
    ...allH.filter(h=>h.type!=='Crypto').map(h=>yahooSymbolFor(h.ticker, h.yahooSymbol)),
    ...watchSymbols,
  ])];
  // Cryptos des comptes ET de la watchlist (une crypto suivie sans position n'était jamais rafraîchie)
  const cgIds = [...new Set([
    ...allH.filter(h=>h.type==='Crypto').map(h=>cgIdFor(h.ticker)),
    ...S.watchlist.map(w=>cgIdFor(w.ticker)),
  ].filter(Boolean))];

  // Map inverse : symbole Yahoo → ticker app
  const yahooRev: Record<string,string> = {};
  Object.entries(YAHOO_MAP).forEach(([app,yh])=>yahooRev[yh]=app);
  allH.forEach(h => { if(h.yahooSymbol) yahooRev[h.yahooSymbol]=h.ticker; }); // override par holding (résolution ISIN)
  // Symboles choisis par l'utilisateur (js/features/symbols.ts) : priment, pour toutes les positions du ticker
  [...new Set([...allH.map(h=>h.ticker), ...S.watchlist.map(w=>w.ticker)])].forEach(t => { const u = typeof symbolUser==='function' ? symbolUser(t) : null; if (u?.yahoo) yahooRev[u.yahoo]=t; });
  // Map inverse : CoinGecko id → ticker app
  const cgRev: Record<string,string> = {};
  Object.entries(CG_IDS).forEach(([app,cg])=>cgRev[cg]=app);
  [...new Set([...allH.map(h=>h.ticker), ...S.watchlist.map(w=>w.ticker)])].forEach(t => { const u = typeof symbolUser==='function' ? symbolUser(t) : null; if (u?.cg) cgRev[u.cg]=t; });

  let updated = 0;
  const errors = [];
  if (apiSync.failed) errors.push(apiSync.failed > 1 ? `${apiSync.failed} comptes liés` : 'compte lié');
  const prices: Record<string,number> = {}; // pour savePrices()

  // ── Proxy Cloudflare → Yahoo Finance (+ FMP en fallback) ──
  if (yahooSymbols.length) {
    let yResults: YahooQuote[] | null = null;
    const parseV7 = (data: YahooData) => data?.quoteResponse?.result?.filter(q => q.regularMarketPrice) || [];
    dbgLog('[INF]', `Proxy → ${yahooSymbols.length} symboles: ${yahooSymbols.join(', ')}`);

    // Proxy Cloudflare (Yahoo Finance sans CORS)
    try {
      const url = PROXY_URL + '?symbols=' + symbolsParam(yahooSymbols);
      const r = await fetch(url, { signal: AbortSignal.timeout(10000) });
      dbgLog(r.ok?'[OK]':'[WRN]', `Proxy status=${r.status}`);
      if (r.ok) { yResults = parseV7(await r.json()); dbgLog('[OK]', `Proxy résultats=${yResults.length}`); }
      // Symboles sans cours : à choisir dans « Non synchro » (Trouver le cours)
      if (yResults) { const got = new Set(yResults.map(q => q.symbol)), miss = yahooSymbols.filter(x => !got.has(x)); if (miss.length) dbgLog('[WRN]', `Sans cours : ${miss.join(', ')}`); }
    } catch(e) { dbgLog('[ERR]', `Proxy: ${(e as Error | null)?.message||e}`); }

    // Fallback FMP (si proxy en panne)
    if (!yResults?.length && S.fmpApiKey) {
      try {
        dbgLog('[INF]', `FMP fallback → ${yahooSymbols.join(',')}`);
        const r = await fetch(
          `https://financialmodelingprep.com/api/v3/quote/${symbolsParam(yahooSymbols)}?apikey=${encodeURIComponent(S.fmpApiKey)}`,
          { signal: AbortSignal.timeout(10000) }
        );
        dbgLog(r.ok?'[OK]':'[WRN]', `FMP status=${r.status}`);
        if (r.ok) {
          const data = await r.json();
          if (Array.isArray(data) && data.length) {
            yResults = data.filter(q => q.price).map(q => ({
              symbol: q.symbol, regularMarketPrice: parseFloat(q.price)
            }));
            dbgLog('[OK]', `FMP résultats=${yResults.length}`);
          }
        }
      } catch(e) { dbgLog('[ERR]', `FMP: ${(e as Error | null)?.message||e}`); }
    }

    if (yResults?.length) {
      yResults.forEach(q => {
        const ticker = yahooRev[q.symbol] || q.symbol;
        const price  = q.regularMarketPrice;
        if (!price) return;
        // Titre hors base : la devise Yahoo fait foi (le défaut EUR n'était qu'une supposition)
        const known = !!SECURITIES_DB[ticker];
        const qCur  = q.currency ? q.currency.toUpperCase() : null;
        // Mettre à jour les holdings
        allH.filter(h => h.ticker === ticker).forEach(h => {
          h.currentPrice = price;
          h.priceAt = Date.now();
          h.quoteAt = quoteTime(q.regularMarketTime);
          if (!known && qCur) h.currency = qCur;
          recalcHolding(h);
          updated++;
        });
        // Mettre à jour la watchlist
        const wItem = S.watchlist.find(w => w.ticker === ticker);
        if (wItem) {
          wItem.price    = price;
          wItem.change1d = q.regularMarketChangePercent || wItem.change1d;
          if (!known && qCur) wItem.currency = qCur;
        }
        prices[ticker] = price;
      });
    } else {
      errors.push('Proxy Yahoo Finance');
    }
  }

  // ── CoinGecko ───────────────────────────────────────
  if (cgIds.length) {
    try {
      const url = 'https://api.coingecko.com/api/v3/simple/price?ids='
        + cgIds.join(',') + '&vs_currencies=' + CG_VS + '&include_24hr_change=true&include_last_updated_at=true';
      const res = await fetch(url, { signal: AbortSignal.timeout(9000) });
      if (!res.ok) throw new Error('HTTP '+res.status);
      const data = await res.json();
      cgIds.forEach(id => {
        const ticker = cgRev[id], q = data[id];
        if (!ticker || !(q?.usd > 0)) return;
        // Chaque position reçoit le cours DANS SA DEVISE (BTC en EUR sur un compte en euros : avant, le cours USD était pris tel quel)
        allH.filter(h=>h.ticker===ticker).forEach(h=>{
          const ccy = h.currency || 'USD', price = cgPriceIn(q, ccy);
          if (!price) return;
          h.currentPrice=price; h.priceAt=Date.now(); h.quoteAt=quoteTime(q.last_updated_at); recalcHolding(h); updated++;
          prices[`${ticker}@${ccy}`] = price;
        });
        // Mettre à jour la watchlist si présente
        const wItem = S.watchlist.find(w => w.ticker === ticker);
        if (wItem) {
          wItem.price    = cgPriceIn(q, wItem.currency || 'USD')!;
          wItem.change1d = cgChangeIn(q, wItem.currency || 'USD') ?? wItem.change1d;
        }
        prices[ticker] = q.usd;
      });
    } catch(e) {
      errors.push('CoinGecko');
      dbgLog('[ERR]', `CoinGecko: ${(e as Error | null)?.message||e}`);
    }
  }

  // ── Finalisation ───────────────────────────────────────
  // Le log est mis à jour en live par dbgLog(), pas besoin de re-render
  if (updated > 0 || apiSync.synced) {
    S.accounts.forEach(a=>{ a.value=accTotal(a); });
    savePrices(prices);
    snapshotWealth(); // fige la valeur totale du jour avec les cours fraîchement mis à jour
    refreshMain();
    // Animation wealth card + montants clés
    requestAnimationFrame(() => {
      const wc = document.querySelector<HTMLElement>('.wealth-card');
      if (wc) { wc.classList.remove('card-glow'); void wc.offsetWidth; wc.classList.add('card-glow'); }
      document.querySelectorAll<HTMLElement>('.wealth-amount,.metric-val').forEach(el => {
        el.classList.remove('num-flash'); void el.offsetWidth; el.classList.add('num-flash');
      });
      // Mettre à jour le dot fraîcheur
      const dot = document.getElementById('js-fresh-dot');
      if (dot) dot.style.background = 'var(--gain)';
    });
    const total = allH.filter(h=>h.type!=='Crypto').length
                + allH.filter(h=>h.type==='Crypto').map(h=>cgIdFor(h.ticker)).filter(Boolean).length;
    const partial = updated < total ? ` (${updated}/${total})` : '';
    const parts = [updated ? `${updated} cours mis à jour${errors.length?'':' ✓'}${partial}` : '',
      apiSync.synced ? `${apiSync.synced} compte${apiSync.synced>1?'s':''} lié${apiSync.synced>1?'s':''} synchronisé${apiSync.synced>1?'s':''} ✓` : ''].filter(Boolean);
    toast(parts.join(' · ') + (errors.length ? ` · ⚠ ${errors.join(', ')}` : partial ? ' · rafraîchir pour la suite' : ''));
  } else {
    toast(errors.length ? `Erreur : ${errors.join(', ')}` : 'Aucun cours trouvé');
  }

  } finally {
    // Toujours réarmer, même si le rendu lève une exception : sinon _fetching restait
    // bloqué à true et tout refresh ultérieur sortait silencieusement
    _fetching = false;
    if (btnSvg) btnSvg.classList.remove('spin');
  }
};

function applyPrices(priceData: PriceCache | null) {
  if(!priceData?.prices) return;
  S.accounts.flatMap(a=>a.holdings).forEach(h=>{
    if(priceLocked(h)) return;   // le cours saisi à la main ou synchronisé fait foi
    // crypto : cours enregistré par devise (« BTC@EUR ») ; l'ancien cours sans devise (USD) ne vaut que pour une position en USD
    const byCcy=priceData.prices[`${h.ticker}@${h.currency||'USD'}`];
    const p=byCcy ?? (h.type==='Crypto' && (h.currency||'USD')!=='USD' ? null : priceData.prices[h.ticker]);
    if(p!=null){ h.currentPrice=p; recalcHolding(h); }
  });
  S.accounts.forEach(a=>{ a.value=accTotal(a); });
  S.lastPriceUpdate=priceData.updatedAt;
}

// ═══════════════════════════════════════════════
// COURS NON SYNCHRONISÉS — positions dont la date de cotation est inconnue ou trop ancienne.
// h.priceAt = heure de réception en ligne ; h.quoteAt = heure de cotation fournie par la source (ms), null si absente.
// Jamais posés par le cache local applyPrices. Une date absente, invalide ou future est « inconnue ».
// Seuils sur quoteAt : 4 jours pour actions / ETF / obligations, 24 h pour les cryptos.
// Jamais signalé : mode démo, Cash, position soldée, position marquée manualPrice === true.
// Écran : js/screens/stale.js.
// ═══════════════════════════════════════════════
const STALE_MS_DEFAULT = 4*24*3600*1000;
const STALE_MS_CRYPTO  = 24*3600*1000;
function validQuoteTime(ts: unknown, now=Date.now()): ts is number {
  return typeof ts === 'number' && Number.isFinite(ts) && ts > 0 && ts <= now;
}
// Convertit un horodatage source en secondes Unix vers des millisecondes ; null si absent ou invalide.
function quoteTime(seconds: unknown) {
  const ts = typeof seconds === 'number' ? seconds * 1000 : NaN;
  return validQuoteTime(ts) ? ts : null;
}
// Cours saisi à la main (interrupteur de la fiche « Modifier », js/modals/position.ts).
function isManualPrice(h: AppHolding | null | undefined) { return !!h && h.manualPrice === true; }
// Cours imposé hors Yahoo / CoinGecko : saisi à la main, ou fourni par un compte synchronisé (eToro : js/services/etoro.ts)
function priceLocked(h: AppHolding | null | undefined) { return isManualPrice(h) || !!(h && h.sync); }
function priceStale(h: AppHolding, now=Date.now()) {
  if (S.isDemo || !h || priceLocked(h) || h.type==='Cash' || !(h.quantity>0)) return false;   // compte synchronisé : suivi par sa date de synchro
  const limit = h.type==='Crypto' ? STALE_MS_CRYPTO : STALE_MS_DEFAULT;
  return !validQuoteTime(h.quoteAt, now) || (now - h.quoteAt) > limit;
}
// Comptes observateurs inclus : un cours figé y est aussi trompeur. Tri : date inconnue d'abord, puis le plus ancien.
function staleHoldings(now=Date.now()) {
  const out: {acc: AppAccount; h: AppHolding}[] = [];
  const at = (h: AppHolding) => validQuoteTime(h.quoteAt, now) ? h.quoteAt : 0;
  S.accounts.forEach(acc => (acc.holdings||[]).forEach(h => { if (priceStale(h, now)) out.push({acc, h}); }));
  return out.sort((a,b) => at(a.h) - at(b.h));
}
function priceAgeLabel(ts: unknown, now=Date.now()) {
  if (!validQuoteTime(ts, now)) return 'Date de cotation inconnue';
  const m = Math.max(0, Math.floor((now - ts) / 60000));
  if (m < 60) return 'il y a ' + m + ' min';
  const hh = Math.floor(m / 60);
  return hh < 48 ? 'il y a ' + hh + ' h' : 'il y a ' + Math.floor(hh / 24) + ' j';
}
