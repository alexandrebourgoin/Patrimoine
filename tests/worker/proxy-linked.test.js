// Route ?api= du proxy des cours (proxy-worker.ts) : seuls les appels déclarés relayés, clés transmises sans cache
import { describe, it, expect, vi, afterEach } from 'vitest';
import worker from '../../worker/proxy-worker.ts';

const req = (q, headers = {}, method = 'GET') => new Request('https://prix.dev/?' + q, { method, headers });
afterEach(() => vi.unstubAllGlobals());

describe('proxy des cours : comptes liés (eToro)', () => {
  it('pnl et instruments relayés vers eToro avec les clés, sans mise en cache', async () => {
    const seen = [];
    vi.stubGlobal('fetch', async (url, o) => { seen.push([url, o.headers]); return new Response('{"ok":1}', { status: 200 }); });
    const r = await worker.fetch(req('api=etoro&call=pnl', { 'x-api-key': 'A', 'x-user-key': 'U', 'x-request-id': 'id1' }));
    expect(r.status).toBe(200);
    expect(r.headers.get('Cache-Control')).toBe('no-store');
    expect(r.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(seen[0]).toEqual(['https://public-api.etoro.com/api/v1/trading/info/real/pnl', { 'x-api-key': 'A', 'x-user-key': 'U', 'x-request-id': 'id1' }]);
    await worker.fetch(req('api=etoro&call=instruments&ids=1001,abc,100000', { 'x-api-key': 'A', 'x-user-key': 'U' }));
    expect(seen[1][0]).toBe('https://public-api.etoro.com/api/v1/market-data/instruments?instrumentIds=1001,100000');
  });
  it('code d erreur eToro et Retry-After répercutés ; autre demande refusée sans appel', async () => {
    let calls = 0;
    vi.stubGlobal('fetch', async () => { calls++; return new Response('{}', { status: 429, headers: { 'Retry-After': '30' } }); });
    const r = await worker.fetch(req('api=etoro&call=pnl'));
    expect(r.status).toBe(429);
    expect(r.headers.get('Retry-After')).toBe('30');
    expect((await worker.fetch(req('api=etoro&call=execution'))).status).toBe(400);
    expect((await worker.fetch(req('api=etoro&call=instruments&ids=../x'))).status).toBe(400);
    expect((await worker.fetch(req('api=inconnu&call=pnl'))).status).toBe(400);
    expect((await worker.fetch(req('api=etoro&call=constructor'))).status).toBe(400);
    expect(calls).toBe(1);
  });
  it('pré-vol CORS : en-têtes des clés autorisés', async () => {
    const r = await worker.fetch(req('api=etoro&call=pnl', {}, 'OPTIONS'));
    expect(r.status).toBe(204);
    expect(r.headers.get('Access-Control-Allow-Headers')).toMatch(/x-user-key/);
  });
});

describe('proxy des cours : Kraken (signé sur l appareil) et adresses EVM', () => {
  const post = (q, body, headers = {}) => new Request('https://prix.dev/?' + q, { method: 'POST', headers, body });
  it('Kraken balance : POST relayé avec API-Key, API-Sign et le nonce seul ; jamais de clé privée attendue', async () => {
    const seen = [];
    vi.stubGlobal('fetch', async (url, o) => { seen.push([url, o]); return new Response('{"error":[],"result":{}}', { status: 200 }); });
    const r = await worker.fetch(post('api=kraken&call=balance', 'nonce=1733840000000000', { 'api-key': 'PUB', 'api-sign': 'SIG' }));
    expect(r.status).toBe(200);
    expect(seen[0][0]).toBe('https://api.kraken.com/0/private/BalanceEx');
    expect(seen[0][1]).toEqual({ method: 'POST', body: 'nonce=1733840000000000', headers: { 'api-key': 'PUB', 'api-sign': 'SIG', 'Content-Type': 'application/x-www-form-urlencoded' } });
  });
  it('Kraken : autre corps, GET sur un appel POST, paires invalides refusés sans appel ; ticker relayé', async () => {
    const seen = [];
    vi.stubGlobal('fetch', async url => { seen.push(url); return new Response('{}', { status: 200 }); });
    expect((await worker.fetch(post('api=kraken&call=balance', 'nonce=1&ordertype=limit'))).status).toBe(400);
    expect((await worker.fetch(req('api=kraken&call=balance'))).status).toBe(405);
    expect((await worker.fetch(req('api=kraken&call=ticker&pairs=../x'))).status).toBe(400);
    expect(seen).toEqual([]);
    await worker.fetch(req('api=kraken&call=ticker&pairs=XBTUSD,ETHUSD,bad!'));
    expect(seen[0]).toBe('https://api.kraken.com/0/public/Ticker?pair=XBTUSD,ETHUSD');
  });
  it('EVM : sans clé Ankr dans le worker → 501 (l appli lit réseau par réseau) ; avec clé → un appel multi-réseaux', async () => {
    const seen = [];
    vi.stubGlobal('fetch', async (url, o) => { seen.push([url, o]); return new Response('{"result":{"assets":[]}}', { status: 200 }); });
    const a = '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045';
    expect((await worker.fetch(req('api=evm&call=balances&address=' + a))).status).toBe(501);
    expect((await worker.fetch(req('api=evm&call=balances&address=0x12'), { ANKR_KEY: 'K' })).status).toBe(400);
    expect(seen).toEqual([]);
    const r = await worker.fetch(req('api=evm&call=balances&address=' + a), { ANKR_KEY: 'K' });
    expect(r.status).toBe(200);
    expect(seen[0][0]).toBe('https://rpc.ankr.com/multichain/K');
    expect(JSON.parse(seen[0][1].body)).toMatchObject({ method: 'ankr_getAccountBalance', params: { walletAddress: a, onlyWhitelisted: true } });
  });
  it('pré-vol CORS : POST et en-têtes Kraken autorisés', async () => {
    const r = await worker.fetch(req('api=kraken&call=balance', {}, 'OPTIONS'));
    expect(r.headers.get('Access-Control-Allow-Methods')).toContain('POST');
    expect(r.headers.get('Access-Control-Allow-Headers')).toMatch(/api-sign/);
    expect(r.headers.get('Access-Control-Allow-Headers')).toMatch(/content-type/);
  });
});
