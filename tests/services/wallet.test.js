import { describe, expect, it, vi } from 'vitest';
import { loadClassic } from '../helpers/load-classic.js';

// Adresses crypto en self-custody (js/services/wallet.js) : détection, lecture des réponses, alignement des positions, synchro.
const EXP = ['WALLET_CHAINS', 'WALLET_EVM_NETS', 'WALLET_MIN_USD', 'walletDetectChain', 'walletParseBlockscout', 'walletParseEvmRpc', 'walletEvmBatch', 'walletFrozen', 'walletAddressError', 'walletSameAddress', 'walletShort', 'walletUnits',
  'walletParseBtc', 'walletParseSol', 'walletMerge', 'walletTicker', 'walletApply', 'walletSyncAccount', 'walletErrorText'];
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
    expect(W.walletDetectChain(ETH)).toBe('evm');
    expect(W.walletDetectChain(SOL)).toBe('sol');
    expect(W.walletDetectChain('bonjour')).toBeNull();
  });
  it('erreurs claires ; phrase de récupération, clé privée et xpub refusées', () => {
    expect(W.walletAddressError(BTC, 'btc')).toBe('');
    expect(W.walletAddressError(ETH, 'evm')).toBe('');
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
    expect(a).toEqual([{ key: 'btc', chain: 'btc', contract: null, symbol: 'BTC', name: 'Bitcoin', cg: 'bitcoin', qty: 1.1 }]);
  });
  it('Ethereum (Blockscout) : ETH + jetons ERC-20 cotés et non signalés', () => {
    const a = W.walletParseBlockscout('eth', { coin_balance: '2000000000000000000', exchange_rate: '3000.5' }, [
      { token: { type: 'ERC-20', address_hash: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48', symbol: 'USDC', name: 'USD Coin', decimals: '6', exchange_rate: '1', reputation: 'ok' }, value: '2500000000' },
      { token: { type: 'ERC-20', address_hash: '0x1', symbol: 'SCAM', decimals: '18', exchange_rate: '1', reputation: 'scam' }, value: '1' },
      { token: { type: 'ERC-20', address_hash: '0x2', symbol: 'NOPRICE', decimals: '18', exchange_rate: null }, value: '1' },
      { token: { type: 'ERC-721', address_hash: '0x3', symbol: 'NFT', exchange_rate: '5' }, value: '1' },
    ]);
    expect(a).toEqual([
      { key: 'eth', chain: 'eth', net: 'eth', contract: null, symbol: 'ETH', name: 'Ethereum', cg: 'ethereum', qty: 2, price: 3000.5 },
      { key: 'eth:0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48', chain: 'eth', net: 'eth', contract: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48', symbol: 'USDC', name: 'USD Coin', qty: 2500, price: 1 },
    ]);
  });
  it('réseau EVM par RPC : un lot (solde natif + balanceOf des jetons courants), réponses dans le désordre', () => {
    const b = W.walletEvmBatch('arb', ETH);
    expect(b[0]).toEqual({ jsonrpc: '2.0', id: 0, method: 'eth_getBalance', params: [ETH, 'latest'] });
    expect(b[1].params[0]).toEqual({ to: '0xaf88d065e77c8cc2239327c5edb3a432268e5831', data: '0x70a08231000000000000000000000000d8da6bf26964af9d7eed9e03e53415d37aa96045' });
    expect(b).toHaveLength(1 + W.WALLET_EVM_NETS.arb.tokens.length);
    const a = W.walletParseEvmRpc('arb', [
      { id: 1, result: '0x' + (1234567).toString(16) },                       // 1,234567 USDC
      { id: 0, result: '0x' + (5n * 10n ** 17n).toString(16) },               // 0,5 ETH
      { id: 7, result: '0x' + (3n * 10n ** 18n).toString(16) },               // 3 ARB
      { id: 2, result: '0x' }, { id: 3, error: { message: 'x' } },
    ]);
    expect(a).toEqual([
      { key: 'eth', chain: 'eth', net: 'arb', contract: null, symbol: 'ETH', name: 'Ethereum', cg: 'ethereum', qty: 0.5 },
      { key: 'arb:0xaf88d065e77c8cc2239327c5edb3a432268e5831', chain: 'arb', net: 'arb', contract: '0xaf88d065e77c8cc2239327c5edb3a432268e5831', symbol: 'USDC', name: 'USD Coin', cg: 'usd-coin', qty: 1.234567 },
      { key: 'arb:0x912ce59144191c1204e64559fe8253a0e49e6548', chain: 'arb', net: 'arb', contract: '0x912ce59144191c1204e64559fe8253a0e49e6548', symbol: 'ARB', name: 'Arbitrum', cg: 'arbitrum', qty: 3 },
    ]);
    expect(() => W.walletParseEvmRpc('arb', [{ id: 0, error: { message: 'limit' } }])).toThrow();
  });
  it('Polygon et BNB : leur monnaie propre (POL, BNB) ; l\'ETH des réseaux Ethereum partage la clé « eth »', () => {
    expect(W.walletParseEvmRpc('pol', [{ id: 0, result: '0xde0b6b3a7640000' }])[0]).toMatchObject({ key: 'pol', symbol: 'POL', cg: 'polygon-ecosystem-token', qty: 1 });
    expect(W.walletParseEvmRpc('bnb', [{ id: 0, result: '0x0' }])[0]).toMatchObject({ key: 'bnb', symbol: 'BNB', qty: 0 });
    ['eth', 'arb', 'base', 'op'].forEach(n => expect(W.WALLET_EVM_NETS[n].native.key).toBe('eth'));
  });
  it('réseaux sans réponse : leurs jetons et leur monnaie native sont gelés', () => {
    const f = W.walletFrozen(['arb']);
    expect(f('eth')).toBe(true); expect(f('arb:0xaf88')).toBe(true);
    expect(f('pol')).toBe(false); expect(f('eth:0xa0b8')).toBe(false); expect(f('btc')).toBe(false);
    expect(W.walletFrozen(['pol'])('eth')).toBe(false);
  });
  it('Solana (RPC) : SOL + jetons SPL des deux programmes, NFT ignorés, jetons connus nommés', () => {
    const tok = (mint, ui, dec = 6) => ({ account: { data: { parsed: { info: { mint, tokenAmount: { uiAmountString: String(ui), decimals: dec } } } } } });
    const a = W.walletParseSol({ value: 2500000000 }, [
      { value: [tok('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', 10), tok('NFTmint', 1, 0), tok('Zero', 0)] },
      { value: [tok('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', 5), tok('Inconnu111', 3)] },
    ]);
    expect(a).toEqual([
      { key: 'sol', chain: 'sol', contract: null, symbol: 'SOL', name: 'Solana', cg: 'solana', qty: 2.5 },
      { key: 'sol:EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', chain: 'sol', contract: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', symbol: 'USDC', name: 'USD Coin', qty: 15 },
      { key: 'sol:Inconnu111', chain: 'sol', contract: 'Inconnu111', symbol: null, name: null, qty: 3 },
    ]);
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
    expect(W.walletTicker(a, { key: 'btc', chain: 'btc', contract: null, symbol: 'BTC' }, {}, {})).toBe('BTC');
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
  const rpcEvm = (u, body) => {   // réseaux EVM lus par RPC : rien sauf arbitrum (0,5 ETH + 30 USDC)
    if (!Array.isArray(body)) return null;
    if (u.includes('arbitrum')) return body.map(r => ({ jsonrpc: '2.0', id: r.id, result: r.id === 0 ? '0x' + (5n * 10n ** 17n).toString(16) : r.id === 1 ? '0x' + (30000000).toString(16) : '0x0' }));
    return body.map(r => ({ jsonrpc: '2.0', id: r.id, result: '0x0' }));
  };
  const net = (u, body) => {
    const evm = rpcEvm(u, body); if (evm) return evm;
    if (u.includes('explorer.optimism.io')) return { status: 404 };
    if (u.includes('mempool.space')) return { chain_stats: { funded_txo_sum: 2e8, spent_txo_sum: 0 } };
    if (u.endsWith('/token-balances')) return [];
    if (u.includes('blockscout')) return { coin_balance: '1000000000000000000', exchange_rate: '3000' };
    if (u.includes('simple/price')) return { bitcoin: { usd: 90000 }, solana: { usd: 200 }, ethereum: { usd: 3000 }, 'usd-coin': { usd: 1 } };
    if (u.includes('token_price/solana')) return { EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: { usd: 1 } };
    if (body && body.method === 'getBalance') return { jsonrpc: '2.0', result: { value: 3e9 } };
    if (body && body.method === 'getTokenAccountsByOwner') return { jsonrpc: '2.0', result: { value: body.params[1].programId.startsWith('Tokenkeg')
      ? [{ account: { data: { parsed: { info: { mint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', tokenAmount: { uiAmountString: '50', decimals: 6 } } } } } }] : [] } };
    return { status: 404 };
  };
  const mk = fetch => load({ fetch, AbortSignal: { timeout: () => undefined }, recalcHolding: recalc, accTotal: a => a.holdings.reduce((s, h) => s + h.value, 0), CG_IDS: { BTC: 'bitcoin' }, SECURITIES_DB: {} });
  it('BTC + adresse 0x (tous réseaux EVM) + SOL : positions créées, ETH additionné entre réseaux, réseaux trouvés notés', async () => {
    const M = mk(vi.fn(routes(net)));
    const acc = { id: 'w', holdings: [], wallets: [{ chain: 'btc', address: BTC }, { chain: 'evm', address: ETH }, { chain: 'sol', address: SOL }] };
    const r = await M.walletSyncAccount(acc, { today: TODAY });
    expect(r).toMatchObject({ ok: true, added: 5 });
    expect(acc.holdings.map(h => [h.ticker, h.quantity, h.currentPrice])).toEqual([['BTC', 2, 90000], ['ETH', 1.5, 3000], ['USDC', 30, 1], ['SOL', 3, 200], ['USDC-SOL', 50, 1]]);
    expect(acc.wallets[1].found).toEqual(['eth', 'arb']);
    expect(acc.value).toBe(2 * 90000 + 4500 + 30 + 600 + 50);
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
    acc.wallets.push({ chain: 'evm', address: ETH });
    acc.wallets[1].chain = 'eth';   // ancienne saisie « Ethereum seul »
    const M2 = mk(vi.fn(routes((u, b) => u.includes('blockscout') || u.includes('ethereum-rpc') || u.includes('cloudflare-eth') ? { status: 429 } : net(u, b))));
    const r = await M2.walletSyncAccount(acc, { today: TODAY });
    expect(r.ok).toBe(false);
    expect(r.error).toBe('Ethereum 0xd8dA…6045 : trop de requêtes, réessaie dans une minute');
    expect(JSON.stringify(acc.holdings)).toBe(before);
    expect(acc.walletSync.at).toBe(at);
  });
  it('Blockscout en panne : jetons courants lus par RPC (repli)', async () => {
    const f = vi.fn(routes((u, b) => u.includes('blockscout') ? { status: 500 } : u.includes('ethereum-rpc') && Array.isArray(b)
      ? b.map(r => ({ jsonrpc: '2.0', id: r.id, result: r.id === 0 ? '0xde0b6b3a7640000' : r.id === 1 ? '0x' + (7000000).toString(16) : '0x0' })) : net(u, b)));
    const acc = { id: 'w', holdings: [], wallets: [{ chain: 'eth', address: ETH }] };
    expect((await mk(f).walletSyncAccount(acc, { today: TODAY })).ok).toBe(true);
    expect(acc.holdings.map(h => [h.ticker, h.quantity])).toEqual([['ETH', 1], ['USDC', 7]]);
  });
  it('un réseau EVM muet : les autres sont lus, ses actifs (et l\'ETH partagé) restent tels quels, avertissement', async () => {
    const M = mk(vi.fn(routes(net)));
    const acc = { id: 'w', holdings: [], wallets: [{ chain: 'evm', address: ETH }] };
    await M.walletSyncAccount(acc, { today: TODAY });
    const before = acc.holdings.map(h => [h.ticker, h.quantity]);
    const M2 = mk(vi.fn(routes((u, b) => u.includes('arbitrum') || u.includes('arb1') ? new Error('réseau') : net(u, b))));
    const r = await M2.walletSyncAccount(acc, { today: TODAY });
    expect(r).toMatchObject({ ok: true, partial: ['Arbitrum'] });
    expect(acc.holdings.map(h => [h.ticker, h.quantity])).toEqual(before);   // ni ETH ni USDC d'Arbitrum « vendus »
    expect(acc.walletSync.partial).toBe('Arbitrum sans réponse : soldes de ce réseau inchangés');
  });
  it('tous les réseaux EVM muets : erreur, rien ne bouge', async () => {
    const f = vi.fn(routes((u, b) => Array.isArray(b) || u.includes('blockscout') || u.includes('optimism') ? { status: 503 } : net(u, b)));
    const r = await mk(f).walletSyncAccount({ id: 'w', holdings: [], wallets: [{ chain: 'evm', address: ETH }] }, { today: TODAY });
    expect(r.ok).toBe(false);
    expect(r.error).toContain('Ethereum & réseaux EVM 0xd8dA…6045');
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
