// Compte Kraken synchronisé en lecture seule (E16, spécification : claude/spec-E16-comptes-automatiques.md du projet).
// API Kraken (docs.kraken.com, vérifié le 10/12/2026) :
//   POST /0/private/BalanceEx  → soldes par actif (permission « Query Funds » seulement)
//   GET  /0/public/Ticker?pair=XBTUSD,ETHUSD → derniers cours (c[0])
// Signature (API-Sign) = HMAC-SHA512( chemin + SHA256(nonce + corps) ) avec la clé privée décodée du base64.
// La clé privée ne quitte JAMAIS l'appareil : la signature est calculée ici (WebCrypto) ; le proxy des cours
// ne reçoit que la clé publique (API-Key) et la signature.
// Suffixes Kraken (staking, Earn) : .S staking, .M récompenses, .B Earn, .F Kraken Rewards, .T tokenisé, .P parachain →
// regroupés sur l'actif de base (« ETH2.S » et « ETH » = une position Ethereum).
//
// Service « kraken » du registre LINKED_SERVICES (js/services/linked.ts). Partie pure : krakenAssetCode, krakenParseBalances,
// krakenPriceOf, krakenSign. Partie réseau : krakenSync.

// Codes historiques de Kraken → symbole usuel
const KRAKEN_ALIASES: Record<string, string> = { XXBT: 'BTC', XBT: 'BTC', XETH: 'ETH', ETH2: 'ETH', XXDG: 'DOGE', XDG: 'DOGE', XLTC: 'LTC', XXRP: 'XRP', XXLM: 'XLM',
  XETC: 'ETC', XZEC: 'ZEC', XXMR: 'XMR', XMLN: 'MLN', XREP: 'REP', ZEUR: 'EUR', ZUSD: 'USD', ZGBP: 'GBP', ZCAD: 'CAD', ZJPY: 'JPY', ZAUD: 'AUD' };
const KRAKEN_FIAT = ['EUR', 'USD', 'GBP', 'CHF', 'CAD', 'JPY', 'AUD'];
const KRAKEN_KINDS: Record<string, string> = { S: 'staking', M: 'récompenses', B: 'Earn', F: 'Kraken Rewards', T: 'tokenisé', P: 'parachain' };
const KRAKEN_NAMES: Record<string, string> = { BTC: 'Bitcoin', ETH: 'Ethereum', SOL: 'Solana', DOT: 'Polkadot', ADA: 'Cardano', XRP: 'XRP', USDC: 'USD Coin', USDT: 'Tether',
  DOGE: 'Dogecoin', LINK: 'Chainlink', POL: 'Polygon', MATIC: 'Polygon', ATOM: 'Cosmos', AVAX: 'Avalanche', LTC: 'Litecoin', TRX: 'TRON', XLM: 'Stellar' };
const KRAKEN_IGNORE = ['KFEE'];   // crédits de frais Kraken : pas un actif

// « ETH2.S » → { base: 'ETH', kind: 'staking' } ; « ZEUR » → { base: 'EUR', kind: '' }
function krakenAssetCode(code: unknown) {
  const m = String(code || '').toUpperCase().match(/^([A-Z0-9]+?)(?:\.([A-Z]))?$/);
  if (!m) return null;
  const base = KRAKEN_ALIASES[m[1]] || m[1];
  return { base, kind: m[2] ? (KRAKEN_KINDS[m[2]] || 'autre') : '' };
}
// Réponse de BalanceEx (ou Balance) → { crypto: { BTC: { qty, parts: { staking: 0.5 } } }, cash: { EUR: 120.5 } }
interface KrakenCrypto { qty: number; parts: Record<string, number> }
interface KrakenParsed { crypto: Record<string, KrakenCrypto>; cash: Record<string, number> }
type KrakenBalanceResult = Record<string, string | number | { balance?: string | number } | null>;
function krakenParseBalances(result: KrakenBalanceResult | null | undefined): KrakenParsed {
  const crypto: Record<string, KrakenCrypto> = {}, cash: Record<string, number> = {};
  Object.entries(result || {}).forEach(([code, v]) => {
    const qty = +((v && typeof v === 'object' ? v.balance : v) ?? 0) || 0;
    const a = krakenAssetCode(code);
    if (!a || !(qty > 0) || KRAKEN_IGNORE.includes(a.base)) return;
    if (KRAKEN_FIAT.includes(a.base)) { cash[a.base] = +((cash[a.base] || 0) + qty).toFixed(2); return; }
    const c = crypto[a.base] ||= { qty: 0, parts: {} };
    c.qty += qty;
    if (a.kind) c.parts[a.kind] = (c.parts[a.kind] || 0) + qty;
  });
  return { crypto, cash };
}
// Nom d'une paire Kraken à demander (BTC s'écrit XBT, DOGE XDG chez Kraken)
const _krakenAlt = (base: string) => ({ BTC: 'XBT', DOGE: 'XDG' } as Record<string, string>)[base] || base;
// Cours d'un actif dans une réponse Ticker : la clé renvoyée peut être « XBTUSD » ou « XXBTZUSD »
type KrakenTickerResult = Record<string, { c?: (string | number)[] } | undefined>;
function krakenPriceOf(tickerResult: KrakenTickerResult | null | undefined, base: string, quote = 'USD') {
  const alt = _krakenAlt(base);
  for (const k of [alt + quote, 'X' + alt + 'Z' + quote, alt + 'Z' + quote, 'X' + alt + quote]) {
    const t = tickerResult && tickerResult[k];
    const p = t && Array.isArray(t.c) ? +t.c[0] : NaN;
    if (p > 0) return p;
  }
  return 0;
}
// Libellé d'une position : « Ethereum · dont 0,5 en staking »
function krakenName(base: string, c: KrakenCrypto) {
  const kinds = Object.entries(c.parts || {});
  const fmt = (q: number) => String(+q.toFixed(8)).replace('.', ',');
  const extra = kinds.length ? ' · dont ' + kinds.map(([k, q]) => fmt(q) + ' en ' + k).join(', ') : '';
  return (KRAKEN_NAMES[base] || base) + extra;
}

// ── Signature (WebCrypto, sur l'appareil) ──
const _krakenB64 = (b: ArrayBuffer) => { let s = ''; new Uint8Array(b).forEach(x => { s += String.fromCharCode(x); }); return btoa(s); };
const _krakenUnB64 = (s: string) => Uint8Array.from(atob(String(s).trim()), c => c.charCodeAt(0));
async function krakenSign(path: string, nonce: number | string, postData: string, secretB64: string, subtle: SubtleCrypto = crypto.subtle) {
  const enc = new TextEncoder();
  const hash = new Uint8Array(await subtle.digest('SHA-256', enc.encode(String(nonce) + postData)));
  const p = enc.encode(path), msg = new Uint8Array(p.length + hash.length);
  msg.set(p, 0); msg.set(hash, p.length);
  const key = await subtle.importKey('raw', _krakenUnB64(secretB64), { name: 'HMAC', hash: 'SHA-512' }, false, ['sign']);
  return _krakenB64(await subtle.sign('HMAC', key, msg));
}
// Nonce toujours croissant (exigé par Kraken pour une même clé). Rien n'est stocké : l'horloge en microsecondes suffit.
let _krakenNonce = 0;
function krakenNonce(now = Date.now()) { _krakenNonce = Math.max(now * 1000, _krakenNonce + 1); return _krakenNonce; }

// ── Erreurs ──
// Kraken répond 200 avec { error: ['EAPI:Invalid key'] } : on traduit
function krakenErrorFrom(errors: readonly string[] | null | undefined) {
  const e = (errors || []).join(' ');
  if (!e) return null;
  if (/Invalid key|Invalid signature/i.test(e)) return { status: 401, text: 'Clés refusées par Kraken : vérifiez la clé API et la clé privée' };
  if (/Permission denied/i.test(e)) return { status: 403, text: 'Accès refusé : la clé Kraken doit avoir la permission « Query Funds »' };
  if (/Invalid nonce/i.test(e)) return { status: 409, text: 'Kraken a refusé la demande (nonce) : réessayez dans un instant' };
  if (/Rate limit|Too many/i.test(e)) return { status: 429, text: 'Trop de requêtes vers Kraken : réessayez dans une minute' };
  if (/Temporary lockout/i.test(e)) return { status: 429, text: 'Kraken bloque temporairement cette clé : réessayez dans quelques minutes' };
  return { status: 502, text: 'Kraken : ' + e };
}
function krakenErrorText(status: number) {
  if (status === 401) return 'Clés refusées par Kraken : vérifiez la clé API et la clé privée';
  if (status === 403) return 'Accès refusé : la clé Kraken doit avoir la permission « Query Funds »';
  return '';
}

// ── Réseau ──
interface KrakenReply<T> { error?: string[]; result?: T }
async function krakenBalances(keys: LinkedKeys): Promise<KrakenBalanceResult> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const nonce = krakenNonce(), body = 'nonce=' + nonce;
    const sign = await krakenSign('/0/private/BalanceEx', nonce, body, keys.secret);
    const j = await linkedPost<KrakenReply<KrakenBalanceResult>>('kraken', 'balance', body, { 'API-Key': keys.apiKey, 'API-Sign': sign });
    const err = krakenErrorFrom(j && j.error);
    if (!err) return (j && j.result) || {};
    if (err.status === 409 && !attempt) continue;   // nonce refusé (deux appareils, horloge) : un seul nouvel essai
    throw Object.assign(new Error(err.text), { status: err.status });
  }
  return {};
}
// Cours en USD : une demande groupée ; si Kraken refuse une paire inconnue, une demande par actif
async function krakenPrices(bases: string[]) {
  const out: Record<string, number> = {};
  if (!bases.length) return out;
  const ask = async (list: string[]) => {
    const j = await linkedGet<KrakenReply<KrakenTickerResult>>('kraken', 'ticker', 'pairs=' + list.map(b => _krakenAlt(b) + 'USD').join(','), {});
    if (j && j.error && j.error.length) throw new Error(j.error.join(' '));
    return (j && j.result) || {};
  };
  try {
    const res = await ask(bases);
    bases.forEach(b => { out[b] = krakenPriceOf(res, b); });
  } catch (e) {
    for (const b of bases) { try { out[b] = krakenPriceOf(await ask([b]), b); } catch (e2) { out[b] = 0; } }
  }
  return out;
}
// Applique les soldes au compte (fonction pure sur acc) : positions en USD, liquidités par devise en régularisation du jour
function krakenApply(acc: AppAccount, parsed: KrakenParsed, prices: Record<string, number>, today: string, nowMs: number, recalc?: (h: AppHolding) => void) {
  const assets = Object.entries(parsed.crypto).map(([base, c]) => ({
    key: base, ticker: base, name: krakenName(base, c), type: 'Crypto', currency: 'USD', qty: +c.qty.toFixed(10), price: prices[base] || 0 }));
  linkedApplyQty(acc, assets, today, 'kraken', recalc);
  acc.cashflows = [];
  acc.cashAdjust = Object.keys(parsed.cash).length ? [{ id: 'kraken', date: today, balances: { ...parsed.cash } }] : [];
  const noPrice = assets.filter(a => !(a.price > 0)).map(a => a.ticker);
  acc.sync = { ...(acc.sync || {}), provider: 'kraken', lastSync: nowMs, error: '', ...(noPrice.length ? { warning: 'Cours introuvable chez Kraken : ' + noPrice.join(', ') } : { warning: '' }) };
}
const _krakenBusy = new Set<string>();
async function krakenSync(acc: AppAccount, { keys, quiet }: LinkedSyncOptions = {}) {
  if (!acc || !acc.sync || _krakenBusy.has(acc.id)) return false;
  keys = keys || linkedKeys(acc.id);
  if (!keys || !keys.apiKey || !keys.secret) { acc.sync.error = 'Clés Kraken absentes sur cet appareil : touchez « Kraken » sur le compte pour les saisir'; return false; }
  _krakenBusy.add(acc.id);
  try {
    const parsed = krakenParseBalances(await krakenBalances(keys));
    const prices = await krakenPrices(Object.keys(parsed.crypto));
    krakenApply(acc, parsed, prices, _dayKey(Date.now()), Date.now(), typeof recalcHolding === 'function' ? recalcHolding : undefined);
    acc.value = accTotal(acc);
    saveData();
    if (!quiet) toast('Kraken synchronisé ✓');
    return true;
  } catch (e) {
    acc.sync.error = (e instanceof Error && e.message) || String(e); saveData();
    if (!quiet) toast(acc.sync.error);
    return false;
  } finally { _krakenBusy.delete(acc.id); }
}
// Clé privée Kraken : base64 d'au moins 64 octets
const krakenSecretOk = (s: unknown) => /^[A-Za-z0-9+/]{40,}={0,2}$/.test(String(s || '').trim());

// Inscription dans le registre des services liés (js/services/linked.ts), sous garde
if (typeof LINKED_SERVICES !== 'undefined') LINKED_SERVICES.kraken = {
  label: 'Kraken', sub: 'Soldes, staking et Earn', bank: 'Kraken', currency: 'EUR', logo: 'K', accType: 'Crypto / Exchange',
  fields: [
    { id: 'apiKey', label: 'Clé API', placeholder: 'Clé publique', type: 'text' },
    { id: 'secret', label: 'Clé privée', placeholder: 'Clé privée (secret)', type: 'password' },
  ],
  steps: ['Kraken › <b>Paramètres › API › Créer une clé</b>', 'Cochez <b>Query Funds</b> seulement (ni Trade, ni Withdraw)', 'Copiez la <b>clé API</b> et la <b>clé privée</b>'],
  privacy: '<b>La clé privée ne quitte jamais votre téléphone.</b> Elle signe chaque demande ici même ; seule la signature passe par le proxy des cours.',
  keysFrom: input => { const o = typeof input === 'string' ? {} : input; return { apiKey: String(o.apiKey || '').trim(), secret: String(o.secret || '').trim() }; },
  keysReady: k => !!(k && k.apiKey && krakenSecretOk(k.secret)),
  keysProblem: k => !k || !k.apiKey ? 'Collez la clé API' : !k.secret ? 'Collez la clé privée' : !krakenSecretOk(k.secret) ? 'La clé privée ne semble pas complète : recopiez-la en entier' : '',
  maskKey: k => (k ? k.apiKey : undefined),
  sync: (acc, o) => krakenSync(acc, o),
  errorText: krakenErrorText,
};
