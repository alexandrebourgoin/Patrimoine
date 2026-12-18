import { describe, it, expect, vi } from 'vitest';
import { loadClassic } from '../helpers/load-classic.js';
import { parseHTML, El } from '../helpers/mini-dom.js';

// Comptes liés (js/screens/linked.ts) : écran du compte lié (lecture seule), fenêtre « Mise à jour automatique » (choix du service, clé,
// synchro, suppression), intégration à la création de compte, « À surveiller ». Les éléments de la page sont des El (mini-dom) créés à la demande.

function make({ accounts, withWallet = false, keys = {}, syncResult = true, kraken = false, dirty = false } = {}) {
  const S = { accounts: accounts ?? [{ id: 'e1', name: 'eToro', sync: { provider: 'etoro', lastSync: 1000 }, holdings: [] }, { id: 'c1', name: 'Courant', type: 'PEA', bank: 'Bourso', holdings: [] }], dca: { programs: [] } };
  const calls = [], rec = n => vi.fn((...a) => { calls.push([n, ...a]); });
  const reg = {};
  const byId = id => (reg[id] ??= new El(id === 'ls-name' || id.startsWith('acc-') ? 'input' : 'div', { id }));
  const timers = [];
  const svc = { label: 'eToro', sub: 'Positions et solde', keyLabel: 'Clé API', keyPlaceholder: 'Collez votre clé', currency: 'USD', bank: 'eToro', logo: 'eT',
    steps: ['Étape <b>un</b>'], privacy: 'Votre clé passe par le proxy des cours, sans la garder.',
    keysFrom: t => ({ userKey: t }), keysReady: k => !!(k && k.userKey),
    sync: vi.fn(async (acc, o) => {
      calls.push(['sync', acc, o]);
      if (!syncResult) { acc.sync.error = 'Clé refusée'; return false; }
      acc.holdings = [{ name: 'Apple', ticker: 'AAPL', quantity: 2, valueRef: 300 }, { name: 'Vide', ticker: 'X', quantity: 0, valueRef: 0 }];
      acc.cashAdjust = [{ balances: { USD: 50 } }]; acc.value = 350; acc.sync.lastSync = 5;
      return true;
    }) };
  const LINKED_SERVICES = { etoro: svc };
  if (kraken) LINKED_SERVICES.kraken = { ...svc, label: 'Kraken', logo: 'K', fields: [{ id: 'apiKey', label: 'Clé API', placeholder: 'pub', type: 'text' }, { id: 'secret', label: 'Clé privée', placeholder: 'sec', type: 'password' }],
    keysFrom: v => ({ apiKey: v.apiKey, secret: v.secret }), keysReady: k => !!(k.apiKey && k.secret), keysProblem: k => !k.secret ? 'Collez la clé privée' : '' };
  const keyStore = { ...keys };
  const guard = [];
  const g = {
    S, SCREEN_BIND: {}, document: { getElementById: byId }, esc: s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'),
    toast: rec('toast'), go: rec('go'), renderScreen: rec('renderScreen'), refreshMain: rec('refreshMain'), saveData: rec('saveData'), closeAccModal: rec('closeAccModal'),
    fetchLivePrices: vi.fn(async () => { calls.push(['fetchLivePrices']); }), timeSince: t => 'il y a ' + t, setTimeout: fn => timers.push(fn),
    masked: v => v + ' €', maskedNative: (v, c) => v + ' ' + c, openConfirm: rec('openConfirm'), closeAccMenu: rec('closeAccMenu'),
    dirtyGuard: fn => { if (!dirty) return false; guard.push(fn); return true; }, dgClean: rec('dgClean'),
    LINKED_SERVICES,
    linkedService: a => (a && a.sync && LINKED_SERVICES[a.sync.provider]) || null, linkedKeys: id => keyStore[id] || null, linkedMask: k => '••' + k.slice(-2),
    linkedKeysSave: vi.fn((id, k) => { keyStore[id] = k; calls.push(['linkedKeysSave', id, k]); }), linkedKeysDelete: vi.fn(id => { delete keyStore[id]; calls.push(['linkedKeysDelete', id]); }),
    registerModal: rec('registerModal'), HOME_WATCH: {}, _menuAccId: null, _accDraft: false,
  };
  if (withWallet) g.openWalletSheet = rec('openWalletSheet');
  const m = loadClassic('js/screens/linked.ts', { globals: g, exports: ['linkedChipHTML', 'bindLinkedAccount', 'openLinkedSheet', 'closeLinkedSheet', 'submitLinkedSheet', 'linkedCreateFromPreview',
    'linkedAccReset', 'linkedDetach', 'linkedDetachConfirm', 'linkedMenuSync', 'linkedIsAuto', 'linkedReplaceHint', 'cur: () => _ls', 'setMenu: v => { _menuAccId = v; }'] });
  const t = { S, g, calls, reg, byId, svc, keyStore, timers, guard, ...m, names: () => calls.map(c => c[0]), shown: () => byId('ls-sheet').classList.contains('show') };
  t.hidden = id => byId(id).classList.contains('hidden');
  t.rows = () => byId('ls-list').querySelectorAll('.ls-svc');
  t.rowIds = () => t.rows().map(r => r.dataset.svc);
  t.inputs = () => byId('ls-fields').querySelectorAll('[data-field]');
  t.fill = (...vals) => t.inputs().forEach((i, k) => { i.value = vals[k] ?? ''; });
  return t;
}

describe('compte lié : écran du compte (lecture seule)', () => {
  const screen = () => parseHTML(`<div id="scr">
    <div class="row gap8"><button id="js-cf-btn"></button></div><div style="display:flex;flex-wrap:wrap"><button id="js-ca-btn"></button></div>
    <button id="js-add-hold"></button><div class="row"><span id="js-mcnt"></span></div><div id="js-moves"></div>
    <div id="js-holds"><div class="hold-item" id="h1"><b>AIR</b><button class="hold-watch-btn" id="w1"></button></div><div class="autre" id="x"></div></div>
    <div id="js-linked"></div></div>`).querySelector('#scr');
  it('compte non lié : rien n est retiré, aucune classe acc-synced', () => {
    const t = make(), el = screen(), before = el.all().length;
    t.bindLinkedAccount(el, t.S.accounts[1]);
    expect(el.classList.contains('acc-synced')).toBe(false);
    expect(el.all().length).toBe(before);
    el.querySelector('#h1').click();
    expect(t.names()).not.toContain('toast');
  });
  it('compte lié : saisies manuelles et relevé retirés, classe acc-synced', () => {
    const t = make(), el = screen();
    t.bindLinkedAccount(el, t.S.accounts[0]);
    expect(el.classList.contains('acc-synced')).toBe(true);
    for (const sel of ['#js-cf-btn', '#js-ca-btn', '#js-add-hold', '#js-mcnt', '#js-moves']) expect(el.querySelector(sel), sel).toBeNull();
    expect(el.querySelector('.row.gap8')).toBeNull();            // la ligne entière disparaît, pas seulement le bouton
    expect(el.querySelector('div[style*="flex-wrap"]')).toBeNull();
    expect(el.querySelector('.row')).toBeNull();                 // ligne du compteur de mouvements
    expect(el.querySelector('#js-holds')).not.toBeNull();
    expect(el.querySelector('#js-linked')).not.toBeNull();
  });
  it('bouton sans conteneur de ligne : seul le bouton est retiré', () => {
    const t = make(), el = parseHTML('<div id="s"><button id="js-cf-btn"></button><i id="keep"></i></div>').querySelector('#s');
    t.bindLinkedAccount(el, t.S.accounts[0]);
    expect(el.querySelector('#js-cf-btn')).toBeNull();
    expect(el.querySelector('#keep')).not.toBeNull();
  });
  it('toucher une position : message lecture seule et la fiche ne s ouvre pas ; ni sur une autre zone ni sur l étoile de suivi', () => {
    const t = make(), el = screen(), outer = vi.fn();
    el.querySelector('#js-holds').parent.addEventListener('click', outer);
    t.bindLinkedAccount(el, t.S.accounts[0]);
    el.querySelector('#js-holds').parent.addEventListener('click', outer);
    el.querySelector('#h1').click();
    expect(t.calls.filter(c => c[0] === 'toast')).toEqual([['toast', 'Position gérée par eToro (lecture seule)']]);
    expect(outer).not.toHaveBeenCalled();                        // stopPropagation : la délégation de l écran ne reçoit rien
    el.querySelector('#x').click();
    el.querySelector('#w1').click();
    expect(t.calls.filter(c => c[0] === 'toast')).toHaveLength(1);
  });
  it('toucher la pastille ouvre la fenêtre sur ce compte', () => {
    const t = make(), el = screen();
    t.bindLinkedAccount(el, t.S.accounts[0]);
    el.querySelector('#js-linked').click();
    expect(t.cur()).toMatchObject({ accId: 'e1', svcId: 'etoro', step: 'key' });
    expect(t.shown()).toBe(true);
  });
});

describe('compte relié : choix de la source', () => {
  it('création : titre, plateformes du registre, « bientôt », renoncer ; identifiants et aperçu masqués', () => {
    const t = make({ kraken: true }); t.openLinkedSheet();
    expect(t.byId('ls-title').textContent).toBe('Relier le compte');
    expect(t.hidden('ls-list')).toBe(false); expect(t.hidden('ls-key')).toBe(true); expect(t.hidden('ls-preview')).toBe(true);
    expect(t.hidden('ls-back')).toBe(true);
    expect(t.rowIds()).toEqual(['etoro', 'kraken']);
    const html = t.byId('ls-list').innerHTML;
    expect(html).toContain('Bientôt'); expect(html).toContain('Binance'); expect(html).toContain('Bitpanda');
    expect(html).toContain('Non merci, saisie manuelle');
    expect(html).toContain("rien n'est saisi à la main");
    expect(t.shown()).toBe(true);
  });
  it('suivi d adresses chargé : rubrique « Blockchain » avec l adresse publique', () => {
    const t = make({ withWallet: true }); t.openLinkedSheet();
    expect(t.rowIds()).toEqual(['etoro', '__wallet']);
    expect(t.byId('ls-list').innerHTML).toContain('tous les réseaux EVM');
  });
  it('la fiche de création est masquée pendant la liaison puis revient telle quelle si on renonce', () => {
    const t = make(); t.byId('acc-modal-sheet').classList.add('show');
    t.openLinkedSheet();
    expect(t.byId('acc-modal-sheet').classList.contains('show')).toBe(false);
    t.byId('ls-list').querySelector('#ls-none').click();
    expect(t.shown()).toBe(false);
    expect(t.byId('acc-modal-sheet').classList.contains('show')).toBe(true);
    expect(t.byId('acc-modal-bg').classList.contains('show')).toBe(false);
  });
  it('sur un compte existant, la fiche de création n est pas touchée', () => {
    const t = make(); t.byId('acc-modal-sheet').classList.add('show');
    t.openLinkedSheet({ accId: 'e1' });
    expect(t.byId('acc-modal-sheet').classList.contains('show')).toBe(true);
  });
  it('toucher une plateforme : étapes guidées, champ de clé, « Tester la connexion », focus différé', () => {
    const t = make(); t.openLinkedSheet();
    t.rows()[0].click();
    expect(t.cur()).toMatchObject({ svcId: 'etoro', step: 'key' });
    expect(t.hidden('ls-list')).toBe(true); expect(t.hidden('ls-key')).toBe(false);
    expect(t.byId('ls-title').textContent).toBe('eToro');
    expect(t.byId('ls-steps').innerHTML).toBe('<li>Étape <b>un</b></li>');
    expect(t.inputs()).toHaveLength(1);
    expect(t.byId('ls-fields').innerHTML).toContain('Clé API');
    expect(t.byId('ls-transit').innerHTML).toContain('sans la garder');
    expect(t.byId('ls-ok').textContent).toBe('Tester la connexion');
    expect(t.hidden('ls-back')).toBe(false); expect(t.hidden('ls-sync')).toBe(true); expect(t.hidden('ls-del')).toBe(true); expect(t.hidden('ls-unlink')).toBe(true);
    t.timers.forEach(f => f());
  });
  it('Kraken : deux champs (clé API, clé privée) ; message précis si la clé privée manque', async () => {
    const t = make({ kraken: true }); t.openLinkedSheet(); t.rows()[1].click();
    expect(t.inputs().map(i => i.dataset.field)).toEqual(['apiKey', 'secret']);
    t.fill('pub');
    await t.submitLinkedSheet();
    expect(t.byId('ls-err').textContent).toBe('Collez la clé privée');
    expect(t.names()).not.toContain('sync');
  });
  it('« ‹ Autre source » sans saisie : retour direct à la liste', () => {
    const t = make(); t.openLinkedSheet(); t.rows()[0].click();
    t.byId('ls-back').click();
    expect(t.cur()).toMatchObject({ svcId: null, step: 'pick' });
    expect(t.hidden('ls-list')).toBe(false);
  });
  it('« ‹ Autre source » après une saisie : confirmation d abord, retour seulement si on abandonne', () => {
    const t = make({ dirty: true }); t.openLinkedSheet(); t.rows()[0].click();
    t.byId('ls-back').click();
    expect(t.cur().step).toBe('key');               // rien ne bouge tant que la question est posée
    t.guard[0]();                                    // « Abandonner »
    expect(t.cur().step).toBe('pick');
  });
  it('« Non merci » et entrée « __wallet » : l adresse prend le relais avec la fiche masquée, nom et banque', () => {
    const t = make({ withWallet: true }); t.byId('acc-modal-sheet').classList.add('show');
    t.byId('acc-name').value = ' Mon BTC '; t.byId('acc-bank').value = ' Ledger ';
    t.openLinkedSheet(); t.rows()[1].click();
    expect(t.shown()).toBe(false);
    const call = t.calls.find(c => c[0] === 'openWalletSheet');
    expect(call[1]).toBeNull();
    expect(call[2]).toMatchObject({ name: 'Mon BTC', bank: 'Ledger', replaceId: null, back: true });
    expect(call[2].parents.map(p => p.id)).toEqual(['acc-modal-sheet']);
    expect(t.byId('acc-modal-sheet').classList.contains('show')).toBe(false);   // la fenêtre d adresse la rendra si on renonce
    expect(t.names()).not.toContain('closeAccModal');
  });
  it('fond, croix et retour Android (registerModal) ferment la fenêtre', () => {
    const t = make();
    t.openLinkedSheet(); t.byId('ls-bg').click(); expect(t.shown()).toBe(false);
    t.openLinkedSheet(); t.byId('ls-close').click(); expect(t.shown()).toBe(false);
    const reg = t.calls.find(c => c[0] === 'registerModal');
    expect(reg[1]).toBe('ls-sheet');
    t.openLinkedSheet(); reg[2](); expect(t.shown()).toBe(false);
  });
});

describe('compte relié : connexion, aperçu, création', () => {
  const ready = (o = {}) => {
    const t = make(o); t.byId('acc-modal-sheet').classList.add('show');
    t.byId('acc-name').value = 'Mon eToro'; t.byId('acc-type').value = 'Compte-titres'; t.byId('acc-bank').value = '';
    t.openLinkedSheet(); t.rows()[0].click(); t.fill(' clé ');
    return t;
  };
  it('clé vide : message, aucun appel', async () => {
    const t = make(); t.openLinkedSheet(); t.rows()[0].click();
    await t.submitLinkedSheet();
    expect(t.byId('ls-err').textContent).toBe('Clé API : collez-la avant de tester');
    expect(t.names()).not.toContain('sync');
  });
  it('tester : lecture sur un compte provisoire (nom, type de la fiche, banque et devise du service), aperçu, rien d enregistré', async () => {
    const t = ready();
    await t.submitLinkedSheet();
    const [, acc, o] = t.calls.find(c => c[0] === 'sync');
    expect(acc).toMatchObject({ name: 'Mon eToro', type: 'Compte-titres', bank: 'eToro', currency: 'USD', sync: { provider: 'etoro' } });
    expect(o).toEqual({ keys: { userKey: 'clé' }, quiet: true });
    expect(t.cur().step).toBe('preview');
    expect(t.hidden('ls-preview')).toBe(false); expect(t.hidden('ls-key')).toBe(true);
    expect(t.byId('ls-pv-total').innerHTML).toBe('350 €');
    expect(t.byId('ls-pv-list').innerHTML).toContain('Apple');
    expect(t.byId('ls-pv-list').innerHTML).not.toContain('Vide');          // position à zéro non montrée
    expect(t.byId('ls-pv-list').innerHTML).toContain('50 USD');            // liquidités
    expect(t.byId('ls-pv-sub').textContent).toBe('1 position et des liquidités · lu chez eToro');
    expect(t.byId('ls-name').value).toBe('Mon eToro');
    expect(t.S.accounts).toHaveLength(2);
    expect(t.names()).not.toContain('linkedKeysSave');
    expect(t.byId('ls-back').textContent).toBe('‹ Modifier les clés');
  });
  it('plateforme crypto (Kraken) : type « Crypto / Exchange » imposé, quel que soit le type proposé par la fiche', async () => {
    const t = make({ kraken: true }); t.byId('acc-modal-sheet').classList.add('show'); t.byId('acc-type').value = 'CTO';
    t.LINKED_SERVICES = null; t.g.LINKED_SERVICES.kraken.accType = 'Crypto / Exchange';
    t.openLinkedSheet(); t.rows()[1].click(); t.fill('pub', 'sec'); await t.submitLinkedSheet();
    expect(t.calls.find(c => c[0] === 'sync')[1]).toMatchObject({ type: 'Crypto / Exchange', bank: 'eToro', sync: { provider: 'kraken' } });
  });
  it('« Créer le compte » : compte ajouté, clé gardée, fiche de création fermée, écran du compte', async () => {
    const t = ready(); await t.submitLinkedSheet();
    t.byId('ls-name').value = ' Trading ';
    t.byId('ls-create').click();
    const acc = t.S.accounts[2];
    expect(acc.name).toBe('Trading');
    expect(t.keyStore[acc.id]).toEqual({ userKey: 'clé' });
    expect(t.names()).toEqual(expect.arrayContaining(['saveData', 'closeAccModal', 'refreshMain', 'go', 'toast']));
    expect(t.S.accountId).toBe(acc.id);
    expect(t.shown()).toBe(false);
    expect(t.byId('acc-modal-sheet').classList.contains('show')).toBe(false);   // la fiche ne revient pas : le compte existe
  });
  it('le service refuse : son message, on reste sur les identifiants, rien de créé', async () => {
    const t = ready({ syncResult: false }); await t.submitLinkedSheet();
    expect(t.byId('ls-err').textContent).toBe('Clé refusée');
    expect(t.cur().step).toBe('key');
    expect(t.S.accounts).toHaveLength(2);
  });
  it('fenêtre fermée pendant la connexion : pas d aperçu, rien de créé', async () => {
    const t = ready();
    const p = t.submitLinkedSheet(); t.closeLinkedSheet(); await p;
    expect(t.S.accounts).toHaveLength(2);
    expect(t.shown()).toBe(false);
  });
  it('« ‹ Modifier les clés » depuis l aperçu : retour aux identifiants, saisie conservée', async () => {
    const t = ready(); await t.submitLinkedSheet();
    t.byId('ls-back').click();
    expect(t.cur().step).toBe('key');
    expect(t.inputs()[0].value).toBe(' clé ');
  });
  it('remplacement d un compte saisi à la main : explication, nom « (auto) », inséré après l ancien qui passe en observateur', async () => {
    const t = make(); t.S.dca.programs = [{ lines: [{ accId: 'c1' }] }];
    t.openLinkedSheet({ replaceId: 'c1', parents: [] });
    expect(t.byId('ls-title').textContent).toBe('Remplacer par un compte automatique');
    expect(t.byId('ls-list').innerHTML).toContain('observateur');
    expect(t.byId('ls-list').innerHTML).toContain('Annuler');
    t.rows()[0].click(); t.fill('k'); await t.submitLinkedSheet();
    expect(t.calls.find(c => c[0] === 'sync')[1]).toMatchObject({ name: 'Courant (auto)', type: 'PEA', bank: 'Bourso' });
    t.byId('ls-create').click();
    expect(t.S.accounts.map(a => a.id)[1]).toBe('c1');
    expect(t.S.accounts[2].name).toBe('Courant (auto)');
    expect(t.S.accounts[1].observer).toBe(true);
    expect(t.names()).not.toContain('closeAccModal');
    t.timers.forEach(f => f());
    expect(t.calls.filter(c => c[0] === 'toast').pop()[1]).toBe('1 DCA alimente encore « Courant » : pensez à le modifier');
  });
});

describe('compte relié : réglages d un compte existant', () => {
  it('statut, « Tester et enregistrer », synchro, passage en manuel et suppression visibles ; clé actuelle masquée', () => {
    const t = make({ keys: { e1: { userKey: 'secret42' } } }); t.openLinkedSheet({ accId: 'e1' });
    expect(t.byId('ls-status').innerHTML).toContain('il y a 1000');
    expect(t.byId('ls-ok').textContent).toBe('Tester et enregistrer');
    for (const id of ['ls-sync', 'ls-unlink', 'ls-del']) expect(t.hidden(id), id).toBe(false);
    expect(t.hidden('ls-back')).toBe(true);
    expect(t.byId('ls-fields').innerHTML).toContain('Actuelle : ••42');
  });
  it('erreur échappée dans le statut ; sans clé : pas de suppression', () => {
    const t = make({ accounts: [{ id: 'e1', name: 'X', sync: { provider: 'etoro', error: '<b>non</b>' } }] }); t.openLinkedSheet({ accId: 'e1' });
    expect(t.byId('ls-status').innerHTML).toContain('&lt;b>non');
    expect(t.byId('ls-status').innerHTML).toContain('jamais');
    expect(t.hidden('ls-del')).toBe(true);
  });
  it('champ laissé vide : la clé actuelle est testée puis réenregistrée', async () => {
    const t = make({ keys: { e1: { userKey: 'old' } } }); t.openLinkedSheet({ accId: 'e1' });
    await t.submitLinkedSheet();
    expect(t.calls.find(c => c[0] === 'sync')[2]).toEqual({ keys: { userKey: 'old' }, quiet: true });
    expect(t.keyStore.e1).toEqual({ userKey: 'old' });
    expect(t.shown()).toBe(false);
  });
  it('Synchroniser : fermez, relancez les cours (comptes liés compris) puis redessine', async () => {
    const t = make(); t.openLinkedSheet({ accId: 'e1' });
    t.byId('ls-sync').click(); await Promise.resolve(); await Promise.resolve();
    expect(t.names()).toEqual(expect.arrayContaining(['fetchLivePrices', 'renderScreen']));
  });
  it('Supprimer la clé : confirmation, puis effacée, compte signalé, enregistré, message', () => {
    const t = make({ keys: { e1: { userKey: 'k' } } }); t.openLinkedSheet({ accId: 'e1' });
    t.byId('ls-del').click();
    expect(t.keyStore.e1).toEqual({ userKey: 'k' });   // rien avant la confirmation
    const c = t.calls.find(x => x[0] === 'openConfirm');
    expect(c[1]).toContain('de cet appareil ? Le compte ne sera plus mis à jour');
    expect(c[3]).toBe('Supprimer la clé');
    c[2]();
    expect(t.keyStore.e1).toBeUndefined();
    expect(t.S.accounts[0].sync.error).toContain('Clé supprimée');
    expect(t.names()).toEqual(expect.arrayContaining(['saveData', 'toast']));
  });
  it('« Passer en saisie manuelle » depuis les réglages : confirmation demandée', () => {
    const t = make(); t.openLinkedSheet({ accId: 'e1' });
    t.byId('ls-unlink').click();
    expect(t.shown()).toBe(false);
    expect(t.calls.find(c => c[0] === 'openConfirm')[3]).toBe('Passer en saisie manuelle');
  });
});

describe('saisie manuelle ↔ automatique', () => {
  it('linkedDetach : liaison, adresses, marques des positions et clé retirées ; positions et historique gardés', () => {
    const t = make({ keys: { k1: { apiKey: 'a' } } });
    const acc = { id: 'k1', sync: { provider: 'kraken' }, wallets: [{ chain: 'btc' }], walletSync: { at: 1 },
      holdings: [{ ticker: 'BTC', sync: 'kraken', linkKey: 'BTC', wallet: { key: 'btc' }, transactions: [{ type: 'BUY', qty: 1 }] }] };
    t.linkedDetach(acc);
    expect(acc).toEqual({ id: 'k1', holdings: [{ ticker: 'BTC', transactions: [{ type: 'BUY', qty: 1 }] }] });
    expect(t.keyStore.k1).toBeUndefined();
  });
  it('confirmation : à l accord, compte détaché, enregistré, écran redessiné', () => {
    const t = make(); t.S.screen = 'account'; t.S.accountId = 'e1';
    t.linkedDetachConfirm(t.S.accounts[0]);
    const c = t.calls.find(x => x[0] === 'openConfirm');
    expect(c[1]).toContain('« eToro » en saisie manuelle');
    c[2]();
    expect(t.S.accounts[0].sync).toBeUndefined();
    expect(t.names()).toEqual(expect.arrayContaining(['saveData', 'refreshMain', 'renderScreen', 'toast']));
  });
  it('menu ⋯ : libellé selon le compte ; automatique → confirmation, manuel → remplacement', () => {
    const t = make(), item = t.byId('acc-action-auto');
    item.innerHTML = '<div data-label></div><div data-sub></div>';
    t.linkedMenuSync(t.S.accounts[0]);
    expect(item.querySelector('[data-label]').textContent).toBe('Passer en saisie manuelle');
    t.linkedMenuSync(t.S.accounts[1]);
    expect(item.querySelector('[data-label]').textContent).toBe('Remplacer par un compte automatique');
    expect(t.linkedIsAuto({ wallets: [{}] })).toBe(true);
    expect(t.linkedIsAuto({ wallets: [] })).toBe(false);
  });
  it('lien de la fiche de création masqué quand elle prépare un compte d import (brouillon)', () => {
    const t = make(); t.linkedAccReset();
    expect(t.hidden('acc-link-api')).toBe(false);
  });
  it('« À surveiller » : message d erreur du service échappé', () => {
    const t = make({ accounts: [{ id: 'e1', name: 'E', sync: { provider: 'etoro', error: '<i>x</i>', lastSync: 1 } }] });
    expect(t.g.HOME_WATCH.linked()[0].sub).toBe('&lt;i>x&lt;/i>');
  });
});
