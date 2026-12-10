// Symboles de cotation choisis par l'utilisateur : pour un ticker de l'app, le symbole Yahoo (actions, ETF…) ou
// l'identifiant CoinGecko (cryptos) à interroger. Un choix vaut pour TOUTE l'app : toutes les positions de ce ticker,
// tous comptes confondus, la liste de suivi, les historiques (yahooSymbolFor / cgIdFor, js/data/securities.ts).
// Stockage : clé « patrimoine-symbols » → sauvegardée et restaurée avec le reste (js/features/backup.ts).
// Recherche : proxy des cours (route ?search=, recherche Yahoo) et API publique CoinGecko (/search).
// Partie pure (stockage injecté, analyse des réponses) testée ; recherches réseau en bas.

interface SavedSymbol { yahoo?: string; cg?: string; label?: string; at?: number }
interface SymbolCandidate {
  kind: 'cg' | 'yahoo'; id: string; ticker: string; type: string; name: string;
  place: string; currency: string; price: number | null; quoteAt: number | null;
}
interface YahooSearchHit {
  symbol: string; quoteType: string; longname?: string; shortname?: string; exchDisp?: string; exchange?: string;
}
interface YahooQuoteRecord {
  symbol?: string; longName?: string; shortName?: string; currency?: string;
  regularMarketPrice?: number; regularMarketTime?: number; fullExchangeName?: string;
}
interface CoinSearchResponse { coins?: { id: string; symbol?: string; name?: string; market_cap_rank?: number | null }[] }
type SymbolPrices = Record<string, Record<string, number>>;
interface SymbolSourceDependencies {
  stale?: (holding: AppHolding) => boolean;
  yahoo?: (ticker: string, override?: string) => string;
  cg?: (ticker: string) => string | null;
  user?: (ticker: string) => SavedSymbol | null;
}

const SYMBOLS_STORE = 'patrimoine-symbols';   // { [ticker]: { yahoo?: '3CP.F', cg?: 'aave', label?, at } }

let _symbolsCache: Record<string, SavedSymbol> | null = null;
function symbolsAll(storage = localStorage) {
  if (_symbolsCache && storage === localStorage) return _symbolsCache;
  let o: Record<string, SavedSymbol> = {};
  try { o = JSON.parse(storage.getItem(SYMBOLS_STORE) || '{}') || {}; } catch (e) { o = {}; }
  if (typeof o !== 'object' || Array.isArray(o)) o = {};
  if (storage === localStorage) _symbolsCache = o;
  return o;
}
function symbolUser(ticker: string, storage = localStorage) {
  const e = ticker ? symbolsAll(storage)[ticker] : null;
  return e && (e.yahoo || e.cg) ? e : null;
}
// entry : { yahoo } ou { cg }, avec label facultatif (« 3CP.F · Francfort · EUR ») pour l'affichage
function symbolSet(ticker: string, entry: SavedSymbol, storage = localStorage, now = Date.now()) {
  if (!ticker || !entry || !(entry.yahoo || entry.cg)) throw new Error('Symbole invalide');
  const all = { ...symbolsAll(storage) };
  all[ticker] = { ...(entry.yahoo ? { yahoo: String(entry.yahoo) } : { cg: String(entry.cg) }), ...(entry.label ? { label: String(entry.label) } : {}), at: now };
  storage.setItem(SYMBOLS_STORE, JSON.stringify(all));
  if (storage === localStorage) _symbolsCache = all;
}
function symbolClear(ticker: string, storage = localStorage) {
  const all = { ...symbolsAll(storage) }; delete all[ticker];
  storage.setItem(SYMBOLS_STORE, JSON.stringify(all));
  if (storage === localStorage) _symbolsCache = all;
}
const ISIN_RE = /^[A-Z]{2}[A-Z0-9]{9}[0-9]$/;
// Texte proposé dans la recherche : l'ISIN s'il est connu (le plus fiable), sinon le nom, sinon le ticker
function symbolQuery(h: Partial<AppHolding> | null | undefined) {
  const t = String(h?.ticker || '').toUpperCase();
  if (h?.type === 'Crypto') return t;
  if (h?.isin && ISIN_RE.test(String(h.isin).toUpperCase())) return String(h.isin).toUpperCase();
  if (ISIN_RE.test(t)) return t;
  return String(h?.name || t).trim();
}

// ── Analyse des réponses ──
// Type de position de l'app selon le type de cotation Yahoo (fonds → ETF, le plus proche)
const YAHOO_TYPES: Record<string, string> = { EQUITY: 'Action', ETF: 'ETF', MUTUALFUND: 'ETF', INDEX: 'ETF', BOND: 'Obligation' };
// Recherche Yahoo (v1 search) + cours (v7 quote) → candidats
// { kind:'yahoo', id, ticker (sans la place : 3CP.F → 3CP), type, name, place, currency, price, quoteAt }
function yahooCandidates(search: { quotes?: YahooSearchHit[] } | null, quotes: { quoteResponse?: { result?: YahooQuoteRecord[] } } | null): SymbolCandidate[] {
  const q = new Map(((quotes?.quoteResponse?.result) || []).map(r => [r.symbol, r]));
  return ((search?.quotes) || [])
    .filter(x => x.symbol && ['EQUITY', 'ETF', 'MUTUALFUND', 'INDEX', 'BOND'].includes(x.quoteType))
    .map(x => {
      const r: YahooQuoteRecord = q.get(x.symbol) || {};
      return { kind: 'yahoo', id: x.symbol, ticker: x.symbol.split('.')[0].toUpperCase(), type: YAHOO_TYPES[x.quoteType] || 'Action',
        name: r.longName || r.shortName || x.longname || x.shortname || x.symbol,
        place: r.fullExchangeName || x.exchDisp || x.exchange || '', currency: (r.currency || '').toUpperCase(),
        price: typeof r.regularMarketPrice === 'number' ? r.regularMarketPrice : null,
        quoteAt: typeof r.regularMarketTime === 'number' ? r.regularMarketTime * 1000 : null };
    });
}
// Devises demandées à CoinGecko : une crypto se cote dans toutes, sans conversion (BTC en EUR, en CHF…)
const CG_VS = 'usd,eur,chf,gbp,jpy';
// Recherche CoinGecko + cours → candidats { kind:'cg', id, ticker, type:'Crypto', name, place:'Crypto · rang N', currency, price, quoteAt }
// currency = la devise demandée (celle de la position) quand CoinGecko la donne, sinon USD. Le symbole exact (AAVE) passe en tête, puis par capitalisation.
function cgCandidates(search: CoinSearchResponse | null, prices: SymbolPrices | null, symbol: string, ccy?: string): SymbolCandidate[] {
  const want = String(symbol || '').toLowerCase(), c0 = String(ccy || 'USD').toLowerCase();
  return ((search?.coins) || []).slice()
    .sort((a, b) => Number((b.symbol || '').toLowerCase() === want) - Number((a.symbol || '').toLowerCase() === want)
      || (a.market_cap_rank ?? 1e9) - (b.market_cap_rank ?? 1e9))
    .slice(0, 6)
    .map(c => ({ kind: 'cg', id: c.id, ticker: String(c.symbol || '').toUpperCase(), type: 'Crypto', name: `${c.name} (${String(c.symbol || '').toUpperCase()})`,
      place: c.market_cap_rank ? `Crypto · rang ${c.market_cap_rank}` : 'Crypto',
      ...(typeof prices?.[c.id]?.[c0] === 'number' ? { currency: c0.toUpperCase(), price: prices[c.id][c0] }
        : { currency: 'USD', price: typeof prices?.[c.id]?.usd === 'number' ? prices[c.id].usd : null }),
      quoteAt: typeof prices?.[c.id]?.last_updated_at === 'number' ? prices[c.id].last_updated_at * 1000 : null }));
}

// ── Recherches réseau (dépend, À L'APPEL, de PROXY_URL) ──
// ccy : devise de la position (une crypto est alors proposée directement dans cette devise)
async function symbolSearch(query: string, crypto: boolean, ccy?: string): Promise<SymbolCandidate[]> {
  query = String(query || '').trim();
  if (!query) return [];
  if (crypto) {
    const r = await fetch('https://api.coingecko.com/api/v3/search?query=' + encodeURIComponent(query), { signal: AbortSignal.timeout(10000) });
    if (!r.ok) throw new Error('CoinGecko indisponible (' + r.status + ')');
    const s: CoinSearchResponse = await r.json();
    const ids = ((s.coins) || []).slice(0, 12).map(c => c.id);
    let p = {};
    if (ids.length) {
      try {
        const r2 = await fetch('https://api.coingecko.com/api/v3/simple/price?vs_currencies=' + CG_VS + '&include_last_updated_at=true&ids=' + ids.map(encodeURIComponent).join(','), { signal: AbortSignal.timeout(10000) });
        if (r2.ok) p = await r2.json();
      } catch (e) {}
    }
    return cgCandidates(s, p, query, ccy);
  }
  const r = await fetch(PROXY_URL + '?search=' + encodeURIComponent(query), { signal: AbortSignal.timeout(12000) });
  if (!r.ok) throw new Error('Recherche indisponible (' + r.status + ')');
  const s: { quotes?: YahooSearchHit[] } = await r.json();
  const syms = ((s.quotes) || []).map(x => x.symbol).filter(Boolean);
  let qs = null;
  if (syms.length) {
    try {
      const r2 = await fetch(PROXY_URL + '?symbols=' + syms.map(encodeURIComponent).join(','), { signal: AbortSignal.timeout(12000) });
      if (r2.ok) qs = await r2.json();
    } catch (e) {}
  }
  return yahooCandidates(s, qs);
}
// Ajout d'une position : bourse et cryptos interrogées ensemble (une source en panne n'empêche pas l'autre)
async function symbolSearchAll(query: string, ccy?: string) {
  const [y, c] = await Promise.allSettled([symbolSearch(query, false), symbolSearch(query, true, ccy)]);
  const ok = [y, c].filter(r => r.status === 'fulfilled').flatMap(r => r.value);
  if (!ok.length && y.status === 'rejected' && c.status === 'rejected') throw y.reason;
  return ok;
}
// Entrée mémorisée pour un candidat choisi (symbolSet)
function symbolEntry(c: SymbolCandidate) {
  return c.kind === 'cg' ? { cg: c.id, label: c.name } : { yahoo: c.id, label: [c.id, c.place, c.currency].filter(Boolean).join(' · ') };
}

// Source du cours d'une position, pour la fiche du titre : { state, text, action }
//   stale  : pas de cours à jour → « Trouver le cours » ; manual : cours saisi à la main → « Trouver une cotation » ;
//   live   : cotation suivie (choix de l'utilisateur, sinon table de l'app) → « Changer de titre » (mauvais titre : tout est remplacé)
// deps injectables pour les tests : { stale(h), yahoo(ticker, override), cg(ticker), user(ticker) }
function symbolSourceInfo(h: AppHolding, deps: SymbolSourceDependencies = {}) {
  const stale = deps.stale || ((x: AppHolding) => typeof priceStale === 'function' && priceStale(x));
  const user = deps.user || symbolUser;
  const yahoo = deps.yahoo || ((t: string, o?: string) => (typeof yahooSymbolFor === 'function' ? yahooSymbolFor(t, o) : t));
  const cg = deps.cg || ((t: string) => (typeof cgIdFor === 'function' ? cgIdFor(t) : null));
  if (!h || h.type === 'Cash') return null;
  if (h.manualPrice === true) return { state: 'manual', text: 'Cours saisi à la main', action: 'Trouver une cotation' };
  if (stale(h)) return { state: 'stale', text: 'Cours non synchronisé', action: 'Trouver le cours' };
  const u = user(h.ticker);
  const src = u ? (u.label || u.yahoo || u.cg) : h.type === 'Crypto' ? (cg(h.ticker) ? `${cg(h.ticker)} (CoinGecko)` : h.ticker) : yahoo(h.ticker, h.yahooSymbol);
  return { state: 'live', text: `Cotation : ${src}`, action: 'Changer de titre' };
}

// ── Changer de titre (fiche d'une position synchronisée sur le mauvais titre) ──
// Contrairement à « Trouver le cours » (cotation d'un ticker, pour toute l'app), on remplace le TITRE de cette position :
// ticker, nom, type, pays, secteur, cotation. Les mouvements (quantités, prix) et l'identifiant de la position restent.
// Pays : base des titres, sinon place de cotation Yahoo, sinon celui de la position (signalé à vérifier).
const YAHOO_SUFFIX_COUNTRY: Record<string, string> = { PA: 'France', DE: 'Allemagne', F: 'Allemagne', AS: 'Pays-Bas', BR: 'Belgique', MI: 'Italie', MC: 'Espagne',
  LS: 'Portugal', IR: 'Irlande', VI: 'Autriche', HE: 'Finlande', ST: 'Suède', CO: 'Danemark', OL: 'Norvège', L: 'Royaume-Uni', SW: 'Suisse',
  TO: 'Canada', HK: 'Hong Kong', T: 'Japon' };
function symbolCountryOf(c: SymbolCandidate | null) {
  if (!c || c.kind !== 'yahoo') return '';
  const suf = String(c.id).includes('.') ? String(c.id).split('.').pop()!.toUpperCase() : '';
  if (suf) return YAHOO_SUFFIX_COUNTRY[suf] || '';
  return c.currency === 'USD' ? 'USA' : '';
}
// h : la position ; c : le titre choisi ; ctx : { securities, others (autres positions du compte), ruleError(type, country) }
// → { error } | { fields, currencyChange, countryGuessed }
function symbolRetitle(h: AppHolding, c: SymbolCandidate, ctx: {
  others?: readonly AppHolding[]; securities?: Record<string, { country?: string; type?: string; sector?: string }>;
  ruleError?: (type: string, country: string) => string;
} = {}) {
  if (!h || !c || !c.ticker) return { error: 'Titre introuvable' };
  const ticker = String(c.ticker).toUpperCase();
  if ((ctx.others || []).some(o => o.id !== h.id && o.ticker === ticker)) return { error: `${ticker} existe déjà dans ce compte (position en cours ou soldée)` };
  const sec = (ctx.securities || {})[ticker] || null;
  const fromPlace = symbolCountryOf(c);
  const country = (sec && sec.country) || fromPlace || h.country || 'Inconnu';
  const type = c.type || (sec && sec.type) || h.type;
  const err = ctx.ruleError ? ctx.ruleError(type, country) : '';
  if (err) return { error: err };
  const name = String(c.name || ticker).replace(/ \([A-Z0-9]+\)$/, '');
  const fields = { ticker, name, type, country, sector: (sec && sec.sector) || (type === 'Crypto' ? 'Crypto' : h.sector || 'Autre') };
  const currencyChange = !!(c.currency && c.currency !== (h.currency || 'EUR')) ? c.currency : null;
  return { fields, currencyChange, countryGuessed: !(sec && sec.country) && !fromPlace };
}

// ── Cours saisis à la main : rappel de mise à jour ──
// Un titre sans cotation en ligne (fonds de 3e pilier…) garde le cours saisi ; au-delà de MANUAL_PRICE_DAYS jours
// (ou si la date de saisie est inconnue : cours saisis avant ce rappel), il est proposé à la mise à jour
// (« Non synchro » et « À surveiller »). h.manualAt = date de la dernière saisie (ms), posée à chaque saisie.
const MANUAL_PRICE_DAYS = 30;
function manualPriceDue(h: AppHolding, now = Date.now()) {
  if (!h || h.manualPrice !== true || h.type === 'Cash' || !(h.quantity > 0)) return false;
  const t = h.manualAt;
  if (!(typeof t === 'number' && t > 0 && t <= now)) return true;
  return now - t > MANUAL_PRICE_DAYS * 86400000;
}
function manualAgeLabel(h: AppHolding, now = Date.now()) {
  const t = h && h.manualAt;
  if (!(typeof t === 'number' && t > 0 && t <= now)) return 'Saisi à la main, date inconnue';
  const d = Math.floor((now - t) / 86400000);
  return 'Saisi à la main il y a ' + d + ' j';
}
