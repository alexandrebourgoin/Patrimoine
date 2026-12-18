import { describe, expect, it, vi } from 'vitest';
import { loadClassic } from '../helpers/load-classic.js';

// Carte « Adresses publiques », fenêtre d'ajout et synchronisation (js/screens/wallet.ts)
const svc = loadClassic('js/services/wallet.ts', { exports: ['WALLET_CHAINS', 'WALLET_EVM_NETS', 'WALLET_STALE_MS', 'walletIsEvm', 'walletDetectChain', 'walletAddressError', 'walletSameAddress', 'walletShort', 'walletApply'] });
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function setup({ accounts, sync, prices } = {}) {
  const els = {};
  const el = id => (els[id] ||= { id, value: '', textContent: '', disabled: false, handlers: {}, classList: { on: new Set(), add(c) { this.on.add(c); }, remove(c) { this.on.delete(c); }, contains(c) { return this.on.has(c); }, toggle(c, v) { (v ?? !this.on.has(c)) ? this.on.add(c) : this.on.delete(c); } },
    addEventListener(t, f) { this.handlers[t] = f; } });
  const S = { accounts: accounts || [{ id: 'w', name: 'Ledger', type: 'Crypto / Exchange', holdings: [] }], screen: 'account', accountId: 'w' };
  const calls = { toasts: [], refresh: 0, render: 0, sync: [] };
  const walletSyncAccount = vi.fn(async acc => { calls.sync.push(acc.wallets.map(w => w.address)); return sync ? sync(acc) : { ok: true, added: 1, changed: 0, removed: 0 }; });
  const api = loadClassic('js/screens/wallet.ts', {
    globals: { ...svc, S, esc, document: { getElementById: el, body: null }, timeSince: () => 'il y a 2 min', toast: m => calls.toasts.push(m),
      refreshMain: () => calls.refresh++, renderScreen: () => calls.render++, openConfirm: (m, cb) => { calls.confirm = { m, cb }; },
      walletSyncAccount, recalcHolding: () => {}, accTotal: () => 0, registerModal: () => {},
      ...(prices ? { fetchLivePrices: prices } : {}) },
    exports: ['walletCardHTML', 'walletEnabled', 'openWalletSheet', 'submitWalletSheet', 'walletSyncAll', ...(prices ? ['fetchLivePrices'] : [])],
  });
  return { api, S, el, calls, walletSyncAccount };
}

describe('carte du compte', () => {
  it('compte crypto sans adresse : invitation à suivre une adresse ; autres comptes : rien', () => {
    const t = setup();
    expect(t.api.walletCardHTML(t.S.accounts[0])).toContain('Suivre une adresse publique');
    expect(t.api.walletCardHTML({ type: "Plan d'Épargne en Actions (PEA)", holdings: [] })).toBe('');
    expect(t.api.walletCardHTML({ type: 'Crypto / Exchange', observer: true, holdings: [] })).toBe('');
  });
  it('compte qui contient déjà des positions saisies à la main (plateforme) : pas d\'invitation, ajout refusé', async () => {
    const kraken = { id: 'k', name: 'Kraken', type: 'Crypto / Exchange', holdings: [{ ticker: 'ETH', transactions: [{ type: 'BUY', qty: 2 }] }] };
    const t = setup({ accounts: [kraken] });
    expect(t.api.walletCardHTML(kraken)).toBe('');
    t.api.openWalletSheet('k'); t.el('wal-addr').value = '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045'; t.el('wal-chain').value = 'evm';
    await t.api.submitWalletSheet();
    expect(t.el('wal-err').textContent).toBe('Ce compte contient des positions saisies à la main : créez plutôt un compte dédié à cette adresse.');
    expect(t.walletSyncAccount).not.toHaveBeenCalled();
    kraken.holdings[0].transactions.push({ type: 'SELL', qty: 2 });   // tout vendu : l'invitation revient
    expect(t.api.walletCardHTML(kraken)).toContain('Suivre une adresse publique');
  });
  it('adresses listées (blockchain, adresse courte, lien explorateur), état de la synchro, erreur visible', () => {
    const t = setup();
    const acc = { ...t.S.accounts[0], wallets: [{ chain: 'btc', address: 'bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq' }], walletSync: { at: 1 } };
    let html = t.api.walletCardHTML(acc);
    expect(html).toContain('Bitcoin · <span class="t-num" style="color:var(--text2)">bc1qar…5mdq</span>');
    expect(html).toContain('https://mempool.space/address/bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq');
    expect(html).toContain('Soldes lus sur la blockchain il y a 2 min');
    acc.walletSync = { at: 1, error: 'Bitcoin bc1qar…5mdq : pas de réponse du réseau', errorAt: 2 };
    html = t.api.walletCardHTML(acc);
    expect(html).toContain('⚠ Bitcoin bc1qar…5mdq : pas de réponse du réseau');
    expect(html).toContain('dernier solde il y a 2 min');
  });
});

describe('fenêtre « Suivre une adresse »', () => {
  const fill = (t, addr, chain) => { t.el('wal-addr').value = addr; t.el('wal-chain').value = chain; };
  it('adresse valide : ajoutée, soldes lus, fenêtre fermée, écrans rafraîchis', async () => {
    const t = setup();
    t.api.openWalletSheet('w');
    expect(t.el('wal-sheet').classList.contains('show')).toBe(true);
    fill(t, '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045', 'evm');
    await t.api.submitWalletSheet();
    expect(t.S.accounts[0].wallets).toEqual([{ chain: 'evm', address: '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045' }]);
    expect(t.el('wal-sheet').classList.contains('show')).toBe(false);
    expect(t.calls.refresh).toBe(1);
    expect(t.calls.toasts.at(-1)).toBe("1 actif ajouté depuis l'adresse ✓");
  });
  it('phrase de récupération refusée sans rien envoyer au réseau', async () => {
    const t = setup();
    t.api.openWalletSheet('w'); fill(t, 'abandon '.repeat(12).trim(), 'btc');
    await t.api.submitWalletSheet();
    expect(t.el('wal-err').textContent).toContain('phrase de récupération');
    expect(t.walletSyncAccount).not.toHaveBeenCalled();
    expect(t.S.accounts[0].wallets).toBeUndefined();
  });
  it('adresse 0x : lue sur tous les réseaux EVM ; la carte dit où elle a été trouvée et quel réseau n\'a pas répondu', () => {
    const t = setup();
    const acc = { ...t.S.accounts[0], wallets: [{ chain: 'evm', address: '0x6c3ffef76eb14780c876bb7113f4ee41fc717fa5', found: ['eth', 'op'] }], walletSync: { at: 1, partial: 'Polygon sans réponse : soldes de ce réseau inchangés' } };
    const html = t.api.walletCardHTML(acc);
    expect(html).toContain('Ethereum &amp; réseaux EVM · <span class="t-num" style="color:var(--text2)">0x6c3f…7fa5</span>');
    expect(html).toContain('Trouvée sur Ethereum, Optimism');
    expect(html).toContain('⚠ Polygon sans réponse : soldes de ce réseau inchangés');
  });
  it('doublon (même compte ou autre compte) refusé', async () => {
    // ancienne saisie « Ethereum seul » dans un autre compte : la même adresse en multi-réseaux est un doublon
    const t = setup({ accounts: [{ id: 'w', name: 'Ledger', type: 'Crypto / Exchange', holdings: [] }, { id: 'x', name: 'Trezor', type: 'Crypto / Exchange', holdings: [], wallets: [{ chain: 'eth', address: '0xd8da6bf26964af9d7eed9e03e53415d37aa96045' }] }] });
    t.api.openWalletSheet('w'); fill(t, '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045', 'evm');
    await t.api.submitWalletSheet();
    expect(t.el('wal-err').textContent).toBe('Cette adresse est déjà suivie dans « Trezor »');
  });
  it('lecture impossible : l\'adresse n\'est PAS ajoutée, message affiché, on peut réessayer', async () => {
    const t = setup({ sync: () => ({ ok: false, error: 'Bitcoin bc1qar…5mdq : pas de réponse du réseau' }) });
    t.api.openWalletSheet('w'); fill(t, 'bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq', 'btc');
    await t.api.submitWalletSheet();
    expect(t.S.accounts[0].wallets).toEqual([]);
    expect(t.el('wal-err').textContent).toBe('Lecture impossible : Bitcoin bc1qar…5mdq : pas de réponse du réseau');
    expect(t.el('wal-submit').disabled).toBe(false);
  });
});

describe('créer un compte à partir d\'une adresse (« Mise à jour automatique » → « Adresse crypto »)', () => {
  const fill = (t, addr, chain) => { t.el('wal-addr').value = addr; t.el('wal-chain').value = chain; };
  it('compte créé SEULEMENT si l\'adresse est lue ; nom repris de la création de compte, modifiable', async () => {
    const t = setup({ accounts: [] });
    t.S.screen = 'comptes';
    t.api.openWalletSheet(null, { name: 'Ledger', bank: '' });
    expect(t.el('wal-name').value).toBe('Ledger');
    expect(t.el('wal-submit').textContent).toBe('Créer le compte et lire les soldes');
    fill(t, '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045', 'evm');
    await t.api.submitWalletSheet();
    expect(t.S.accounts).toHaveLength(1);
    expect(t.S.accounts[0]).toMatchObject({ name: 'Ledger', type: 'Crypto / Exchange', bank: 'Portefeuille personnel', currency: 'USD', wallets: [{ chain: 'evm', address: '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045' }] });
    expect(t.calls.toasts.at(-1)).toBe("Compte « Ledger » créé · 1 actif ajouté depuis l'adresse ✓");
  });
  it('lecture impossible ou fenêtre fermée : aucun compte créé', async () => {
    const t = setup({ accounts: [], sync: () => ({ ok: false, error: 'Ethereum & réseaux EVM 0xd8dA…6045 : pas de réponse du réseau' }) });
    t.api.openWalletSheet(null, { name: 'Ledger' });
    fill(t, '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045', 'evm');
    await t.api.submitWalletSheet();
    expect(t.S.accounts).toEqual([]);
    expect(t.el('wal-err').textContent).toContain('Lecture impossible');
    expect(t.el('wal-submit').textContent).toBe('Créer le compte et lire les soldes');
  });
  it('ensuite, ajouter une adresse à un compte existant redevient le mode normal', () => {
    const t = setup();
    t.api.openWalletSheet(null, { name: 'X' });
    t.api.openWalletSheet('w');
    expect(t.el('wal-name-row').classList.contains('hidden')).toBe(true);
    expect(t.el('wal-submit').textContent).toBe('Ajouter et lire les soldes');
  });
});

describe('synchronisation automatique', () => {
  it('« Actualiser » des cours relit aussi les adresses suivies, après les cours', async () => {
    const order = [];
    const t = setup({ accounts: [{ id: 'w', type: 'Crypto / Exchange', holdings: [], wallets: [{ chain: 'btc', address: 'a' }] }], prices: async () => { order.push('cours'); return 'ok'; } });
    t.walletSyncAccount.mockImplementation(async () => { order.push('adresses'); return { ok: true }; });
    expect(await t.api.fetchLivePrices()).toBe('ok');
    expect(order).toEqual(['cours', 'adresses']);
  });
  it('au démarrage : seulement les comptes dont la dernière synchro a plus de 30 min ; échec signalé', async () => {
    const now = Date.now();
    const t = setup({ accounts: [
      { id: 'a', type: 'Crypto / Exchange', holdings: [], wallets: [{ chain: 'btc', address: 'récent' }], walletSync: { at: now - 60e3 } },
      { id: 'b', type: 'Crypto / Exchange', holdings: [], wallets: [{ chain: 'btc', address: 'ancien' }], walletSync: { at: now - 3600e3 } },
      { id: 'c', type: 'Crypto / Exchange', holdings: [] },
    ], sync: () => ({ ok: false, error: 'x' }) });
    expect(await t.api.walletSyncAll(true)).toBe(1);
    expect(t.calls.sync).toEqual([['ancien']]);
    expect(t.calls.toasts.at(-1)).toBe('⚠ Un compte crypto non synchronisé (adresse publique)');
  });
});
