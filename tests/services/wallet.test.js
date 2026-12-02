import { describe, expect, it, vi } from 'vitest';
import { loadClassic } from '../helpers/load-classic.js';

// Adresses crypto en self-custody (js/services/wallet.js) : détection, lecture des réponses, alignement des positions, synchro.
const EXP = ['WALLET_CHAINS', 'WALLET_MIN_USD', 'walletDetectChain', 'walletAddressError', 'walletSameAddress', 'walletShort', 'walletUnits',
  'walletParseBtc', 'walletParseEth', 'walletParseSol', 'walletMerge', 'walletTicker', 'walletApply', 'walletSyncAccount', 'walletErrorText'];
const load = (globals = {}) => loadClassic('js/services/wallet.js', { globals, exports: EXP });
const W = load();
const PU = loadClassic('utils.js', { exports: ['PU'] }).PU;
const recalc = h => PU.recalcHolding(h, { EUR: 1, USD: 1 }, 'EUR');
const TODAY = '2026-12-02';
const BTC = 'bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq', ETH = '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045', SOL = '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU';

describe('adresse saisie', () => {
  it('blockchain reconnue à la forme de l\'adresse', () => {
    expect(W.walletDetectChain(BTC)).toBe('btc');
    expect(W.walletDetectChain('1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa')).toBe('btc');
    expect(W.walletDetectChain('3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy')).toBe('btc');
    expect(W.walletDetectChain(ETH)).toBe('eth');
    expect(W.walletDetectChain(SOL)).toBe('sol');
    expect(W.walletDetectChain('bonjour')).toBeNull();
  });
  it('erreurs claires ; phrase de récupération, clé privée et xpub refusées', () => {
    expect(W.walletAddressError(BTC, 'btc')).toBe('');
    expect(W.walletAddressError(ETH, 'eth')).toBe('');
    expect(W.walletAddressError(SOL, 'sol')).toBe('');
    expect(W.walletAddressError(ETH, 'btc')).toBe("Ce n'est pas une adresse Bitcoin valide");
    expect(W.walletAddressError('abandon '.repeat(12).trim(), 'btc')).toContain('phrase de récupération');
    expect(W.walletAddressError('0x' + 'a'.repeat(64), 'eth')).toContain('clé PRIVÉE');
    expect(W.walletAddressError('zpub6rFR7y4Q2AijBEqTUquhVz398htDFrtymD9xYYfG1m4wAcvPhXNfE3EfH1r1ADqtfSdVCToUG868RvUUkgDKf31mGDtKsAYz2oz2AGutZYs', 'btc')).toContain('xpub');
    expect(W.walletAddressError('', 'btc')).toBe('Colle une adresse publique');
  });
  it('doublons : Ethereum et bc1 sans tenir compte de la casse', () => {
    expect(W.walletSameAddress(ETH, ETH.toLowerCase())).toBe(true);
    expect(W.walletSameAddress(BTC.toUpperCase(), BTC)).toBe(true);
    expect(W.walletSameAddress(SOL, SOL.toLowerCase())).toBe(false);
    expect(W.walletShort(ETH)).toBe('0xd8dA…6045');
  });
  it('unités de base → nombre sans perte (18 décimales)', () => {
    expect(W.walletUnits('5801590281237777884', 18)).toBeCloseTo(5.801590281237778, 12);
    expect(W.walletUnits('1500000', 6)).toBe(1.5);
    expect(W.walletUnits('12', 6)).toBe(0.000012);
    expect(W.walletUnits('x', 6)).toBe(0);
  });
});

describe('lecture des réponses', () => {
  it('Bitcoin (mempool.space) : confirmé + en attente', () => {
    const a = W.walletParseBtc({ chain_stats: { funded_txo_sum: 150000000, spent_txo_sum: 50000000 }, mempool_stats: { funded_txo_sum: 10000000, spent_txo_sum: 0 } });
    expect(a).toEqual([{ key: 'btc', chain: 'btc', contract: null, symbol: 'BTC', name: 'Bitcoin', qty: 1.1 }]);
  });
  it('Ethereum (Blockscout) : ETH + jetons ERC-20 cotés et non signalés', () => {
    const a = W.walletParseEth({ coin_balance: '2000000000000000000', exchange_rate: '3000.5' }, [
      { token: { type: 'ERC-20', address_hash: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48', symbol: 'USDC', name: 'USD Coin', decimals: '6', exchange_rate: '1', reputation: 'ok' }, value: '2500000000' },
      { token: { type: 'ERC-20', address_hash: '0x1', symbol: 'SCAM', decimals: '18', exchange_rate: '1', reputation: 'scam' }, value: '1' },
      { token: { type: 'ERC-20', address_hash: '0x2', symbol: 'NOPRICE', decimals: '18', exchange_rate: null }, value: '1' },
      { token: { type: 'ERC-721', address_hash: '0x3', symbol: 'NFT', exchange_rate: '5' }, value: '1' },
    ]);
    expect(a).toEqual([
      { key: 'eth', chain: 'eth', contract: null, symbol: 'ETH', name: 'Ethereum', qty: 2, price: 3000.5 },
      { key: 'eth:0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48', chain: 'eth', contract: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48', symbol: 'USDC', name: 'USD Coin', qty: 2500, price: 1 },
    ]);
  });
  it('Solana (RPC) : SOL + jetons SPL des deux programmes, NFT ignorés, jetons connus nommés', () => {
    const tok = (mint, ui, dec = 6) => ({ account: { data: { parsed: { info: { mint, tokenAmount: { uiAmountString: String(ui), decimals: dec } } } } } });
    const a = W.walletParseSol({ value: 2500000000 }, [
      { value: [tok('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', 10), tok('NFTmint', 1, 0), tok('Zero', 0)] },
      { value: [tok('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', 5), tok('Inconnu111', 3)] },
    ]);
    expect(a).toEqual([
      { key: 'sol', chain: 'sol', contract: null, symbol: 'SOL', name: 'Solana', qty: 2.5 },
      { key: 'sol:EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', chain: 'sol', contract: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', symbol: 'USDC', name: 'USD Coin', qty: 15 },
      { key: 'sol:Inconnu111', chain: 'sol', contract: 'Inconnu111', symbol: null, name: null, qty: 3 },
    ]);
  });
  it('Arbitrum / Base : leur ETH rejoint la position ETH ; leurs jetons restent distincts', () => {
    const a = W.walletParseEth({ coin_balance: '500000000000000000', exchange_rate: '3000' }, [
      { token: { type: 'ERC-20', address_hash: '0xaf88d065e77c8cC2239327C5EDb3A432268e5831', symbol: 'USDC', name: 'USD Coin', decimals: '6', exchange_rate: '1', reputation: 'ok' }, value: '1000000' }], 'arb');
    expect(a[0]).toEqual({ key: 'eth', chain: 'eth', contract: null, symbol: 'ETH', name: 'Ethereum', qty: 0.5, price: 3000 });
    expect(a[1]).toMatchObject({ key: 'arb:0xaf88d065e77c8cc2239327c5edb3a432268e5831', chain: 'arb', symbol: 'USDC', qty: 1 });
    const m = W.walletMerge([W.walletParseEth({ coin_balance: '1000000000000000000', exchange_rate: '3000' }, []), a]);
    expect(m.find(x => x.key === 'eth').qty).toBe(1.5);
    expect(W.walletAddressError('0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045', 'arb')).toBe('');
    expect(W.walletAddressError('0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045', 'base')).toBe('');
    expect(W.walletAddressError(SOL, 'arb')).toBe("Ce n'est pas une adresse Arbitrum valide");
  });
  it('plusieurs adresses : soldes additionnés par actif', () => {
    const m = W.walletMerge([W.walletParseBtc({ chain_stats: { funded_txo_sum: 1e8 } }), W.walletParseBtc({ chain_stats: { funded_txo_sum: 5e7 } })]);
    expect(m).toHaveLength(1); expect(m[0].qty).toBe(1.5);
  });
});

describe('alignement des positions du compte', () => {
  const acc = () => ({ id: 'w', type: 'Crypto / Exchange', holdings: [] });
  const btc = (qty, price = 90000) => ({ key: 'btc', chain: 'btc', contract: null, symbol: 'BTC', name: 'Bitcoin', qty, price });
  const usdc = (qty, contract = '0xusdc', symbol = 'USDC') => ({ key: 'eth:' + contract, chain: 'eth', contract, symbol, name: 'USD Coin', qty, price: 1 });
  it('1re lecture : positions créées par un transfert entrant au cours du jour', () => {
    const a = acc();
    const r = W.walletApply(a, [btc(0.5), usdc(200)], TODAY, { recalc });
    expect(r).toEqual({ added: 2, changed: 0, removed: 0 });
    const h = a.holdings[0];
    expect(h).toMatchObject({ ticker: 'BTC', type: 'Crypto', currency: 'USD', quantity: 0.5, currentPrice: 90000, wallet: { key: 'btc', chain: 'btc', contract: null } });
    expect(h.transactions).toEqual([{ date: TODAY, type: 'BUY', qty: 0.5, price: 90000, wallet: true }]);
    expect(a.holdings[1]).toMatchObject({ ticker: 'USDC', quantity: 200 });
  });
  it('solde en hausse puis en baisse : un mouvement par écart, rien si inchangé', () => {
    const a = acc();
    W.walletApply(a, [btc(0.5)], TODAY, { recalc });
    expect(W.walletApply(a, [btc(0.5, 95000)], TODAY, { recalc })).toEqual({ added: 0, changed: 0, removed: 0 });
    expect(a.holdings[0].currentPrice).toBe(95000);
    W.walletApply(a, [btc(0.7, 95000)], '2026-12-03', { recalc });
    W.walletApply(a, [btc(0.2, 95000)], '2026-12-04', { recalc });
    expect(a.holdings[0].transactions.map(t => [t.type, t.qty])).toEqual([['BUY', 0.5], ['BUY', 0.2], ['SELL', 0.5]]);
    expect(a.holdings[0].quantity).toBeCloseTo(0.2, 10);
    expect(a.holdings[0].avgBuyPrice).toBeCloseTo((0.5 * 90000 + 0.2 * 95000) / 0.7, 6);   // prix d'achat moyen conservé
  });
  it('actif disparu (solde vidé, adresse retirée) : vendu entièrement, historique gardé', () => {
    const a = acc();
    W.walletApply(a, [btc(0.5), usdc(200)], TODAY, { recalc });
    const r = W.walletApply(a, [btc(0.5)], TODAY, { recalc });
    expect(r.removed).toBe(1);
    expect(a.holdings[1].quantity).toBe(0);
    expect(a.holdings[1].transactions).toHaveLength(2);
  });
  it('poussière et jetons publicitaires : pas de nouvelle position sous 1 $ ; un actif suivi reste suivi même petit', () => {
    const a = acc();
    W.walletApply(a, [usdc(0.5)], TODAY, { recalc });
    expect(a.holdings).toEqual([]);
    W.walletApply(a, [usdc(5)], TODAY, { recalc });
    W.walletApply(a, [usdc(0.3)], TODAY, { recalc });
    expect(a.holdings[0].quantity).toBeCloseTo(0.3, 10);
  });
  it('BTC déjà saisi à la main dans ce compte : repris par la synchro (pas de doublon)', () => {
    const a = acc();
    a.holdings.push({ id: 'm', ticker: 'BTC', type: 'Crypto', currency: 'USD', currentPrice: 80000, transactions: [{ date: '2025-01-01', type: 'BUY', qty: 0.3, price: 40000 }] });
    W.walletApply(a, [btc(0.5)], TODAY, { recalc });
    expect(a.holdings).toHaveLength(1);
    expect(a.holdings[0].wallet.key).toBe('btc');
    expect(a.holdings[0].transactions.at(-1)).toEqual({ date: TODAY, type: 'BUY', qty: 0.2, price: 90000, wallet: true });
  });
  it('ticker d\'un jeton : suffixe de la blockchain en cas de collision (crypto connue, titre de la base, autre jeton)', () => {
    const a = acc();
    expect(W.walletTicker(a, usdc(1), {}, {})).toBe('USDC');
    expect(W.walletTicker(a, usdc(1, '0xlink', 'LINK'), { LINK: 'chainlink' }, {})).toBe('LINK-ETH');
    expect(W.walletTicker(a, usdc(1, '0xai', 'AI'), {}, { AI: { type: 'Action' } })).toBe('AI-ETH');
    W.walletApply(a, [usdc(10)], TODAY, { recalc });
    expect(W.walletTicker(a, usdc(1, '0xautre'), {}, {})).toBe('USDC-ETH');
    expect(W.walletTicker(a, { key: 'btc', chain: 'btc', contract: null }, {}, {})).toBe('BTC');
  });
});

describe('synchronisation d\'un compte (réseau simulé)', () => {
  const routes = over => async (url, init) => {
    const u = String(url);
    const body = init && init.body ? JSON.parse(init.body) : null;
    const hit = over(u, body);
    if (hit instanceof Error) throw hit;
    if (hit && hit.status) return { ok: false, status: hit.status, json: async () => ({}) };
    return { ok: true, status: 200, json: async () => hit };
  };
  const net = (u, body) => {
    if (u.includes('mempool.space')) return { chain_stats: { funded_txo_sum: 2e8, spent_txo_sum: 0 } };
    if (u.endsWith('/token-balances')) return [];
    if (u.includes('blockscout')) return { coin_balance: '1000000000000000000', exchange_rate: '3000' };
    if (u.includes('simple/price')) return { bitcoin: { usd: 90000 }, solana: { usd: 200 } };
    if (u.includes('token_price/solana')) return { EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: { usd: 1 } };
    if (body && body.method === 'getBalance') return { jsonrpc: '2.0', result: { value: 3e9 } };
    if (body && body.method === 'getTokenAccountsByOwner') return { jsonrpc: '2.0', result: { value: body.params[1].programId.startsWith('Tokenkeg')
      ? [{ account: { data: { parsed: { info: { mint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', tokenAmount: { uiAmountString: '50', decimals: 6 } } } } } }] : [] } };
    return { status: 404 };
  };
  const mk = fetch => load({ fetch, AbortSignal: { timeout: () => undefined }, recalcHolding: recalc, accTotal: a => a.holdings.reduce((s, h) => s + h.value, 0), CG_IDS: { BTC: 'bitcoin' }, SECURITIES_DB: {} });
  it('trois blockchains : positions créées, solde du compte calculé, date de synchro', async () => {
    const M = mk(vi.fn(routes(net)));
    const acc = { id: 'w', holdings: [], wallets: [{ chain: 'btc', address: BTC }, { chain: 'eth', address: ETH }, { chain: 'sol', address: SOL }] };
    const r = await M.walletSyncAccount(acc, { today: TODAY });
    expect(r).toMatchObject({ ok: true, added: 4 });
    expect(acc.holdings.map(h => [h.ticker, h.quantity, h.currentPrice])).toEqual([['BTC', 2, 90000], ['ETH', 1, 3000], ['SOL', 3, 200], ['USDC', 50, 1]]);
    expect(acc.value).toBe(2 * 90000 + 3000 + 600 + 50);
    expect(acc.walletSync.at).toBeGreaterThan(0);
  });
  it('mempool.space en panne : repli sur blockstream.info', async () => {
    const f = vi.fn(routes((u, b) => u.includes('mempool.space') ? { status: 503 } : u.includes('blockstream') ? { chain_stats: { funded_txo_sum: 1e8 } } : net(u, b)));
    const acc = { id: 'w', holdings: [], wallets: [{ chain: 'btc', address: BTC }] };
    expect((await mk(f).walletSyncAccount(acc, { today: TODAY })).ok).toBe(true);
    expect(acc.holdings[0].quantity).toBe(1);
  });
  it('une adresse illisible : RIEN n\'est modifié (pas de vente à tort), erreur notée, dernier solde gardé', async () => {
    const M = mk(vi.fn(routes(net)));
    const acc = { id: 'w', holdings: [], wallets: [{ chain: 'btc', address: BTC }] };
    await M.walletSyncAccount(acc, { today: TODAY });
    const before = JSON.stringify(acc.holdings), at = acc.walletSync.at;
    acc.wallets.push({ chain: 'eth', address: ETH });
    const M2 = mk(vi.fn(routes((u, b) => u.includes('blockscout') ? { status: 429 } : net(u, b))));
    const r = await M2.walletSyncAccount(acc, { today: TODAY });
    expect(r.ok).toBe(false);
    expect(r.error).toBe('Ethereum 0xd8dA…6045 : trop de requêtes, réessaie dans une minute');
    expect(JSON.stringify(acc.holdings)).toBe(before);
    expect(acc.walletSync.at).toBe(at);
  });
  it('jetons Ethereum indisponibles : ETH lu quand même', async () => {
    const f = vi.fn(routes((u, b) => u.endsWith('/token-balances') ? { status: 500 } : net(u, b)));
    const acc = { id: 'w', holdings: [], wallets: [{ chain: 'eth', address: ETH }] };
    expect((await mk(f).walletSyncAccount(acc, { today: TODAY })).ok).toBe(true);
    expect(acc.holdings.map(h => h.ticker)).toEqual(['ETH']);
  });
  it('Arbitrum : lu sur arbitrum.blockscout.com ; USDC suffixé si l\'USDC Ethereum est déjà là', async () => {
    const f = vi.fn(routes((u, b) => u.includes('arbitrum.blockscout.com') && u.endsWith('/token-balances')
      ? [{ token: { type: 'ERC-20', address_hash: '0xaf88', symbol: 'USDC', name: 'USD Coin', decimals: '6', exchange_rate: '1', reputation: 'ok' }, value: '30000000' }]
      : u.endsWith('/token-balances') ? [{ token: { type: 'ERC-20', address_hash: '0xa0b8', symbol: 'USDC', name: 'USD Coin', decimals: '6', exchange_rate: '1', reputation: 'ok' }, value: '20000000' }]
      : u.includes('arbitrum.blockscout.com') ? { coin_balance: '500000000000000000', exchange_rate: '3000' } : net(u, b)));
    const acc = { id: 'w', holdings: [], wallets: [{ chain: 'eth', address: ETH }, { chain: 'arb', address: ETH }] };
    expect((await mk(f).walletSyncAccount(acc, { today: TODAY })).ok).toBe(true);
    expect(acc.holdings.map(h => [h.ticker, h.quantity])).toEqual([['ETH', 1.5], ['USDC', 20], ['USDC-ARB', 30]]);
    expect(f.mock.calls.some(c => String(c[0]).startsWith('https://arbitrum.blockscout.com/api/v2/addresses/'))).toBe(true);
  });
  it('RPC Solana : bascule sur le second point d\'accès', async () => {
    const f = vi.fn(routes((u, b) => u.includes('publicnode') ? new Error('CORS') : net(u, b)));
    const acc = { id: 'w', holdings: [], wallets: [{ chain: 'sol', address: SOL }] };
    expect((await mk(f).walletSyncAccount(acc, { today: TODAY })).ok).toBe(true);
    expect(acc.holdings.find(h => h.ticker === 'SOL').quantity).toBe(3);
  });
  it('sans adresse : rien à faire', async () => {
    expect(await mk(vi.fn()).walletSyncAccount({ holdings: [] })).toEqual({ ok: false, skipped: true });
  });
});
