// ══════════════════════════════════════════════════════════════
// ADRESSES CRYPTO EN SELF-CUSTODY — soldes publics lus sur la blockchain
// Bitcoin (mempool.space, repli blockstream.info), Ethereum + jetons ERC-20 (Blockscout),
// Solana + jetons SPL (RPC public ; cours et noms des jetons : CoinGecko).
// Données sur le compte : acc.wallets = [{ chain: 'btc'|'eth'|'sol', address }],
// acc.walletSync = { at, error } — dans patrimoine-accounts, donc sauvegardées (adresses PUBLIQUES uniquement).
// Écran : js/screens/wallet.js.
// ══════════════════════════════════════════════════════════════

const WALLET_CHAINS = {
  btc: { label: 'Bitcoin', coin: 'BTC', name: 'Bitcoin', icon: '₿', cg: 'bitcoin', explorer: a => 'https://mempool.space/address/' + a },
  eth: { label: 'Ethereum', coin: 'ETH', name: 'Ethereum', icon: 'Ξ', cg: 'ethereum', evm: 'eth.blockscout.com', explorer: a => 'https://etherscan.io/address/' + a },
  // Réseaux compatibles Ethereum (même forme d'adresse 0x…) : l'ETH qu'ils contiennent s'ajoute à la position ETH ;
  // leurs jetons sont des positions distinctes (USDC-ARB…).
  arb: { label: 'Arbitrum', coin: 'ETH', name: 'Ethereum', icon: 'Ξ', cg: 'ethereum', evm: 'arbitrum.blockscout.com', nativeKey: 'eth', explorer: a => 'https://arbiscan.io/address/' + a },
  base: { label: 'Base', coin: 'ETH', name: 'Ethereum', icon: 'Ξ', cg: 'ethereum', evm: 'base.blockscout.com', nativeKey: 'eth', explorer: a => 'https://basescan.org/address/' + a },
  sol: { label: 'Solana', coin: 'SOL', name: 'Solana', icon: '◎', cg: 'solana', explorer: a => 'https://solscan.io/account/' + a },
};
const walletIsEvm = chain => !!(WALLET_CHAINS[chain] && WALLET_CHAINS[chain].evm);
const WALLET_MIN_USD = 1;          // un jeton reçu valant moins de 1 $ n'est pas ajouté (poussière, jetons publicitaires)
const WALLET_STALE_MS = 30 * 60e3; // au démarrage : resynchro si la dernière a plus de 30 min
const WALLET_SOL_RPC = ['https://solana-rpc.publicnode.com', 'https://api.mainnet-beta.solana.com'];
const WALLET_SPL_PROGRAMS = ['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'];
// Jetons Solana courants (évite un appel par jeton pour leur nom)
const WALLET_SPL_KNOWN = {
  EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: ['USDC', 'USD Coin'],
  Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB: ['USDT', 'Tether'],
  JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN: ['JUP', 'Jupiter'],
  DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263: ['BONK', 'Bonk'],
  jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL: ['JTO', 'Jito'],
  mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So: ['MSOL', 'Marinade staked SOL'],
  J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn: ['JITOSOL', 'Jito Staked SOL'],
};

const _B58 = '[1-9A-HJ-NP-Za-km-z]';
// Blockchain déduite de la forme de l'adresse (null si inconnue). Une adresse Solana courte commençant par 1 ou 3
// peut ressembler à une adresse Bitcoin : le choix reste modifiable dans la fenêtre.
function walletDetectChain(addr) {
  const a = String(addr || '').trim();
  if (/^0x[0-9a-fA-F]{40}$/.test(a)) return 'eth';
  if (/^bc1[02-9ac-hj-np-z]{11,71}$/i.test(a)) return 'btc';
  if (new RegExp('^[13]' + _B58 + '{25,34}$').test(a)) return 'btc';
  if (new RegExp('^' + _B58 + '{32,44}$').test(a)) return 'sol';
  return null;
}

// Message d'erreur d'une saisie, ou '' si l'adresse est utilisable sur cette blockchain
function walletAddressError(addr, chain) {
  const a = String(addr || '').trim();
  if (!a) return 'Colle une adresse publique';
  if (a.split(/\s+/).length >= 12) return 'Ceci ressemble à une phrase de récupération : ne la colle JAMAIS dans une application. Seule l\'adresse publique est nécessaire.';
  if (/^(xprv|yprv|zprv|tprv)/.test(a) || /^[0-9a-fA-F]{64}$/.test(a) || /^0x[0-9a-fA-F]{64}$/.test(a)) return 'Ceci ressemble à une clé PRIVÉE : ne la colle jamais. Seule l\'adresse publique est nécessaire.';
  if (/^[xyzt]pub/.test(a)) return 'Les clés publiques étendues (xpub, zpub…) ne sont pas prises en charge : colle une adresse (bc1…, 1…, 3…).';
  if (!WALLET_CHAINS[chain]) return 'Choisis la blockchain';
  const ok = walletIsEvm(chain) ? /^0x[0-9a-fA-F]{40}$/.test(a)
    : chain === 'btc' ? (/^bc1[02-9ac-hj-np-z]{11,71}$/i.test(a) || new RegExp('^[13]' + _B58 + '{25,34}$').test(a))
    : new RegExp('^' + _B58 + '{32,44}$').test(a);
  return ok ? '' : `Ce n'est pas une adresse ${WALLET_CHAINS[chain].label} valide`;
}

// Forme de comparaison (doublons) : Ethereum et bc1 insensibles à la casse ; base58 sensible
function walletSameAddress(a, b) {
  const n = x => { const s = String(x || '').trim(); return /^(0x|bc1)/i.test(s) ? s.toLowerCase() : s; };
  return n(a) === n(b);
}
function walletShort(addr) { const a = String(addr || ''); return a.length > 14 ? a.slice(0, 6) + '…' + a.slice(-4) : a; }

// Entier (chaîne, unités de base) → nombre décimal, sans passer par un flottant énorme
function walletUnits(raw, decimals) {
  const s = String(raw ?? '0').replace(/^0+(?=\d)/, '');
  const d = Number(decimals) || 0;
  if (!/^\d+$/.test(s)) return 0;
  if (!d) return Number(s);
  const p = s.padStart(d + 1, '0');
  return Number(p.slice(0, -d) + '.' + p.slice(-d));
}

// ── Lecture des réponses (fonctions pures) ──
// Un actif = { key, chain, contract, symbol, name, qty, price? }  (key : 'btc', 'eth:0x…', 'sol:<mint>'…)
function walletParseBtc(j) {
  const c = (j && j.chain_stats) || {}, m = (j && j.mempool_stats) || {};
  const sats = (+c.funded_txo_sum || 0) - (+c.spent_txo_sum || 0) + (+m.funded_txo_sum || 0) - (+m.spent_txo_sum || 0);
  return [{ key: 'btc', chain: 'btc', contract: null, symbol: 'BTC', name: 'Bitcoin', qty: Math.max(0, sats) / 1e8 }];
}
function walletParseEth(addrJson, tokensJson, chain = 'eth') {
  const c = WALLET_CHAINS[chain] || WALLET_CHAINS.eth, nk = c.nativeKey || chain;
  const out = [{ key: nk, chain: nk, contract: null, symbol: c.coin, name: c.name, qty: walletUnits(addrJson && addrJson.coin_balance, 18),
    price: +(addrJson && addrJson.exchange_rate) || undefined }];
  (Array.isArray(tokensJson) ? tokensJson : []).forEach(t => {
    const tk = t && t.token;
    if (!tk || tk.type !== 'ERC-20' || !tk.address_hash) return;
    if (tk.reputation && tk.reputation !== 'ok') return;     // jetons signalés (arnaques, spam)
    const price = +tk.exchange_rate;
    if (!(price > 0)) return;                                // sans cours de marché : ignoré
    out.push({ key: chain + ':' + tk.address_hash.toLowerCase(), chain, contract: tk.address_hash.toLowerCase(),
      symbol: String(tk.symbol || '?').toUpperCase(), name: tk.name || tk.symbol || 'Jeton ERC-20',
      qty: walletUnits(t.value, tk.decimals), price });
  });
  return out;
}
// Solana : solde en lamports + comptes de jetons (jsonParsed) → actifs (cours et noms ajoutés ensuite)
function walletParseSol(balanceRes, tokenResults) {
  const out = [{ key: 'sol', chain: 'sol', contract: null, symbol: 'SOL', name: 'Solana', qty: ((balanceRes && balanceRes.value) || 0) / 1e9 }];
  const byMint = {};
  (tokenResults || []).forEach(r => ((r && r.value) || []).forEach(acc => {
    const info = acc && acc.account && acc.account.data && acc.account.data.parsed && acc.account.data.parsed.info;
    const amt = info && info.tokenAmount;
    if (!info || !info.mint || !amt) return;
    const q = amt.uiAmountString != null ? +amt.uiAmountString : walletUnits(amt.amount, amt.decimals);
    if (!(q > 0) || amt.decimals === 0) return;              // décimales 0 : NFT
    byMint[info.mint] = (byMint[info.mint] || 0) + q;
  }));
  Object.entries(byMint).forEach(([mint, qty]) => {
    const k = WALLET_SPL_KNOWN[mint];
    out.push({ key: 'sol:' + mint, chain: 'sol', contract: mint, symbol: k ? k[0] : null, name: k ? k[1] : null, qty });
  });
  return out;
}

// Somme des actifs de plusieurs adresses (même clé = même actif)
function walletMerge(lists) {
  const m = new Map();
  lists.flat().forEach(a => {
    const cur = m.get(a.key);
    if (cur) { cur.qty += a.qty; if (a.price && !cur.price) cur.price = a.price; if (a.symbol && !cur.symbol) { cur.symbol = a.symbol; cur.name = a.name; } }
    else m.set(a.key, { ...a });
  });
  return [...m.values()];
}

// Ticker d'un jeton : son symbole, sauf collision (autre actif du compte, crypto connue de CoinGecko ou titre de la base)
// → « SYMBOLE-ETH » / « SYMBOLE-SOL », pour qu'aucun autre cours ne s'y applique par erreur.
function walletTicker(acc, asset, cgIds, secDb) {
  if (!asset.contract) return WALLET_CHAINS[asset.chain].coin;
  const base = String(asset.symbol || 'JETON').toUpperCase().replace(/[^A-Z0-9.]/g, '').slice(0, 12) || 'JETON';
  const clash = t => (acc.holdings || []).some(h => h.ticker === t && !(h.wallet && h.wallet.key === asset.key))
    || (cgIds && cgIds[t]) || (secDb && secDb[t]);
  if (!clash(base)) return base;
  const alt = base + '-' + asset.chain.toUpperCase();
  return clash(alt) ? alt + '-' + asset.contract.slice(-4).toUpperCase() : alt;
}

// Aligne les positions du compte sur les actifs lus (fonction pure sur acc ; aucune écriture disque).
// - quantité différente → mouvement de transfert (achat si elle augmente, vente si elle baisse) au cours du jour ;
// - nouvel actif : position créée s'il vaut au moins WALLET_MIN_USD (jetons de poussière ignorés) ;
// - actif suivi disparu (solde à 0, adresse retirée) → vendu entièrement (position soldée, historique conservé).
// Renvoie { added, changed, removed }.
function walletApply(acc, assets, today, opts = {}) {
  const cgIds = opts.cgIds || {}, secDb = opts.secDb || {}, recalc = opts.recalc || (() => {});
  const res = { added: 0, changed: 0, removed: 0 };
  const seen = new Set();
  const eps = q => Math.max(1e-9, Math.abs(q) * 1e-9);
  assets.forEach(a => {
    seen.add(a.key);
    let h = (acc.holdings || []).find(x => x.wallet && x.wallet.key === a.key), isNew = false;
    if (!h && !a.contract) {   // BTC / ETH / SOL saisis à la main dans ce compte : repris par la synchro
      h = (acc.holdings || []).find(x => !x.wallet && x.ticker === WALLET_CHAINS[a.chain].coin);
      if (h) h.wallet = { key: a.key, chain: a.chain, contract: null };
    }
    const price = a.price > 0 ? a.price : (h && h.currentPrice) || 0;
    if (!h) {
      if (!(a.qty > 0) || (a.contract && !(a.qty * price >= WALLET_MIN_USD))) return;
      const ticker = walletTicker(acc, a, cgIds, secDb);
      h = { id: ticker + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), ticker,
        name: a.name || ticker, type: 'Crypto', sector: 'Crypto', country: '—', currency: 'USD',
        currentPrice: price, transactions: [], wallet: { key: a.key, chain: a.chain, contract: a.contract || null },
        quantity: 0, avgBuyPrice: 0, value: 0, pnl: 0, pnlPct: 0, pnlRef: 0, valueRef: 0 };
      (acc.holdings = acc.holdings || []).push(h);
      res.added++; isNew = true;
    } else if (a.name && h.wallet.contract && (!h.name || h.name === h.ticker)) h.name = a.name;
    if (price > 0) { h.currentPrice = price; h.priceAt = Date.now(); }
    const held = (h.transactions || []).reduce((s, t) => s + (t.type === 'BUY' ? +t.qty : t.type === 'SELL' ? -t.qty : 0), 0);
    const diff = a.qty - held;
    if (Math.abs(diff) > eps(a.qty)) {
      (h.transactions = h.transactions || []).push({ date: today, type: diff > 0 ? 'BUY' : 'SELL', qty: +Math.abs(diff).toFixed(10), price: price || 0, wallet: true });
      if (!isNew) res.changed++;
    }
    recalc(h);
  });
  // Actifs suivis absents de la lecture : solde à zéro
  (acc.holdings || []).forEach(h => {
    if (!h.wallet || seen.has(h.wallet.key)) return;
    const held = (h.transactions || []).reduce((s, t) => s + (t.type === 'BUY' ? +t.qty : t.type === 'SELL' ? -t.qty : 0), 0);
    if (held > 1e-12) { h.transactions.push({ date: today, type: 'SELL', qty: +held.toFixed(10), price: h.currentPrice || 0, wallet: true }); res.removed++; recalc(h); }
  });
  return res;
}

// ── Réseau ──
async function _walletJson(url, init) {
  const r = await fetch(url, { ...(init || {}), signal: AbortSignal.timeout(12000) });
  if (!r.ok) { const e = new Error('HTTP ' + r.status); e.status = r.status; throw e; }
  return r.json();
}
async function _walletSolRpc(method, params) {
  let last;
  for (const url of WALLET_SOL_RPC) {
    try {
      const j = await _walletJson(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
      if (j.error) throw new Error(j.error.message || 'RPC');
      return j.result;
    } catch (e) { last = e; }
  }
  throw last;
}
async function walletFetchAddress(w) {
  if (w.chain === 'btc') {
    let j;
    try { j = await _walletJson('https://mempool.space/api/address/' + w.address); }
    catch (e) { j = await _walletJson('https://blockstream.info/api/address/' + w.address); }
    return walletParseBtc(j);
  }
  if (walletIsEvm(w.chain)) {
    const base = 'https://' + WALLET_CHAINS[w.chain].evm + '/api/v2/addresses/' + w.address;
    const a = await _walletJson(base);
    let t = [];
    try { t = await _walletJson(base + '/token-balances'); } catch (e) { /* jetons indisponibles : ETH seul */ }
    return walletParseEth(a, t, w.chain);
  }
  if (w.chain === 'sol') {
    const bal = await _walletSolRpc('getBalance', [w.address]);
    const toks = [];
    for (const programId of WALLET_SPL_PROGRAMS) {
      try { toks.push(await _walletSolRpc('getTokenAccountsByOwner', [w.address, { programId }, { encoding: 'jsonParsed' }])); } catch (e) { /* jetons indisponibles */ }
    }
    return walletParseSol(bal, toks);
  }
  throw new Error('blockchain inconnue');
}
// Cours manquants (BTC, SOL, jetons Solana) et noms des jetons Solana inconnus : CoinGecko
async function walletPrice(assets) {
  const natives = [...new Set(assets.filter(a => !a.contract && !(a.price > 0)).map(a => WALLET_CHAINS[a.chain].cg))];
  if (natives.length) {
    try {
      const j = await _walletJson('https://api.coingecko.com/api/v3/simple/price?ids=' + natives.join(',') + '&vs_currencies=usd');
      assets.forEach(a => { if (!a.contract && !(a.price > 0)) a.price = j[WALLET_CHAINS[a.chain].cg]?.usd; });
    } catch (e) { /* cours précédent conservé */ }
  }
  const spl = assets.filter(a => a.chain === 'sol' && a.contract);
  if (spl.length) {
    try {
      const j = await _walletJson('https://api.coingecko.com/api/v3/simple/token_price/solana?vs_currencies=usd&contract_addresses=' + spl.map(a => a.contract).join(','));
      spl.forEach(a => { const p = j[a.contract]?.usd ?? j[a.contract.toLowerCase()]?.usd; if (p > 0) a.price = p; });
    } catch (e) { /* jetons sans cours : non ajoutés */ }
    for (const a of spl.filter(a => !a.symbol && a.price > 0 && a.qty * a.price >= WALLET_MIN_USD).slice(0, 5)) {
      try { const j = await _walletJson('https://api.coingecko.com/api/v3/coins/solana/contract/' + a.contract); a.symbol = String(j.symbol || '').toUpperCase() || null; a.name = j.name || null; } catch (e) { /* nom inconnu */ }
    }
    spl.forEach(a => { if (!a.symbol) { a.symbol = 'SPL-' + a.contract.slice(0, 4).toUpperCase(); a.name = a.name || 'Jeton Solana ' + walletShort(a.contract); } });
  }
  return assets;
}
// Messages lisibles
function walletErrorText(e) {
  if (e && e.status === 429) return 'trop de requêtes, réessaie dans une minute';
  if (e && e.status) return 'service indisponible (' + e.status + ')';
  return 'pas de réponse du réseau';
}

// Synchronise un compte : lit toutes ses adresses, aligne les positions. Ne fait rien (et garde le dernier état) si une
// adresse n'a pas pu être lue, pour ne jamais « vendre » à tort ce qui n'a simplement pas été lu.
async function walletSyncAccount(acc, opts = {}) {
  if (!acc || !(acc.wallets || []).length) return { ok: false, skipped: true };
  const today = opts.today || new Date().toISOString().slice(0, 10);
  try {
    const lists = [];
    for (const w of acc.wallets) {
      try { lists.push(await walletFetchAddress(w)); }
      catch (e) { throw Object.assign(new Error(`${WALLET_CHAINS[w.chain]?.label || w.chain} ${walletShort(w.address)} : ${walletErrorText(e)}`), { status: e.status }); }
    }
    const assets = await walletPrice(walletMerge(lists));
    const res = walletApply(acc, assets, today, {
      cgIds: typeof CG_IDS !== 'undefined' ? CG_IDS : {}, secDb: typeof SECURITIES_DB !== 'undefined' ? SECURITIES_DB : {},
      recalc: typeof recalcHolding === 'function' ? recalcHolding : undefined,
    });
    acc.walletSync = { at: Date.now() };
    if (typeof accTotal === 'function') acc.value = accTotal(acc);
    return { ok: true, ...res };
  } catch (e) {
    acc.walletSync = { ...(acc.walletSync || {}), error: e.message || String(e), errorAt: Date.now() };
    return { ok: false, error: acc.walletSync.error };
  }
}
