import { describe, it, expect, vi } from 'vitest';
import { webcrypto } from 'node:crypto';
import { loadClassic } from '../helpers/load-classic.js';

// Kraken (js/services/kraken.ts) : codes d'actifs, soldes, cours, signature calculée sur l'appareil, erreurs, synchro.
const linked = loadClassic('js/services/linked.ts', { globals: { S: { accounts: [] } }, exports: ['linkedApplyQty', 'LINKED_SERVICES'] });

function load(extra = {}) {
  const LINKED_SERVICES = {};
  const g = { S: { accounts: [] }, LINKED_SERVICES, linkedApplyQty: linked.linkedApplyQty, linkedKeys: () => null,
    _dayKey: () => '2026-12-10', accTotal: acc => (acc.holdings || []).reduce((s, h) => s + (h.currentPrice || 0) * h.transactions.reduce((q, t) => q + (t.type === 'BUY' ? t.qty : -t.qty), 0), 0),
    saveData: vi.fn(), toast: vi.fn(), recalcHolding: h => { h.quantity = h.transactions.reduce((q, t) => q + (t.type === 'BUY' ? t.qty : -t.qty), 0); },
    crypto: webcrypto, ...extra };
  const m = loadClassic('js/services/kraken.ts', { globals: g, exports: ['krakenAssetCode', 'krakenParseBalances', 'krakenPriceOf', 'krakenName', 'krakenSign', 'krakenNonce',
    'krakenErrorFrom', 'krakenApply', 'krakenSync', 'krakenSecretOk'] });
  return { ...m, g, LINKED_SERVICES };
}

describe('Kraken : codes et soldes', () => {
  const k = load();
  it('codes historiques et suffixes de staking / Earn ramenés à l actif de base', () => {
    expect(k.krakenAssetCode('XXBT')).toEqual({ base: 'BTC', kind: '' });
    expect(k.krakenAssetCode('ETH2.S')).toEqual({ base: 'ETH', kind: 'staking' });
    expect(k.krakenAssetCode('SOL.F')).toEqual({ base: 'SOL', kind: 'Kraken Rewards' });
    expect(k.krakenAssetCode('DOT.B')).toEqual({ base: 'DOT', kind: 'Earn' });
    expect(k.krakenAssetCode('ZEUR')).toEqual({ base: 'EUR', kind: '' });
    expect(k.krakenAssetCode('USDC')).toEqual({ base: 'USDC', kind: '' });
    expect(k.krakenAssetCode('?')).toBeNull();
  });
  it('soldes : crypto regroupées (spot + staking), devises en liquidités, zéros et crédits de frais ignorés ; Balance ou BalanceEx', () => {
    const r = k.krakenParseBalances({ XXBT: { balance: '0.0812', hold_trade: '0' }, XETH: { balance: '0.05' }, 'ETH2.S': { balance: '0.5' }, 'ETH2': '0',
      ZEUR: { balance: '178.004' }, ZUSD: '12.5', CHF: '3', KFEE: '1000', ADA: '0.0000' });
    expect(r.crypto.BTC).toEqual({ qty: 0.0812, parts: {} });
    expect(r.crypto.ETH.qty).toBeCloseTo(0.55);
    expect(r.crypto.ETH.parts).toEqual({ staking: 0.5 });
    expect(r.cash).toEqual({ EUR: 178, USD: 12.5, CHF: 3 });
    expect(r.crypto.KFEE).toBeUndefined(); expect(r.crypto.ADA).toBeUndefined();
  });
  it('nom affiché : nom usuel et part en staking', () => {
    expect(k.krakenName('ETH', { parts: { staking: 0.5 } })).toBe('Ethereum · dont 0,5 en staking');
    expect(k.krakenName('PEPE', { parts: {} })).toBe('PEPE');
  });
  it('cours : clé courte (SOLUSD) ou longue (XXBTZUSD), alias XBT / XDG', () => {
    const t = { XXBTZUSD: { c: ['97000.1', '1'] }, SOLUSD: { c: ['150', '1'] }, XDGUSD: { c: ['0.3', '1'] } };
    expect(k.krakenPriceOf(t, 'BTC')).toBe(97000.1);
    expect(k.krakenPriceOf(t, 'SOL')).toBe(150);
    expect(k.krakenPriceOf(t, 'DOGE')).toBe(0.3);
    expect(k.krakenPriceOf(t, 'ETH')).toBe(0);
  });
});

describe('Kraken : signature et sécurité', () => {
  const k = load();
  it('signature identique à l exemple de la documentation Kraken (HMAC-SHA512, chemin + SHA256(nonce + corps))', async () => {
    const sign = await k.krakenSign('/0/private/AddOrder', '1616492376594', 'nonce=1616492376594&ordertype=limit&pair=XBTUSD&price=37500&type=buy&volume=1.25',
      'kQH5HW/8p1uGOVjbgWA7FunAmGO8lsSUXNsu3eow76sz84Q18fWxnyRzBHCd3pd5nE9qa99HAZtuZuj6F1huXg==', webcrypto.subtle);
    expect(sign).toBe('4/dpxb3iT4tp/ZCVEwSnEsLxx0bqyhLpdfOpc6fn7OR8+UClSV5n9E6aSS8MPtnRfp32bAb0nmbRn6H8ndwLUQ==');
  });
  it('nonce toujours croissant, même deux fois dans la même milliseconde', () => {
    const a = k.krakenNonce(1000), b = k.krakenNonce(1000), c = k.krakenNonce(999);
    expect(b).toBeGreaterThan(a); expect(c).toBeGreaterThan(b);
  });
  it('la clé privée n est jamais envoyée : seuls API-Key et la signature partent vers le proxy', async () => {
    const posts = [];
    const t = load({
      linkedPost: vi.fn(async (id, call, body, headers) => { posts.push({ id, call, body, headers }); return { error: [], result: { XXBT: { balance: '1' } } }; }),
      linkedGet: vi.fn(async () => ({ error: [], result: { XXBTZUSD: { c: ['100', '1'] } } })),
    });
    const secret = 'kQH5HW/8p1uGOVjbgWA7FunAmGO8lsSUXNsu3eow76sz84Q18fWxnyRzBHCd3pd5nE9qa99HAZtuZuj6F1huXg==';
    const acc = { id: 'k', sync: { provider: 'kraken' }, holdings: [] };
    expect(await t.krakenSync(acc, { keys: { apiKey: 'PUB', secret }, quiet: true })).toBe(true);
    expect(posts).toHaveLength(1);
    expect(posts[0]).toMatchObject({ id: 'kraken', call: 'balance' });
    expect(posts[0].body).toMatch(/^nonce=\d+$/);
    expect(Object.keys(posts[0].headers)).toEqual(['API-Key', 'API-Sign']);
    expect(JSON.stringify(posts)).not.toContain(secret);
  });
  it('clé privée : forme base64 attendue', () => {
    expect(k.krakenSecretOk('kQH5HW/8p1uGOVjbgWA7FunAmGO8lsSUXNsu3eow76sz84Q18fWxnyRzBHCd3pd5nE9qa99HAZtuZuj6F1huXg==')).toBe(true);
    expect(k.krakenSecretOk('abc')).toBe(false);
    expect(k.krakenSecretOk('')).toBe(false);
  });
  it('erreurs Kraken (réponse 200 avec error) traduites', () => {
    expect(k.krakenErrorFrom([])).toBeNull();
    expect(k.krakenErrorFrom(['EAPI:Invalid key']).status).toBe(401);
    expect(k.krakenErrorFrom(['EGeneral:Permission denied']).text).toContain('Query Funds');
    expect(k.krakenErrorFrom(['EAPI:Invalid nonce']).status).toBe(409);
    expect(k.krakenErrorFrom(['EAPI:Rate limit exceeded']).status).toBe(429);
  });
});

describe('Kraken : synchro du compte', () => {
  const secret = 'kQH5HW/8p1uGOVjbgWA7FunAmGO8lsSUXNsu3eow76sz84Q18fWxnyRzBHCd3pd5nE9qa99HAZtuZuj6F1huXg==';
  const keys = { apiKey: 'PUB', secret };
  const setup = (balances, ticker, opts = {}) => load({
    linkedPost: vi.fn(async () => (typeof balances === 'function' ? balances() : { error: [], result: balances })),
    linkedGet: vi.fn(async (id, call, params) => (typeof ticker === 'function' ? ticker(params) : { error: [], result: ticker })), ...opts });
  it('positions en USD au cours Kraken, liquidités par devise en régularisation du jour, prix de revient gardé ensuite', async () => {
    let bal = { XXBT: { balance: '0.1' }, ZEUR: { balance: '100' } };
    const t = setup(() => ({ error: [], result: bal }), { XXBTZUSD: { c: ['90000', '1'] } });
    const acc = { id: 'k', sync: { provider: 'kraken' }, holdings: [] };
    await t.krakenSync(acc, { keys, quiet: true });
    expect(acc.holdings).toHaveLength(1);
    expect(acc.holdings[0]).toMatchObject({ ticker: 'BTC', name: 'Bitcoin', currency: 'USD', sync: 'kraken', linkKey: 'BTC', currentPrice: 90000 });
    expect(acc.holdings[0].transactions).toEqual([{ date: '2026-12-10', type: 'BUY', qty: 0.1, price: 90000 }]);
    expect(acc.cashAdjust).toEqual([{ id: 'kraken', date: '2026-12-10', balances: { EUR: 100 } }]);
    expect(acc.sync).toMatchObject({ provider: 'kraken', error: '', warning: '' });
    // lecture suivante : achat de 0,05 BTC à un nouveau cours → mouvement au cours du jour, le premier achat reste
    bal = { XXBT: { balance: '0.15' } };
    const t2 = setup(() => ({ error: [], result: bal }), { XXBTZUSD: { c: ['100000', '1'] } });
    await t2.krakenSync(acc, { keys, quiet: true });
    expect(acc.holdings[0].transactions.map(x => [x.type, x.qty, x.price])).toEqual([['BUY', 0.1, 90000], ['BUY', 0.05, 100000]]);
    expect(acc.cashAdjust).toEqual([]);
    // actif disparu : vendu entièrement
    bal = {};
    await setup(() => ({ error: [], result: bal }), {}).krakenSync(acc, { keys, quiet: true });
    expect(acc.holdings[0].transactions.at(-1)).toMatchObject({ type: 'SELL', qty: 0.15 });
  });
  it('paire inconnue de Kraken : nouvel essai actif par actif ; cours manquant signalé, la position reste', async () => {
    const t = setup({ XXBT: '1', FOO: '5' }, params => (params.includes(',') ? { error: ['EQuery:Unknown asset pair'] } : params.includes('XBT') ? { error: [], result: { XXBTZUSD: { c: ['10', '1'] } } } : { error: ['EQuery:Unknown asset pair'] }));
    const acc = { id: 'k', sync: { provider: 'kraken' }, holdings: [] };
    expect(await t.krakenSync(acc, { keys, quiet: true })).toBe(true);
    expect(acc.holdings.map(h => [h.ticker, h.currentPrice || 0])).toEqual([['BTC', 10], ['FOO', 0]]);
    expect(acc.sync.warning).toBe('Cours introuvable chez Kraken : FOO');
  });
  it('clés refusées : erreur notée sur le compte, positions inchangées', async () => {
    const t = setup(() => ({ error: ['EAPI:Invalid key'] }), {});
    const acc = { id: 'k', sync: { provider: 'kraken' }, holdings: [{ ticker: 'X', linkKey: 'X', transactions: [] }] };
    expect(await t.krakenSync(acc, { keys, quiet: true })).toBe(false);
    expect(acc.sync.error).toBe('Clés refusées par Kraken : vérifiez la clé API et la clé privée');
    expect(acc.holdings).toHaveLength(1);
  });
  it('nonce refusé une fois : un seul nouvel essai', async () => {
    let n = 0;
    const t = setup(() => (++n === 1 ? { error: ['EAPI:Invalid nonce'] } : { error: [], result: {} }), {});
    const acc = { id: 'k', sync: { provider: 'kraken' }, holdings: [] };
    expect(await t.krakenSync(acc, { keys, quiet: true })).toBe(true);
    expect(n).toBe(2);
  });
  it('sans clés sur l appareil : message, aucun appel', async () => {
    const post = vi.fn();
    const t = load({ linkedPost: post });
    const acc = { id: 'k', sync: { provider: 'kraken' } };
    expect(await t.krakenSync(acc, { quiet: true })).toBe(false);
    expect(acc.sync.error).toContain('Clés Kraken absentes');
    expect(post).not.toHaveBeenCalled();
  });
  it('inscrit au registre : deux champs, étapes guidées, devise EUR, problèmes de saisie explicites', () => {
    const t = load(), s = t.LINKED_SERVICES.kraken;
    expect(s.fields.map(f => f.id)).toEqual(['apiKey', 'secret']);
    expect(s.steps.join(' ')).toContain('Query Funds');
    expect(s.currency).toBe('EUR');
    expect(s.keysProblem(s.keysFrom({ apiKey: '', secret: '' }))).toBe('Collez la clé API');
    expect(s.keysProblem(s.keysFrom({ apiKey: 'a', secret: 'court' }))).toContain('pas complète');
    expect(s.keysReady(s.keysFrom({ apiKey: ' a ', secret: ' ' + secret + ' ' }))).toBe(true);
  });
});
