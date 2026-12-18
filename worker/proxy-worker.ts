/* ────────────────────────────────────────────────────────────────────────
   Cloudflare Worker — proxy "patrimoine-prices"
   Déployé sur : https://patrimoine-prices.al-the-best.workers.dev

   Quatre routes :
   1) ?symbols=MC.PA,AAPL,EURUSD=X      → cours spot Yahoo (v7 quote, crumb auth)
   2) ?chart=MC.PA&range=5y&interval=1d → historique Yahoo (v8 chart)
   3) ?search=FR0013412269              → recherche Yahoo (nom/ISIN → symbole, v1 search)
   4) ?api=<service>&call=<appel>[&…]   → comptes liés (lecture seule), table LINKED_APIS ci-dessous
      ex. ?api=etoro&call=pnl, ?api=etoro&call=instruments&ids=1001,100000,
          ?api=kraken&call=balance (POST signé sur l'appareil), ?api=kraken&call=ticker&pairs=XBTUSD,ETHUSD,
          ?api=evm&call=balances&address=0x…  (soldes d'une adresse publique sur tous les réseaux EVM)
      Seuls les appels déclarés passent. En-têtes de clés transmis tels quels : ni stockés, ni journalisés, ni mis en cache.
      Ajouter un service = une entrée dans LINKED_APIS (et le module correspondant dans l'appli).
      Secret du worker (Cloudflare → Settings → Variables and Secrets) : ANKR_KEY, clé gratuite de rpc.ankr.com
      pour ?api=evm. Sans elle, la route répond 501 et l'appli lit les réseaux un par un (RPC publics).

   La récupération crumb/cookie (cache 5 min) est factorisée dans getCrumb()
   et partagée par les trois routes. Les v8 chart et v1 search n'ont pas besoin
   du crumb mais réutilisent le cookie (limite les 401/429 de Yahoo).

   ?symbols= : le crumb peut être invalidé côté Yahoo avant expiration du cache
   5 min (résultat vide malgré un fetch qui aboutit) → 1 retry automatique avec
   un crumb frais. Le status HTTP répercuté est celui de Yahoo (plus de 200
   implicite qui masquait un échec réel côté logs de l'appli).
   ──────────────────────────────────────────────────────────────────────── */

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36';
const CORS = { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json' };

// Cache module-level : persiste entre les requêtes d'une même instance
let _crumbCache = { cookie: '', crumb: '', expires: 0 };

// Comptes liés : services et appels autorisés (lecture seule). Pour chaque appel, path(url) → chemin, ou null si paramètres invalides.
// Secrets du worker (Cloudflare → Settings → Variables and Secrets)
interface ProxyEnv { ANKR_KEY?: string }
type LinkedGetCall = (url: URL) => string | null;
// POST : corps de l'appli relayé s'il est conforme (body), ou corps construit ici (fixedBody + json)
interface LinkedPostCall {
  method: 'POST';
  path: (url: URL) => string | null;
  body?: (text: string) => boolean;
  fixedBody?: boolean;
  json?: (url: URL) => object | null;
}
interface LinkedApi {
  base: string | ((env: ProxyEnv | undefined) => string | null);
  headers: readonly string[];
  calls: Record<string, LinkedGetCall | LinkedPostCall>;
}
const LINKED_APIS: Record<string, LinkedApi> = {
  etoro: {
    base: 'https://public-api.etoro.com/api/v1',
    headers: ['x-api-key', 'x-user-key', 'x-request-id'],
    calls: {
      pnl: () => '/trading/info/real/pnl',
      instruments: url => {
        const ids = (url.searchParams.get('ids') || '').split(',').filter(x => /^\d+$/.test(x)).slice(0, 100);
        return ids.length ? '/market-data/instruments?instrumentIds=' + ids.join(',') : null;
      },
    },
  },
  // Kraken : la clé privée ne vient JAMAIS ici. L'appli signe la demande sur l'appareil (API-Sign) ;
  // le corps se limite au nonce signé, rien d'autre n'est relayé. Permission « Query Funds » suffisante.
  kraken: {
    base: 'https://api.kraken.com',
    headers: ['api-key', 'api-sign'],
    calls: {
      balance: { method: 'POST', path: () => '/0/private/BalanceEx', body: b => /^nonce=\d{1,20}$/.test(b) },
      ticker: url => {
        const pairs = (url.searchParams.get('pairs') || '').split(',').filter(x => /^[A-Z0-9]{4,20}$/.test(x)).slice(0, 60);
        return pairs.length ? '/0/public/Ticker?pair=' + pairs.join(',') : null;
      },
    },
  },
  // Adresse publique 0x… : soldes natifs et jetons (liste blanche) sur tous les réseaux EVM, en un appel (Ankr Advanced API)
  evm: {
    base: env => env && env.ANKR_KEY ? 'https://rpc.ankr.com/multichain/' + env.ANKR_KEY : null,
    headers: [],
    calls: {
      balances: {
        method: 'POST', fixedBody: true, path: () => '',
        json: url => {
          const a = url.searchParams.get('address') || '';
          return /^0x[0-9a-fA-F]{40}$/.test(a)
            ? { jsonrpc: '2.0', id: 1, method: 'ankr_getAccountBalance', params: { walletAddress: a, onlyWhitelisted: true, nativeFirst: true, pageSize: 200 } }
            : null;
        },
      },
    },
  },
};
const LINKED_HEADERS = [...new Set(Object.values(LINKED_APIS).flatMap(a => a.headers))];
const LINKED_CORS = { ...CORS, 'Access-Control-Allow-Headers': [...LINKED_HEADERS, 'content-type'].join(', '), 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Expose-Headers': 'Retry-After', 'Cache-Control': 'no-store' };
const _linkedBad = (msg: string, status = 400) => new Response(JSON.stringify({ error: msg }), { status, headers: LINKED_CORS });

// Un appel est soit une fonction url → chemin (GET), soit { method: 'POST', path(url), body(texte) → bool } (corps de
// l'appli relayé s'il est conforme), soit { method: 'POST', fixedBody, json(url) → objet } (corps construit ici).
async function linkedRoute(req: Request, url: URL, env?: ProxyEnv) {
  const api = LINKED_APIS[url.searchParams.get('api') ?? ''];
  const name = url.searchParams.get('call') ?? '';
  const call = api && Object.prototype.hasOwnProperty.call(api.calls, name) && api.calls[name];
  if (!call) return _linkedBad('api/call inconnu ou paramètres invalides');
  const base = typeof api.base === 'function' ? api.base(env) : api.base;
  if (!base) return _linkedBad('service non configuré sur ce proxy', 501);
  const h: Record<string, string> = {};
  for (const k of api.headers) { const v = req.headers.get(k); if (v) h[k] = v; }
  const init: RequestInit = { headers: h };
  let path: string | null;
  if (typeof call === 'function') {
    path = call(url);
  } else {
    if (!call.fixedBody && req.method !== 'POST') return _linkedBad('POST attendu', 405);
    path = call.path(url);
    if (call.fixedBody) {
      const body = call.json ? call.json(url) : null;
      if (!body) return _linkedBad('paramètres invalides');
      init.body = JSON.stringify(body); h['Content-Type'] = 'application/json';
    } else {
      const body = await req.text();
      if (!call.body || !call.body(body)) return _linkedBad('corps refusé');
      init.body = body; h['Content-Type'] = 'application/x-www-form-urlencoded';
    }
    init.method = 'POST';
  }
  if (path == null) return _linkedBad('api/call inconnu ou paramètres invalides');
  try {
    const r = await fetch(base + path, init);
    const out: Record<string, string> = { ...LINKED_CORS }; const ra = r.headers.get('Retry-After'); if (ra) out['Retry-After'] = ra;
    return new Response(await r.text(), { status: r.status, headers: out });
  } catch (e) {
    return new Response(JSON.stringify({ error: (e as Error).message }), { status: 502, headers: LINKED_CORS });
  }
}

async function getCrumb(forceRefresh = false) {
  if (forceRefresh || Date.now() > _crumbCache.expires) {
    const fcResp = await fetch('https://fc.yahoo.com', { headers: { 'User-Agent': UA } });
    const rawCookie = fcResp.headers.get('set-cookie') || '';
    const cookie = rawCookie.split('\n').map(c => c.split(';')[0]).join('; ');

    const crumbResp = await fetch('https://query2.finance.yahoo.com/v1/test/getcrumb', {
      headers: { 'User-Agent': UA, 'Cookie': cookie }
    });
    const crumb = crumbResp.ok ? await crumbResp.text() : '';

    _crumbCache = { cookie, crumb, expires: Date.now() + 5 * 60 * 1000 };
  }
  return _crumbCache;
}

const routes = {   // exporté plus bas, derrière le contrôle des origines
  async fetch(req: Request, env?: ProxyEnv) {
    const url = new URL(req.url);

    // ── ROUTE COMPTES LIÉS : pré-vol CORS des en-têtes de clés, puis appel ──
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: LINKED_CORS });
    if (url.searchParams.has('api')) return linkedRoute(req, url, env);

    // ── ROUTE HISTORIQUE (v8 chart) ──
    const chart = url.searchParams.get('chart');
    if (chart) {
      const range    = url.searchParams.get('range')    || '5y';
      const interval = url.searchParams.get('interval') || '1d';
      try {
        const { cookie } = await getCrumb();   // réutilise le cookie (pas de crumb requis ici)
        const yfResp = await fetch(
          `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(chart)}`
            + `?range=${encodeURIComponent(range)}&interval=${encodeURIComponent(interval)}`,
          { headers: { 'User-Agent': UA, 'Cookie': cookie } }
        );
        return new Response(await yfResp.text(), {
          status: yfResp.status,
          headers: { ...CORS, 'Cache-Control': 'max-age=3600' }   // historique : cache 1 h
        });
      } catch (e) {
        return new Response(JSON.stringify({ error: (e as Error).message }), { status: 500, headers: CORS });
      }
    }

    // ── ROUTE RECHERCHE (v1 search : nom/ISIN → symbole) ──
    const search = url.searchParams.get('search');
    if (search) {
      try {
        const { cookie } = await getCrumb();   // réutilise le cookie (pas de crumb requis ici)
        const yfResp = await fetch(
          `https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(search)}&quotesCount=5&newsCount=0`,
          { headers: { 'User-Agent': UA, 'Cookie': cookie } }
        );
        return new Response(await yfResp.text(), {
          status: yfResp.status,
          headers: { ...CORS, 'Cache-Control': 'max-age=86400' }   // ISIN/nom → symbole : stable, cache 24h
        });
      } catch (e) {
        return new Response(JSON.stringify({ error: (e as Error).message }), { status: 500, headers: CORS });
      }
    }

    // ── ROUTE COURS SPOT (v7 quote, inchangée) ──
    const symbols = url.searchParams.get('symbols');
    if (!symbols) return new Response(JSON.stringify({ error: 'symbols, chart, search or api required' }), { status: 400, headers: CORS });
    try {
      const fetchQuote = async (crumb: string, cookie: string) => {
        const r = await fetch(
          `https://query1.finance.yahoo.com/v7/finance/quote?symbols=${encodeURIComponent(symbols)}&crumb=${encodeURIComponent(crumb)}`,
          { headers: { 'User-Agent': UA, 'Cookie': cookie } }
        );
        const data = await r.json().catch(() => null) as { quoteResponse?: { result?: unknown[] } } | null;
        return { r, data };
      };

      let { cookie, crumb } = await getCrumb();
      let { r: yfResp, data } = await fetchQuote(crumb, cookie);

      // Crumb invalidé côté Yahoo (résultat vide malgré un statut OK) → 1 retry avec un crumb frais
      if (!data?.quoteResponse?.result?.length) {
        ({ cookie, crumb } = await getCrumb(true));
        ({ r: yfResp, data } = await fetchQuote(crumb, cookie));
      }

      // Status Yahoo répercuté tel quel (au lieu d'un 200 implicite qui masquait les échecs)
      return new Response(JSON.stringify(data), {
        status: yfResp.status,
        headers: { ...CORS, 'Cache-Control': 'max-age=180' }
      });
    } catch (e) {
      return new Response(JSON.stringify({ error: (e as Error).message }), { status: 500, headers: CORS });
    }
  }
};

/* ── ORIGINES AUTORISÉES ──────────────────────────────────────────────────
   Seules les pages de l'application peuvent appeler ce worker depuis un navigateur : un autre site
   reçoit 403 et ne consomme pas le quota Yahoo. La réponse renvoie l'origine appelante (au lieu de *).
   Sans en-tête Origin (outil en ligne de commande, test) : accepté, le navigateur n'est pas en jeu.
   Ajouter ici toute nouvelle adresse de l'application. */
const ALLOWED_ORIGINS = [
  'https://alexandrebourgoin.github.io',   // application
  'https://julienluigi.github.io',         // aperçu de Julien
];
const LOCAL_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;   // développement

function originAllowed(origin: string | null) {
  return !origin || ALLOWED_ORIGINS.includes(origin) || LOCAL_ORIGIN.test(origin);
}

export default {
  async fetch(req: Request, env?: ProxyEnv) {
    const origin = req.headers.get('Origin');
    if (!originAllowed(origin)) {
      return new Response(JSON.stringify({ error: 'origine non autorisée' }), { status: 403, headers: { 'Content-Type': 'application/json', 'Vary': 'Origin' } });
    }
    const res = await routes.fetch(req, env);   // env : secrets du worker (ANKR_KEY pour ?api=evm)
    if (!origin) return res;
    const out = new Response(res.body, res);
    out.headers.set('Access-Control-Allow-Origin', origin);
    out.headers.append('Vary', 'Origin');
    return out;
  },
};
