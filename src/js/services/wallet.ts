// ══════════════════════════════════════════════════════════════
// ADRESSES CRYPTO EN SELF-CUSTODY — soldes publics lus sur la blockchain
// Bitcoin (mempool.space, repli blockstream.info), Ethereum + jetons ERC-20 (Blockscout),
// Solana + jetons SPL (RPC public ; cours et noms des jetons : CoinGecko).
// Données sur le compte : acc.wallets = [{ chain: 'btc'|'eth'|'sol', address }],
// acc.walletSync = { at, error } — dans patrimoine-accounts, donc sauvegardées (adresses PUBLIQUES uniquement).
// Écran : js/screens/wallet.js.
// ══════════════════════════════════════════════════════════════

interface WalletAddress { chain: string; address: string; found?: string[] }
interface WalletAsset {
  key: string;
  chain: string;
  contract: string | null;
  symbol: string | null;
  name: string | null;
  qty: number;
  net?: string;
  cg?: string;
  price?: number;
}
interface WalletEvmNetwork {
  label: string;
  native: { key: string; symbol: string; name: string; cg: string };
  rpc: string[];
  bs?: string;
  tokens: [string, string, number, string, string][];
}
interface BitcoinAddressData {
  chain_stats?: { funded_txo_sum?: number; spent_txo_sum?: number };
  mempool_stats?: { funded_txo_sum?: number; spent_txo_sum?: number };
}
interface BlockscoutAddress { coin_balance?: string; exchange_rate?: string | number }
interface BlockscoutToken {
  value: string;
  token?: { type: string; address_hash: string; reputation?: string; exchange_rate?: string; symbol?: string; name?: string; decimals: string | number };
}
interface EvmBalance { id: number; error?: unknown; result?: string }
interface SolanaBalance { value: number }
interface SolanaTokenAccounts {
  value?: { account?: { data?: { parsed?: { info?: { mint: string; tokenAmount?: { uiAmountString?: string; amount: string; decimals: number } } } } } }[];
}
interface WalletSnapshot { assets: WalletAsset[]; failed: string[]; found?: string[]; multi?: boolean }
// Valeur lue par réseau (aperçu avant création, carte du compte)
interface WalletNetValue { net: string; label: string; usd: number; symbols: string[] }
// Réponse ankr_getAccountBalance (par le proxy des cours, ?api=evm)
interface AnkrBalanceReply {
  error?: unknown;
  result?: { assets?: { blockchain?: string; balance?: string | number; tokenPrice?: string | number; tokenSymbol?: string; tokenName?: string; tokenType?: string; contractAddress?: string }[] };
}
interface WalletApplyOptions {
  cgIds?: Record<string, unknown>;
  secDb?: Record<string, unknown>;
  recalc?(holding: AppHolding): void;
  frozen?(key: string): boolean;
}

const WALLET_CHAINS: Record<string, { label: string; icon: string; explorer(address: string): string; net?: string }> = {
  btc: { label: 'Bitcoin', icon: '₿', explorer: a => 'https://mempool.space/address/' + a },
  // Une adresse 0x… est la même sur tous les réseaux compatibles Ethereum : elle est lue sur TOUS (WALLET_EVM_NETS),
  // comme un scanner multi-réseaux. Les réseaux vides ne créent rien.
  evm: { label: 'Ethereum & réseaux EVM', icon: 'Ξ', explorer: a => 'https://debank.com/profile/' + a },
  sol: { label: 'Solana', icon: '◎', explorer: a => 'https://solscan.io/account/' + a },
  // Anciennes saisies « un seul réseau » (aperçu 1.11.146-147) : toujours lues, sur ce réseau seulement
  eth: { label: 'Ethereum', icon: 'Ξ', net: 'eth', explorer: a => 'https://etherscan.io/address/' + a },
  arb: { label: 'Arbitrum', icon: 'Ξ', net: 'arb', explorer: a => 'https://arbiscan.io/address/' + a },
  base: { label: 'Base', icon: 'Ξ', net: 'base', explorer: a => 'https://basescan.org/address/' + a },
};
const walletIsEvm = (chain: string) => chain === 'evm' || !!(WALLET_CHAINS[chain] && WALLET_CHAINS[chain].net);
const _ETH = { key: 'eth', symbol: 'ETH', name: 'Ethereum', cg: 'ethereum' };
// Réseaux EVM lus pour une adresse 0x… : solde natif par RPC public (repli sur un 2e point d'accès) ; jetons par Blockscout
// quand le réseau en a une instance ouverte (liste complète), sinon par une liste de jetons courants (balanceOf).
// Jeton : [symbole, contrat, décimales, id CoinGecko, nom]
const WALLET_EVM_NETS: Record<string, WalletEvmNetwork> = {
  eth: { label: 'Ethereum', native: _ETH, bs: 'eth.blockscout.com', rpc: ['https://ethereum-rpc.publicnode.com', 'https://cloudflare-eth.com'], tokens: [
    ['USDC', '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48', 6, 'usd-coin', 'USD Coin'], ['USDT', '0xdac17f958d2ee523a2206206994597c13d831ec7', 6, 'tether', 'Tether'],
    ['DAI', '0x6b175474e89094c44da98b954eedeac495271d0f', 18, 'dai', 'Dai'], ['WETH', '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2', 18, 'weth', 'Wrapped Ether'],
    ['WBTC', '0x2260fac5e5542a773aa44fbcfedf7c193bc2c599', 8, 'wrapped-bitcoin', 'Wrapped Bitcoin'], ['LINK', '0x514910771af9ca656af840dff83e8264ecf986ca', 18, 'chainlink', 'Chainlink'],
    ['STETH', '0xae7ab96520de3a18e5e111b5eaab095312d7fe84', 18, 'staked-ether', 'Lido Staked ETH']] },
  arb: { label: 'Arbitrum', native: _ETH, rpc: ['https://arbitrum-one-rpc.publicnode.com', 'https://arb1.arbitrum.io/rpc'], tokens: [
    ['USDC', '0xaf88d065e77c8cc2239327c5edb3a432268e5831', 6, 'usd-coin', 'USD Coin'], ['USDC.E', '0xff970a61a04b1ca14834a43f5de4533ebddb5cc8', 6, 'usd-coin', 'USD Coin (bridgé)'],
    ['USDT', '0xfd086bc7cd5c481dcc9c85ebe478a1c0b69fcbb9', 6, 'tether', 'Tether'], ['DAI', '0xda10009cbd5d07dd0cecc66161fc93d7c9000da1', 18, 'dai', 'Dai'],
    ['WETH', '0x82af49447d8a07e3bd95bd0d56f35241523fbab1', 18, 'weth', 'Wrapped Ether'], ['WBTC', '0x2f2a2543b76a4166549f7aab2e75bef0aefc5b0f', 8, 'wrapped-bitcoin', 'Wrapped Bitcoin'],
    ['ARB', '0x912ce59144191c1204e64559fe8253a0e49e6548', 18, 'arbitrum', 'Arbitrum'], ['GMX', '0xfc5a1a6eb076a2c7ad06ed22c90d7e710e35ad0a', 18, 'gmx', 'GMX']] },
  base: { label: 'Base', native: _ETH, rpc: ['https://base-rpc.publicnode.com', 'https://mainnet.base.org'], tokens: [
    ['USDC', '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913', 6, 'usd-coin', 'USD Coin'], ['WETH', '0x4200000000000000000000000000000000000006', 18, 'weth', 'Wrapped Ether'],
    ['DAI', '0x50c5725949a6f0c72e6c4a641f24049a917db0cb', 18, 'dai', 'Dai'], ['CBBTC', '0xcbb7c0000ab88b473b1f5afd9ef808440eed33bf', 8, 'coinbase-wrapped-btc', 'Coinbase Wrapped BTC'],
    ['AERO', '0x940181a94a35a4569e4529a3cdfb74e38fd98631', 18, 'aerodrome-finance', 'Aerodrome']] },
  op: { label: 'Optimism', native: _ETH, bs: 'explorer.optimism.io', rpc: ['https://optimism-rpc.publicnode.com', 'https://mainnet.optimism.io'], tokens: [
    ['USDC', '0x0b2c639c533813f4aa9d7837caf62653d097ff85', 6, 'usd-coin', 'USD Coin'], ['USDT', '0x94b008aa00579c1307b0ef2c499ad98a8ce58e58', 6, 'tether', 'Tether'],
    ['DAI', '0xda10009cbd5d07dd0cecc66161fc93d7c9000da1', 18, 'dai', 'Dai'], ['WETH', '0x4200000000000000000000000000000000000006', 18, 'weth', 'Wrapped Ether'],
    ['OP', '0x4200000000000000000000000000000000000042', 18, 'optimism', 'Optimism']] },
  pol: { label: 'Polygon', native: { key: 'pol', symbol: 'POL', name: 'Polygon', cg: 'polygon-ecosystem-token' }, rpc: ['https://polygon-bor-rpc.publicnode.com', 'https://polygon-rpc.com'], tokens: [
    ['USDC', '0x3c499c542cef5e3811e1192ce70d8cc03d5c3359', 6, 'usd-coin', 'USD Coin'], ['USDC.E', '0x2791bca1f2de4661ed88a30c99a7a9449aa84174', 6, 'usd-coin', 'USD Coin (bridgé)'],
    ['USDT', '0xc2132d05d31c914a87c6611c10748aeb04b58e8f', 6, 'tether', 'Tether'], ['WETH', '0x7ceb23fd6bc0add59e62ac25578270cff1b9f619', 18, 'weth', 'Wrapped Ether'],
    ['WBTC', '0x1bfd67037b42cf73acf2047067bd4f2c47d9bfd6', 8, 'wrapped-bitcoin', 'Wrapped Bitcoin']] },
  bnb: { label: 'BNB Chain', native: { key: 'bnb', symbol: 'BNB', name: 'BNB', cg: 'binancecoin' }, rpc: ['https://bsc-rpc.publicnode.com', 'https://bsc-dataseed.binance.org'], tokens: [
    ['USDT', '0x55d398326f99059ff775485246999027b3197955', 18, 'tether', 'Tether'], ['USDC', '0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d', 18, 'usd-coin', 'USD Coin'],
    ['ETH', '0x2170ed0880ac9a755fd29b2688956bd959f933f8', 18, 'ethereum', 'Ether (BNB Chain)'], ['BTCB', '0x7130d2a12b9bcbfae4f2634d864a1ee1ce3ead9c', 18, 'bitcoin', 'Bitcoin BEP-20']] },
};
// Lecture « tous réseaux » par le proxy des cours (?api=evm, Ankr Advanced API, clé détenue par le proxy) : une trentaine de
// réseaux EVM en un appel. Noms Ankr → clés de l'app (les 6 réseaux lus aussi un par un gardent leur clé : mêmes positions
// quelle que soit la source). Sans clé sur le proxy (501) ou sans réponse : lecture réseau par réseau (WALLET_EVM_NETS).
const WALLET_ANKR_NETS: Record<string, string> = { eth: 'eth', arbitrum: 'arb', base: 'base', optimism: 'op', polygon: 'pol', bsc: 'bnb' };
const WALLET_NET_LABELS: Record<string, string> = { avalanche: 'Avalanche', linea: 'Linea', scroll: 'Scroll', zksync_era: 'zkSync Era', fantom: 'Fantom', gnosis: 'Gnosis',
  mantle: 'Mantle', blast: 'Blast', polygon_zkevm: 'Polygon zkEVM', celo: 'Celo', taiko: 'Taiko', xlayer: 'X Layer', moonbeam: 'Moonbeam', syscoin: 'Syscoin',
  telos: 'Telos', flare: 'Flare', kaia: 'Kaia', sonic: 'Sonic', unichain: 'Unichain', zora: 'Zora', mode: 'Mode', b2: 'B²', bob: 'BOB', swell: 'Swell' };
const WALLET_NATIVE_CG: Record<string, string> = { ETH: 'ethereum', POL: 'polygon-ecosystem-token', MATIC: 'polygon-ecosystem-token', BNB: 'binancecoin', AVAX: 'avalanche-2' };
// Libellé d'un réseau (clé de l'app ou nom Ankr)
function walletNetLabel(n: string) {
  return (WALLET_EVM_NETS[n] && WALLET_EVM_NETS[n].label) || WALLET_NET_LABELS[n] || (WALLET_CHAINS[n] && WALLET_CHAINS[n].label)
    || String(n || '').replace(/_/g, ' ').replace(/^./, c => c.toUpperCase());
}
// Réponse ankr_getAccountBalance → { assets, found } (cours en USD fournis ; jetons sans cours ignorés)
function walletParseAnkr(j: AnkrBalanceReply | null | undefined) {
  if (!j || j.error || !j.result || !Array.isArray(j.result.assets)) throw new Error('réponse multi-réseaux illisible');
  const assets: WalletAsset[] = [], found = new Set<string>();
  j.result.assets.forEach(t => {
    const net = WALLET_ANKR_NETS[t.blockchain || ''] || String(t.blockchain || '').toLowerCase();
    const qty = +(t.balance ?? 0), price = +(t.tokenPrice ?? 0);
    if (!net || !(qty > 0)) return;
    const sym = String(t.tokenSymbol || '?').toUpperCase();
    if (t.tokenType === 'NATIVE' || !t.contractAddress) {
      const key = sym === 'ETH' ? 'eth' : sym.toLowerCase();
      assets.push({ key, chain: key, net, contract: null, symbol: sym, name: sym === 'ETH' ? 'Ethereum' : (t.tokenName || sym), cg: WALLET_NATIVE_CG[sym], qty, ...(price > 0 ? { price } : {}) });
    } else {
      if (!(price > 0)) return;
      const c = String(t.contractAddress).toLowerCase();
      assets.push({ key: net + ':' + c, chain: net, net, contract: c, symbol: sym, name: t.tokenName || sym, qty, price });
    }
    found.add(net);
  });
  return { assets, found: [...found] };
}
const walletEvmNets = (chain: string): string[] => chain === 'evm' ? Object.keys(WALLET_EVM_NETS) : WALLET_CHAINS[chain] && WALLET_CHAINS[chain].net ? [WALLET_CHAINS[chain].net!] : [];
const WALLET_MIN_USD = 1;          // un jeton reçu valant moins de 1 $ n'est pas ajouté (poussière, jetons publicitaires)
const WALLET_STALE_MS = 30 * 60e3; // au démarrage : resynchro si la dernière a plus de 30 min
const WALLET_SOL_RPC = ['https://solana-rpc.publicnode.com', 'https://api.mainnet-beta.solana.com'];
const WALLET_SPL_PROGRAMS = ['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'];
// Jetons Solana courants (évite un appel par jeton pour leur nom)
const WALLET_SPL_KNOWN: Record<string, [string, string]> = {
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
function walletDetectChain(addr: string) {
  const a = String(addr || '').trim();
  if (/^0x[0-9a-fA-F]{40}$/.test(a)) return 'evm';
  if (/^bc1[02-9ac-hj-np-z]{11,71}$/i.test(a)) return 'btc';
  if (new RegExp('^[13]' + _B58 + '{25,34}$').test(a)) return 'btc';
  if (new RegExp('^' + _B58 + '{32,44}$').test(a)) return 'sol';
  return null;
}

// Message d'erreur d'une saisie, ou '' si l'adresse est utilisable sur cette blockchain
function walletAddressError(addr: string, chain: string) {
  const a = String(addr || '').trim();
  if (!a) return 'Collez une adresse publique';
  if (a.split(/\s+/).length >= 12) return 'Ceci ressemble à une phrase de récupération : ne la collez JAMAIS dans une application. Seule l\'adresse publique est nécessaire.';
  if (/^(xprv|yprv|zprv|tprv)/.test(a) || /^[0-9a-fA-F]{64}$/.test(a) || /^0x[0-9a-fA-F]{64}$/.test(a)) return 'Ceci ressemble à une clé PRIVÉE : ne la collez jamais. Seule l\'adresse publique est nécessaire.';
  if (/^[xyzt]pub/.test(a)) return 'Les clés publiques étendues (xpub, zpub…) ne sont pas prises en charge : collez une adresse (bc1…, 1…, 3…).';
  if (!WALLET_CHAINS[chain]) return 'Choisissez la blockchain';
  const ok = walletIsEvm(chain) ? /^0x[0-9a-fA-F]{40}$/.test(a)
    : chain === 'btc' ? (/^bc1[02-9ac-hj-np-z]{11,71}$/i.test(a) || new RegExp('^[13]' + _B58 + '{25,34}$').test(a))
    : new RegExp('^' + _B58 + '{32,44}$').test(a);
  return ok ? '' : `Ce n'est pas une adresse ${chain === 'evm' ? 'Ethereum (0x…)' : WALLET_CHAINS[chain].label} valide`;
}

// Forme de comparaison (doublons) : Ethereum et bc1 insensibles à la casse ; base58 sensible
function walletSameAddress(a: string, b: string) {
  const n = (x: string) => { const s = String(x || '').trim(); return /^(0x|bc1)/i.test(s) ? s.toLowerCase() : s; };
  return n(a) === n(b);
}
function walletShort(addr: string) { const a = String(addr || ''); return a.length > 14 ? a.slice(0, 6) + '…' + a.slice(-4) : a; }

// Entier (chaîne, unités de base) → nombre décimal, sans passer par un flottant énorme
function walletUnits(raw: unknown, decimals: string | number) {
  const s = String(raw ?? '0').replace(/^0+(?=\d)/, '');
  const d = Number(decimals) || 0;
  if (!/^\d+$/.test(s)) return 0;
  if (!d) return Number(s);
  const p = s.padStart(d + 1, '0');
  return Number(p.slice(0, -d) + '.' + p.slice(-d));
}

// ── Lecture des réponses (fonctions pures) ──
// Un actif = { key, chain, contract, symbol, name, qty, price? }  (key : 'btc', 'eth:0x…', 'sol:<mint>'…)
function walletParseBtc(j: BitcoinAddressData): WalletAsset[] {
  const c = (j && j.chain_stats) || {}, m = (j && j.mempool_stats) || {};
  const sats = (Number(c.funded_txo_sum) || 0) - (Number(c.spent_txo_sum) || 0) + (Number(m.funded_txo_sum) || 0) - (Number(m.spent_txo_sum) || 0);
  return [{ key: 'btc', chain: 'btc', contract: null, symbol: 'BTC', name: 'Bitcoin', cg: 'bitcoin', qty: Math.max(0, sats) / 1e8 }];
}
// Réseau EVM : solde natif (wei) + jetons. Natif = même clé sur tous les réseaux où c'est de l'ETH (Arbitrum, Base…
// s'ajoutent à la position ETH) ; jeton = clé « réseau:contrat ».
function _walletNative(net: string, wei: unknown, price = 0): WalletAsset {
  const n = WALLET_EVM_NETS[net].native;
  return { key: n.key, chain: n.key, net, contract: null, symbol: n.symbol, name: n.name, cg: n.cg, qty: walletUnits(wei, 18), ...(price > 0 ? { price } : {}) };
}
// Blockscout : /addresses/{a} et /token-balances
function walletParseBlockscout(net: string, addrJson: BlockscoutAddress, tokensJson: BlockscoutToken[]) {
  const out = [_walletNative(net, addrJson && addrJson.coin_balance, Number(addrJson && addrJson.exchange_rate))];
  (Array.isArray(tokensJson) ? tokensJson : []).forEach(t => {
    const tk = t && t.token;
    if (!tk || tk.type !== 'ERC-20' || !tk.address_hash) return;
    if (tk.reputation && tk.reputation !== 'ok') return;     // jetons signalés (arnaques, spam)
    const price = Number(tk.exchange_rate);
    if (!(price > 0)) return;                                // sans cours de marché : ignoré
    out.push({ key: net + ':' + tk.address_hash.toLowerCase(), chain: net, net, contract: tk.address_hash.toLowerCase(),
      symbol: String(tk.symbol || '?').toUpperCase(), name: tk.name || tk.symbol || 'Jeton ERC-20', qty: walletUnits(t.value, tk.decimals), price });
  });
  return out;
}
// RPC : réponses d'un lot [eth_getBalance (id 0), eth_call balanceOf (id i+1 pour le jeton i)]
function walletParseEvmRpc(net: string, batch: EvmBalance[] | EvmBalance) {
  const by: Record<number, EvmBalance> = {}; (Array.isArray(batch) ? batch : [batch]).forEach(r => { if (r && r.id != null) by[r.id] = r; });
  if (!by[0] || by[0].error || by[0].result == null) throw new Error('RPC ' + net);
  const hexInt = (h?: string) => { try { return BigInt(h && h !== '0x' ? h : '0x0').toString(); } catch (e) { return '0'; } };
  const out = [_walletNative(net, hexInt(by[0].result))];
  WALLET_EVM_NETS[net].tokens.forEach(([symbol, contract, dec, cg, name], i) => {
    const r = by[i + 1]; if (!r || r.error) return;
    const qty = walletUnits(hexInt(r.result), dec);
    if (qty > 0) out.push({ key: net + ':' + contract, chain: net, net, contract, symbol, name, cg, qty });
  });
  return out;
}
function walletEvmBatch(net: string, address: string) {
  const a = address.toLowerCase().replace(/^0x/, '').padStart(64, '0');
  return [{ jsonrpc: '2.0', id: 0, method: 'eth_getBalance', params: [address, 'latest'] },
    ...WALLET_EVM_NETS[net].tokens.map(([, contract], i) => ({ jsonrpc: '2.0', id: i + 1, method: 'eth_call', params: [{ to: contract, data: '0x70a08231' + a }, 'latest'] }))];
}
// Solana : solde en lamports + comptes de jetons (jsonParsed) → actifs (cours et noms ajoutés ensuite)
function walletParseSol(balanceRes: SolanaBalance, tokenResults: SolanaTokenAccounts[]) {
  const out: WalletAsset[] = [{ key: 'sol', chain: 'sol', contract: null, symbol: 'SOL', name: 'Solana', cg: 'solana', qty: ((balanceRes && balanceRes.value) || 0) / 1e9 }];
  const byMint: Record<string, number> = {};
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
function walletMerge(lists: readonly WalletAsset[][]) {
  const m = new Map<string, WalletAsset>();
  lists.flat().forEach(a => {
    const cur = m.get(a.key);
    if (cur) { cur.qty += a.qty; if (a.price && !cur.price) cur.price = a.price; if (a.cg && !cur.cg) cur.cg = a.cg; if (a.symbol && !cur.symbol) { cur.symbol = a.symbol; cur.name = a.name; } }
    else m.set(a.key, { ...a });
  });
  return [...m.values()];
}

// Ticker d'un jeton : son symbole, sauf collision (autre actif du compte, crypto connue de CoinGecko ou titre de la base)
// → « SYMBOLE-ARB » / « SYMBOLE-SOL »…, pour qu'aucun autre cours ne s'y applique par erreur.
function walletTicker(acc: AppAccount, asset: WalletAsset, cgIds: Record<string, unknown>, secDb: Record<string, unknown>) {
  if (!asset.contract) return asset.symbol!;
  const base = String(asset.symbol || 'JETON').toUpperCase().replace(/[^A-Z0-9.]/g, '').slice(0, 12) || 'JETON';
  const clash = (t: string) => (acc.holdings || []).some(h => h.ticker === t && !(h.wallet && h.wallet.key === asset.key))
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
// opts.frozen(clé) : actifs d'un réseau qui n'a pas répondu → ni modifiés ni vendus (on ne sait pas).
function walletApply(acc: AppAccount, assets: WalletAsset[], today: string, opts: WalletApplyOptions = {}) {
  const cgIds = opts.cgIds || {}, secDb = opts.secDb || {}, recalc = opts.recalc || (() => {}), frozen = opts.frozen || (() => false);
  const res = { added: 0, changed: 0, removed: 0 };
  const seen = new Set();
  const eps = (q: number) => Math.max(1e-9, Math.abs(q) * 1e-9);
  assets.forEach(a => {
    seen.add(a.key);
    if (frozen(a.key)) return;
    let h = (acc.holdings || []).find(x => x.wallet && x.wallet.key === a.key), isNew = false;
    const price = a.price! > 0 ? a.price! : (h && h.currentPrice) || 0;
    if (!h) {
      if (!(a.qty > 0) || (a.contract && !(a.qty * price >= WALLET_MIN_USD))) return;
      const ticker = walletTicker(acc, a, cgIds, secDb);
      h = { id: ticker + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), ticker,
        name: a.name || ticker, type: 'Crypto', sector: 'Crypto', country: '—', currency: 'USD',
        currentPrice: price, transactions: [], wallet: { key: a.key, chain: a.chain, contract: a.contract || null },
        quantity: 0, avgBuyPrice: 0, value: 0, pnl: 0, pnlPct: 0, pnlRef: 0, valueRef: 0 };
      (acc.holdings = acc.holdings || []).push(h);
      res.added++; isNew = true;
    } else if (a.name && h.wallet!.contract && (!h.name || h.name === h.ticker)) h.name = a.name;
    // cours lu avec le solde (Blockscout, Ankr, CoinGecko) : c'est une cotation du moment, pas un cours obsolète
    if (price > 0) { h.currentPrice = price; h.priceAt = Date.now(); if ((a.price || 0) > 0) h.quoteAt = h.priceAt; }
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
    if (!h.wallet || seen.has(h.wallet.key) || frozen(h.wallet.key)) return;
    const held = (h.transactions || []).reduce((s, t) => s + (t.type === 'BUY' ? +t.qty : t.type === 'SELL' ? -t.qty : 0), 0);
    if (held > 1e-12) { h.transactions.push({ date: today, type: 'SELL', qty: +held.toFixed(10), price: h.currentPrice || 0, wallet: true }); res.removed++; recalc(h); }
  });
  return res;
}

// ── Réseau ──
async function _walletJson<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { ...(init || {}), signal: AbortSignal.timeout(12000) });
  if (!r.ok) { throw Object.assign(new Error('HTTP ' + r.status), { status: r.status }); }
  return r.json();
}
async function _walletSolRpc<T>(method: string, params: unknown[]): Promise<T> {
  let last;
  for (const url of WALLET_SOL_RPC) {
    try {
      const j = await _walletJson<{ error?: {message?: string}; result: T }>(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
      if (j.error) throw new Error(j.error.message || 'RPC');
      return j.result;
    } catch (e) { last = e; }
  }
  throw last;
}
async function _walletEvmNet(net: string, address: string) {
  const N = WALLET_EVM_NETS[net];
  if (N.bs) {   // liste complète des jetons
    try {
      const base = 'https://' + N.bs + '/api/v2/addresses/' + address;
      const a = await _walletJson<BlockscoutAddress>(base).catch(e => { if (e.status === 404) return { coin_balance: '0' }; throw e; });   // adresse jamais vue sur ce réseau
      let t: BlockscoutToken[] = [];
      try { t = await _walletJson<BlockscoutToken[]>(base + '/token-balances'); } catch (e) { if ((e as {status?: number})?.status !== 404) throw e; }
      return walletParseBlockscout(net, a, t);
    } catch (e) { /* Blockscout indisponible : RPC */ }
  }
  let last;
  for (const url of N.rpc) {
    try { return walletParseEvmRpc(net, await _walletJson(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(walletEvmBatch(net, address)) })); }
    catch (e) { last = e; }
  }
  throw last || new Error('RPC ' + net);
}
// Lit une adresse. Renvoie { assets, failed: [réseaux EVM sans réponse] } ; lève une erreur si rien n'a pu être lu.
async function walletFetchAddress(w: WalletAddress): Promise<WalletSnapshot> {
  if (w.chain === 'btc') {
    let j;
    try { j = await _walletJson<BitcoinAddressData>('https://mempool.space/api/address/' + w.address); }
    catch (e) { j = await _walletJson<BitcoinAddressData>('https://blockstream.info/api/address/' + w.address); }
    return { assets: walletParseBtc(j), failed: [] };
  }
  if (w.chain === 'evm' && typeof PROXY_URL !== 'undefined') {   // tous les réseaux en un appel, si le proxy le propose
    try {
      const j = await _walletJson<AnkrBalanceReply>(`${PROXY_URL}?api=evm&call=balances&address=${encodeURIComponent(w.address)}`);
      const p = walletParseAnkr(j);
      return { assets: p.assets, failed: [], found: p.found, multi: true };
    } catch (e) { /* proxy sans clé (501) ou indisponible : lecture réseau par réseau */ }
  }
  if (walletIsEvm(w.chain)) {
    const nets = walletEvmNets(w.chain);
    const res = await Promise.all(nets.map(n => _walletEvmNet(n, w.address).then(a => ({ n, a }), e => ({ n, e }))));
    const ok = res.filter(r => 'a' in r), failed = res.filter(r => 'e' in r && r.e).map(r => r.n);
    if (!ok.length) throw ('e' in res[0] ? res[0].e : undefined);
    return { assets: ok.flatMap(r => r.a), failed, found: ok.filter(r => r.a.some(x => x.qty > 0)).map(r => r.n) };
  }
  if (w.chain === 'sol') {
    const bal = await _walletSolRpc<SolanaBalance>('getBalance', [w.address]);
    const toks = [];
    for (const programId of WALLET_SPL_PROGRAMS) {
      try { toks.push(await _walletSolRpc<SolanaTokenAccounts>('getTokenAccountsByOwner', [w.address, { programId }, { encoding: 'jsonParsed' }])); } catch (e) { /* jetons indisponibles */ }
    }
    return { assets: walletParseSol(bal, toks), failed: [] };
  }
  throw new Error('blockchain inconnue');
}
// Clés gelées quand des réseaux n'ont pas répondu : leurs jetons, et leur monnaie native (ETH est partagé par plusieurs réseaux)
function walletFrozen(failedNets: string[]) {
  const nets = new Set(failedNets), natives = new Set([...nets].map(n => WALLET_EVM_NETS[n] && WALLET_EVM_NETS[n].native.key));
  return (key: string) => natives.has(key) || nets.has(String(key).split(':')[0]);
}
// Cours manquants (BTC, SOL, jetons Solana) et noms des jetons Solana inconnus : CoinGecko
async function walletPrice(assets: WalletAsset[]) {
  const ids = [...new Set(assets.filter(a => a.cg && !(a.price! > 0)).map(a => a.cg))];
  if (ids.length) {
    try {
      const j = await _walletJson<Record<string, {usd: number}>>('https://api.coingecko.com/api/v3/simple/price?ids=' + ids.join(',') + '&vs_currencies=usd');
      assets.forEach(a => { if (a.cg && !(a.price! > 0) && j[a.cg]?.usd > 0) a.price = j[a.cg].usd; });
    } catch (e) { /* cours précédent conservé */ }
  }
  const spl = assets.filter((a): a is WalletAsset & {contract: string} => a.chain === 'sol' && !!a.contract);
  if (spl.length) {
    try {
      const j = await _walletJson<Record<string, {usd: number}>>('https://api.coingecko.com/api/v3/simple/token_price/solana?vs_currencies=usd&contract_addresses=' + spl.map(a => a.contract).join(','));
      spl.forEach(a => { const p = j[a.contract]?.usd ?? j[a.contract.toLowerCase()]?.usd; if (p > 0) a.price = p; });
    } catch (e) { /* jetons sans cours : non ajoutés */ }
    for (const a of spl.filter(a => !a.symbol && a.price! > 0 && a.qty * a.price! >= WALLET_MIN_USD).slice(0, 5)) {
      try { const j = await _walletJson<{symbol?: string; name?: string}>('https://api.coingecko.com/api/v3/coins/solana/contract/' + a.contract); a.symbol = String(j.symbol || '').toUpperCase() || null; a.name = j.name || null; } catch (e) { /* nom inconnu */ }
    }
    spl.forEach(a => { if (!a.symbol) { a.symbol = 'SPL-' + a.contract.slice(0, 4).toUpperCase(); a.name = a.name || 'Jeton Solana ' + walletShort(a.contract); } });
  }
  return assets;
}
// Messages lisibles
function walletErrorText(error: unknown) {
  const e = error as {status?: number} | null;
  if (e && e.status === 429) return 'trop de requêtes, réessayez dans une minute';
  if (e && e.status) return 'service indisponible (' + e.status + ')';
  return 'pas de réponse du réseau';
}

// Synchronise un compte : lit toutes ses adresses, aligne les positions. Ne fait rien (et garde le dernier état) si une
// adresse n'a pas pu être lue, pour ne jamais « vendre » à tort ce qui n'a simplement pas été lu.
interface WalletSyncResult { ok: boolean; skipped?: boolean; error?: string; added?: number; changed?: number; removed?: number; multi?: boolean; byNet?: WalletNetValue[]; partial?: string[] }
async function walletSyncAccount(acc: AppAccount, opts: {today?: string} = {}): Promise<WalletSyncResult> {
  if (!acc || !(acc.wallets || []).length) return { ok: false, skipped: true };
  const today = opts.today || new Date().toISOString().slice(0, 10);
  try {
    const lists = [], failed = [];
    let multi = false;
    for (const w of acc.wallets!) {
      let r;
      try { r = await walletFetchAddress(w); }
      catch (e) { throw Object.assign(new Error(`${WALLET_CHAINS[w.chain]?.label || w.chain} ${walletShort(w.address)} : ${walletErrorText(e)}`), { status: (e as {status?: number}).status }); }
      lists.push(r.assets); failed.push(...r.failed); if (r.multi) multi = true;
      if (r.found) w.found = r.found; else delete w.found;
    }
    const assets = await walletPrice(walletMerge(lists));
    // Valeur par réseau (aperçu avant création, carte du compte) : quantités lues × cours
    const px: Record<string, number> = {}; assets.forEach(a => { px[a.key] = a.price || 0; });
    const byNet: Record<string, WalletNetValue> = {};
    lists.flat().forEach(a => {
      const n = a.net || a.chain, b = byNet[n] ||= { net: n, label: walletNetLabel(n), usd: 0, symbols: [] };
      const usd = a.qty * (px[a.key] || 0);
      if (!(usd >= 0.005)) return;
      b.usd += usd; if (a.symbol && !b.symbols.includes(a.symbol)) b.symbols.push(a.symbol);
    });
    const res = walletApply(acc, assets, today, {
      cgIds: typeof CG_IDS !== 'undefined' ? CG_IDS : {}, secDb: typeof SECURITIES_DB !== 'undefined' ? SECURITIES_DB : {},
      recalc: typeof recalcHolding === 'function' ? recalcHolding : undefined, frozen: walletFrozen(failed),
    });
    const missed = [...new Set(failed)].map(walletNetLabel);
    acc.walletSync = { at: Date.now(), ...(missed.length ? { partial: missed.join(', ') + ' sans réponse : soldes de ' + (missed.length > 1 ? 'ces réseaux' : 'ce réseau') + ' inchangés' } : {}) };
    if (typeof accTotal === 'function') acc.value = accTotal(acc);
    return { ok: true, ...res, multi, byNet: Object.values(byNet).filter(b => b.usd >= 0.005).sort((x, y) => y.usd - x.usd), ...(missed.length ? { partial: missed } : {}) };
  } catch (e) {
    acc.walletSync = { ...(acc.walletSync || {}), error: (e as Error).message || String(e), errorAt: Date.now() };
    return { ok: false, error: acc.walletSync.error };
  }
}
