import { describe, it, expect, vi } from 'vitest';
import { loadClassic } from '../helpers/load-classic.js';
import { parseHTML, El } from '../helpers/mini-dom.js';

// Comptes liés (js/screens/linked.js) : écran du compte lié (lecture seule), fenêtre « Mise à jour automatique » (choix du service, clé,
// synchro, suppression), intégration à la création de compte, « À surveiller ». Les éléments de la page sont des El (mini-dom) créés à la demande.

function make({ accounts, withWallet = false, keys = {}, syncResult = true } = {}) {
  const S = { accounts: accounts ?? [{ id: 'e1', name: 'eToro', sync: { provider: 'etoro', lastSync: 1000 } }, { id: 'c1', name: 'Courant' }] };
  const calls = [], rec = n => vi.fn((...a) => { calls.push([n, ...a]); });
  const reg = {};
  const byId = id => (reg[id] ??= id === 'acc-link-recap' ? parseHTML('<div id="acc-link-recap"><span data-name></span></div>').children[0] : new El('div', { id }));
  const timers = [];
  const svc = { label: 'eToro', sub: 'Positions et solde', keyLabel: 'Clé API', keyPlaceholder: 'Colle ta clé', help: '<b>aide</b>', currency: 'USD', bank: 'eToro',
    keysFrom: t => ({ userKey: t }), keysReady: k => !!(k && k.userKey), sync: vi.fn(async (...a) => { calls.push(['sync', ...a]); return syncResult; }) };
  const LINKED_SERVICES = { etoro: svc };
  const keyStore = { ...keys };
  const g = {
    S, SCREEN_BIND: {}, document: { getElementById: byId }, esc: s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'),
    toast: rec('toast'), go: rec('go'), renderScreen: rec('renderScreen'), refreshMain: rec('refreshMain'), saveData: rec('saveData'), closeAccModal: rec('closeAccModal'),
    fetchLivePrices: vi.fn(async () => { calls.push(['fetchLivePrices']); }), timeSince: t => 'il y a ' + t, setTimeout: fn => timers.push(fn),
    LINKED_SERVICES, LINKED_SOON: [{ label: 'Binance', sub: 'Bientôt', wallet: false }, { label: 'Portefeuille', sub: 'Adresses', wallet: true }],
    linkedService: a => (a && a.sync && LINKED_SERVICES[a.sync.provider]) || null, linkedKeys: id => keyStore[id] || null, linkedMask: k => '••' + k.slice(-2),
    linkedKeysSave: vi.fn((id, k) => { keyStore[id] = k; calls.push(['linkedKeysSave', id, k]); }), linkedKeysDelete: vi.fn(id => { delete keyStore[id]; calls.push(['linkedKeysDelete', id]); }),
    registerModal: rec('registerModal'), HOME_WATCH: {},
  };
  if (withWallet) g.openWalletSheet = rec('openWalletSheet');
  const m = loadClassic('js/screens/linked.js', { globals: g, exports: ['linkedChipHTML', 'bindLinkedAccount', 'openLinkedSheet', 'closeLinkedSheet', 'submitLinkedSheet', 'linkedAccReset', 'linkedAccSync', 'linkedAccCreate',
    'cur: () => _ls', 'accLink: () => _accLink', 'setAccLink: v => { _accLink = v; }'] });
  const t = { S, g, calls, reg, byId, svc, keyStore, timers, ...m, names: () => calls.map(c => c[0]), shown: () => byId('ls-sheet').classList.contains('show') };
  t.hidden = id => byId(id).classList.contains('hidden');
  t.rows = () => byId('ls-list').querySelectorAll('.ls-svc');
  t.rowLabels = () => t.rows().map(r => r.querySelectorAll('span span')[0].textContent);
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
    expect(t.cur()).toEqual({ accId: 'e1', svcId: 'etoro' });
    expect(t.shown()).toBe(true);
  });
});

describe('compte lié : fenêtre, choix du service', () => {
  it('création : titre générique, liste (Aucune cochée, service, « bientôt »), clé masquée, fenêtre visible', () => {
    const t = make(); t.openLinkedSheet();
    expect(t.byId('ls-title').textContent).toBe('Mise à jour automatique');
    expect(t.hidden('ls-list')).toBe(false);
    expect(t.hidden('ls-key')).toBe(true);
    expect(t.rowLabels()).toEqual(['Aucune', 'eToro', 'Binance', 'Portefeuille']);
    const [none, etoro, soon, wallet] = t.rows();
    expect(none.classList.contains('on')).toBe(true);
    expect(etoro.classList.contains('on')).toBe(false);
    expect(etoro.dataset.svc).toBe('etoro');
    expect(none.dataset.svc).toBe('');
    expect(soon.classList.contains('soon')).toBe(true);
    expect(soon.textContent).toContain('BIENTÔT');
    expect('svc' in soon.dataset).toBe(false);
    expect(wallet.classList.contains('soon')).toBe(true);        // pas de suivi d adresses chargé
    expect(t.byId('ls-bg').classList.contains('show')).toBe(true);
    expect(t.byId('ls-sheet').scrollTop).toBe(0);
    expect(t.byId('ls-list').innerHTML).toContain('rien n\'est saisi à la main');
  });
  it('suivi d adresses disponible : la ligne devient une vraie entrée « __wallet »', () => {
    const t = make({ withWallet: true }); t.openLinkedSheet();
    const wallet = t.rows()[3];
    expect(wallet.dataset.svc).toBe('__wallet');
    expect(wallet.classList.contains('soon')).toBe(false);
    expect(wallet.textContent).toContain('Bitcoin, Ethereum');
  });
  it('service déjà choisi : sa ligne est cochée, pas « Aucune »', () => {
    const t = make(); t.setAccLink({ svcId: 'etoro', keys: { userKey: 'abc' } }); t.openLinkedSheet();
    expect(t.rows().map(r => r.classList.contains('on'))).toEqual([false, true, false, false]);
  });
  it('la fiche de création est masquée le temps du choix puis revient au retour', () => {
    const t = make(); t.byId('acc-modal-sheet').classList.add('show');   // acc-modal-bg reste fermé
    t.openLinkedSheet();
    expect(t.byId('acc-modal-sheet').classList.contains('show')).toBe(false);
    t.closeLinkedSheet();
    expect(t.byId('acc-modal-sheet').classList.contains('show')).toBe(true);
    expect(t.byId('acc-modal-bg').classList.contains('show')).toBe(false);   // ce qui n était pas ouvert reste fermé
    expect(t.shown()).toBe(false);
    expect(t.cur()).toEqual({ accId: null, svcId: null });
  });
  it('sur un compte existant, la fiche de création n est pas touchée', () => {
    const t = make(); t.byId('acc-modal-sheet').classList.add('show');
    t.openLinkedSheet({ accId: 'e1' });
    expect(t.byId('acc-modal-sheet').classList.contains('show')).toBe(true);
  });
  it('compte inconnu : on retombe sur le choix du service', () => {
    const t = make(); t.openLinkedSheet({ accId: 'zzz' });
    expect(t.cur()).toEqual({ accId: null, svcId: null });
    expect(t.hidden('ls-key')).toBe(true);
  });
  it('toucher un service passe à la saisie de la clé, avec focus différé', () => {
    const t = make(); t.openLinkedSheet();
    t.byId('ls-key-input').focus = vi.fn();
    t.rows()[1].click();
    expect(t.cur().svcId).toBe('etoro');
    expect(t.hidden('ls-list')).toBe(true); expect(t.hidden('ls-key')).toBe(false);
    expect(t.byId('ls-title').textContent).toBe('eToro');
    expect(t.byId('ls-key-label').textContent).toBe('Clé API');
    expect(t.byId('ls-key-input').placeholder).toBe('Colle ta clé');
    expect(t.byId('ls-ok').textContent).toBe('Valider');
    expect(t.hidden('ls-back')).toBe(false); expect(t.hidden('ls-sync')).toBe(true); expect(t.hidden('ls-del')).toBe(true); expect(t.hidden('ls-status')).toBe(true);
    expect(t.byId('ls-key-input').focus).not.toHaveBeenCalled();
    t.timers.forEach(f => f());
    expect(t.byId('ls-key-input').focus).toHaveBeenCalledTimes(1);
  });
  it('« Retour » revient à la liste ; l aide se déplie et se replie', () => {
    const t = make(); t.openLinkedSheet(); t.rows()[1].click();
    expect(t.hidden('ls-help')).toBe(true);
    expect(t.byId('ls-help').innerHTML).toBe('<b>aide</b>');
    t.byId('ls-help-link').click(); expect(t.hidden('ls-help')).toBe(false);
    t.byId('ls-help-link').click(); expect(t.hidden('ls-help')).toBe(true);
    t.byId('ls-back').click();
    expect(t.cur().svcId).toBeNull(); expect(t.hidden('ls-list')).toBe(false); expect(t.hidden('ls-key')).toBe(true);
  });
  it('un clic hors d une ligne de service ne fait rien', () => {
    const t = make(); t.openLinkedSheet(); t.byId('ls-list').click();
    expect(t.cur().svcId).toBeNull(); expect(t.shown()).toBe(true);
  });
  it('« Aucune » : choix en attente effacé, fenêtre fermée, création remise à zéro', () => {
    const t = make(); t.setAccLink({ svcId: 'etoro', keys: { userKey: 'k' } }); t.openLinkedSheet();
    t.byId('acc-currency').value = 'USD'; t.byId('acc-currency').disabled = true;
    t.rows()[0].click();
    expect(t.accLink()).toBeNull(); expect(t.shown()).toBe(false);
    expect(t.hidden('acc-link-api')).toBe(false); expect(t.hidden('acc-link-recap')).toBe(true);
    expect(t.byId('acc-currency').disabled).toBe(false);
    expect(t.byId('acc-submit').textContent).toBe('Créer le compte');
  });
  it('entrée « __wallet » : la fenêtre se ferme, la fiche de création aussi, l adresse prend le relais avec nom et banque rognés', () => {
    const t = make({ withWallet: true }); t.byId('acc-modal-sheet').classList.add('show');
    t.byId('acc-name').value = '  Mon BTC '; t.byId('acc-bank').value = ' Ledger  ';
    t.setAccLink({ svcId: 'etoro', keys: {} }); t.openLinkedSheet();
    t.rows()[3].click();
    expect(t.accLink()).toBeNull(); expect(t.shown()).toBe(false);
    expect(t.calls.filter(c => c[0] === 'closeAccModal')).toHaveLength(1);
    expect(t.calls.find(c => c[0] === 'openWalletSheet')).toEqual(['openWalletSheet', null, { name: 'Mon BTC', bank: 'Ledger' }]);
    t.closeLinkedSheet();   // fenêtre déjà relâchée : la fiche masquée n est pas rouverte
    expect(t.byId('acc-modal-sheet').classList.contains('show')).toBe(false);
  });
  it('entrée « __wallet » sans champs nom/banque : valeurs vides', () => {
    const t = make({ withWallet: true }); t.openLinkedSheet(); t.rows()[3].click();
    expect(t.calls.find(c => c[0] === 'openWalletSheet')[2]).toEqual({ name: '', bank: '' });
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

describe('compte lié : fenêtre d un compte existant', () => {
  it('statut « Lecture seule · dernière synchro », bouton de test, synchro visible, retour caché', () => {
    const t = make({ keys: { e1: { userKey: 'abcdef' } } }); t.openLinkedSheet({ accId: 'e1' });
    expect(t.byId('ls-title').textContent).toBe('eToro');
    expect(t.hidden('ls-list')).toBe(true); expect(t.hidden('ls-key')).toBe(false);
    expect(t.byId('ls-status').innerHTML).toBe('Lecture seule · dernière synchro : <b>il y a 1000</b>');
    expect(t.hidden('ls-status')).toBe(false);
    expect(t.byId('ls-ok').textContent).toBe('Tester et enregistrer');
    expect(t.hidden('ls-back')).toBe(true); expect(t.hidden('ls-sync')).toBe(false); expect(t.hidden('ls-del')).toBe(false);
    expect(t.byId('ls-key-input').placeholder).toBe('Actuelle : ••ef');
    expect(t.byId('ls-key-input').value).toBe('');
  });
  it('jamais synchronisé : « jamais » ; en erreur : message échappé', () => {
    const t = make({ accounts: [{ id: 'e1', name: 'x', sync: { provider: 'etoro', error: 'Clé <refusée>' } }] });
    t.openLinkedSheet({ accId: 'e1' });
    const st = t.byId('ls-status').innerHTML;
    expect(st).toContain('<b>jamais</b>');
    expect(st).toContain('Clé &lt;refusée>');
    expect(st).toContain('color:var(--loss)');
  });
  it('sans clé enregistrée : texte d exemple et pas de bouton de suppression', () => {
    const t = make(); t.openLinkedSheet({ accId: 'e1' });
    expect(t.byId('ls-key-input').placeholder).toBe('Colle ta clé');
    expect(t.hidden('ls-del')).toBe(true);
  });
  it('Synchroniser : ferme, relance les cours (comptes liés compris) puis redessine le compte', async () => {
    const t = make(); t.openLinkedSheet({ accId: 'e1' });
    t.byId('ls-sync').click(); await new Promise(r => setTimeout(r, 0));
    expect(t.shown()).toBe(false);
    expect(t.names().filter(n => n === 'fetchLivePrices' || n === 'renderScreen')).toEqual(['fetchLivePrices', 'renderScreen']);
    expect(t.calls.find(c => c[0] === 'renderScreen')[1]).toBe('account');
  });
  it('Supprimer la clé : effacée de l appareil, compte signalé en erreur, enregistré, fenêtre fermée, message', () => {
    const t = make({ keys: { e1: { userKey: 'k' } } }); t.openLinkedSheet({ accId: 'e1' });
    t.byId('ls-del').click();
    expect(t.keyStore.e1).toBeUndefined();
    expect(t.S.accounts[0].sync.error).toBe('Clé supprimée de cet appareil : le compte n\'est plus mis à jour');
    expect(t.names()).toEqual(expect.arrayContaining(['linkedKeysDelete', 'saveData', 'renderScreen', 'toast']));
    expect(t.calls.find(c => c[0] === 'toast')[1]).toBe('Clé supprimée de cet appareil');
    expect(t.shown()).toBe(false);
  });
  it('Supprimer sans compte ouvert (création) : rien', () => {
    const t = make(); t.openLinkedSheet(); t.byId('ls-del').click();
    expect(t.names()).not.toContain('linkedKeysDelete'); expect(t.names()).not.toContain('toast');
  });
});

describe('compte lié : valider la clé', () => {
  const typeKey = (t, v) => { t.byId('ls-key-input').value = v; };
  it('sans service choisi : rien', async () => {
    const t = make(); t.openLinkedSheet(); await t.submitLinkedSheet();
    expect(t.names().filter(n => n !== 'registerModal')).toEqual([]);
  });
  it('création, clé vide : message et la fenêtre reste ouverte', async () => {
    const t = make(); t.openLinkedSheet({ svcId: 'etoro' }); typeKey(t, '   ');
    await t.submitLinkedSheet();
    expect(t.calls.find(c => c[0] === 'toast')[1]).toBe('Clé API : colle-la avant de valider');
    expect(t.accLink()).toBeNull(); expect(t.shown()).toBe(true);
  });
  it('création, clé collée : choix gardé en attente (clé rognée), fenêtre fermée, récap + devise du service verrouillée', async () => {
    const t = make(); t.openLinkedSheet({ svcId: 'etoro' }); typeKey(t, '  secret ');
    await t.submitLinkedSheet();
    expect(t.accLink()).toEqual({ svcId: 'etoro', keys: { userKey: 'secret' } });
    expect(t.shown()).toBe(false);
    expect(t.hidden('acc-link-api')).toBe(true); expect(t.hidden('acc-link-recap')).toBe(false);
    expect(t.byId('acc-link-recap').querySelector('[data-name]').textContent).toBe('eToro · clé collée');
    expect(t.byId('acc-currency').value).toBe('USD'); expect(t.byId('acc-currency').disabled).toBe(true);
    expect(t.byId('acc-submit').textContent).toBe('Connecter et créer le compte');
    expect(t.svc.sync).not.toHaveBeenCalled();                 // pas de connexion tant que « Créer le compte » n est pas touché
  });
  it('création, clé déjà en attente : valider sans retaper la reprend', async () => {
    const t = make(); t.setAccLink({ svcId: 'etoro', keys: { userKey: 'gardee' } });
    t.openLinkedSheet({ svcId: 'etoro' });
    expect(t.byId('ls-key-input').placeholder).toBe('Actuelle : ••ee');
    await t.submitLinkedSheet();
    expect(t.accLink().keys).toEqual({ userKey: 'gardee' });
  });
  it('création : une clé en attente d un AUTRE service n est pas reprise', async () => {
    const t = make(); t.setAccLink({ svcId: 'autre', keys: { userKey: 'x' } });
    t.openLinkedSheet({ svcId: 'etoro' });
    await t.submitLinkedSheet();
    expect(t.calls.find(c => c[0] === 'toast')[1]).toContain('colle-la');
  });
  it('compte existant : teste la clé (service.sync), l enregistre, ferme et redessine le compte', async () => {
    const t = make(); t.openLinkedSheet({ accId: 'e1' }); typeKey(t, 'nouvelle');
    const p = t.submitLinkedSheet();
    expect(t.byId('ls-ok').disabled).toBe(true);
    expect(t.byId('ls-ok').textContent).toBe('Connexion à eToro…');
    await p;
    expect(t.calls.find(c => c[0] === 'sync')).toEqual(['sync', t.S.accounts[0], { keys: { userKey: 'nouvelle' } }]);
    expect(t.calls.find(c => c[0] === 'linkedKeysSave')).toEqual(['linkedKeysSave', 'e1', { userKey: 'nouvelle' }]);
    expect(t.shown()).toBe(false);
    expect(t.calls.find(c => c[0] === 'renderScreen')[1]).toBe('account');
    expect(t.byId('ls-ok').disabled).toBe(false);
  });
  it('compte existant, rien tapé : reteste la clé déjà enregistrée', async () => {
    const t = make({ keys: { e1: { userKey: 'ancienne' } } }); t.openLinkedSheet({ accId: 'e1' });
    await t.submitLinkedSheet();
    expect(t.calls.find(c => c[0] === 'sync')[2]).toEqual({ keys: { userKey: 'ancienne' } });
  });
  it('compte existant, rien tapé et aucune clé : message, aucune connexion', async () => {
    const t = make(); t.openLinkedSheet({ accId: 'e1' });
    await t.submitLinkedSheet();
    expect(t.svc.sync).not.toHaveBeenCalled();
    expect(t.calls.find(c => c[0] === 'toast')[1]).toContain('colle-la');
  });
  it('échec du service : clé NON enregistrée, fenêtre toujours ouverte et réaffichée, bouton réactivé', async () => {
    const t = make({ syncResult: false }); t.openLinkedSheet({ accId: 'e1' }); typeKey(t, 'mauvaise');
    t.byId('ls-key-input').value = 'mauvaise';
    await t.submitLinkedSheet();
    expect(t.names()).not.toContain('linkedKeysSave');
    expect(t.shown()).toBe(true);
    expect(t.byId('ls-key-input').value).toBe('');             // _lsRender a réinitialisé la saisie
    expect(t.byId('ls-ok').disabled).toBe(false);
    expect(t.byId('ls-ok').textContent).toBe('Tester et enregistrer');
  });
  it('échec par exception : le bouton est tout de même réactivé', async () => {
    const t = make(); t.svc.sync.mockRejectedValueOnce(new Error('réseau'));
    t.openLinkedSheet({ accId: 'e1' }); typeKey(t, 'k');
    await expect(t.submitLinkedSheet()).rejects.toThrow('réseau');
    expect(t.byId('ls-ok').disabled).toBe(false);
  });
  it('le bouton « Valider » déclenche la validation', async () => {
    const t = make(); t.openLinkedSheet({ svcId: 'etoro' }); typeKey(t, 'k');
    t.byId('ls-ok').click(); await Promise.resolve();
    expect(t.accLink()).toEqual({ svcId: 'etoro', keys: { userKey: 'k' } });
  });
});

describe('compte lié : création de compte', () => {
  const newAcc = () => ({ id: 'n1', name: 'Nouveau', bank: '', rate: 3 });
  const prime = t => { t.setAccLink({ svcId: 'etoro', keys: { userKey: 'K' } }); t.byId('acc-modal-sheet').classList.add('show'); };
  it('sans service choisi : false (création classique), rien touché', async () => {
    const t = make(); const acc = newAcc();
    expect(await t.linkedAccCreate(acc)).toBe(false);
    expect(acc).toEqual(newAcc());
  });
  it('connexion réussie : compte complété (devise, banque, synchro, sans taux), clé gardée, compte ajouté, écran du compte, message', async () => {
    const t = make(); prime(t); const acc = newAcc();
    const p = t.linkedAccCreate(acc);
    expect(t.byId('acc-submit').disabled).toBe(true); expect(t.byId('acc-submit').textContent).toBe('Connexion à eToro…');
    expect(await p).toBe(true);
    expect(acc).toMatchObject({ currency: 'USD', bank: 'eToro', cashflows: [], sync: { provider: 'etoro' } });
    expect('rate' in acc).toBe(false);
    expect(t.calls.find(c => c[0] === 'sync')[2]).toEqual({ keys: { userKey: 'K' }, quiet: true });
    expect(t.keyStore.n1).toEqual({ userKey: 'K' });
    expect(t.S.accounts.at(-1)).toBe(acc);
    expect(t.names()).toEqual(expect.arrayContaining(['saveData', 'closeAccModal', 'refreshMain', 'go']));
    expect(t.calls.find(c => c[0] === 'go')[1]).toBe('account'); expect(t.S.accountId).toBe('n1');
    expect(t.calls.find(c => c[0] === 'toast')[1]).toBe('Compte « Nouveau » lié à eToro ✓');
    expect(t.accLink()).toBeNull();
    expect(t.byId('acc-submit').disabled).toBe(false);
    expect(t.byId('acc-submit').textContent).toBe('Créer le compte');   // linkedAccSync dans finally
  });
  it('la banque saisie est conservée', async () => {
    const t = make(); prime(t); const acc = { ...newAcc(), bank: 'Ma banque' };
    await t.linkedAccCreate(acc);
    expect(acc.bank).toBe('Ma banque');
  });
  it('le service refuse : message d erreur du compte, rien d enregistré, choix conservé, true quand même', async () => {
    const t = make({ syncResult: false }); prime(t);
    const acc = newAcc(); t.svc.sync.mockImplementationOnce(async a => { a.sync.error = 'Clé refusée'; return false; });
    expect(await t.linkedAccCreate(acc)).toBe(true);
    expect(t.calls.find(c => c[0] === 'toast')[1]).toBe('Clé refusée');
    expect(t.S.accounts.find(a => a.id === 'n1')).toBeUndefined();
    expect(t.names()).not.toContain('linkedKeysSave');
    expect(t.accLink()).not.toBeNull();
    expect(t.byId('acc-submit').disabled).toBe(false);
  });
  it('fiche fermée pendant la connexion : création annulée, rien n est enregistré', async () => {
    const t = make(); t.setAccLink({ svcId: 'etoro', keys: { userKey: 'K' } });   // acc-modal-sheet jamais ouverte
    expect(await t.linkedAccCreate(newAcc())).toBe(true);
    expect(t.S.accounts.find(a => a.id === 'n1')).toBeUndefined();
    expect(t.names()).not.toContain('linkedKeysSave'); expect(t.names()).not.toContain('go');
  });
  it('liens de la création : choisir, modifier (service conservé), retirer', () => {
    const t = make();
    t.byId('acc-link-api').click();
    expect(t.cur()).toEqual({ accId: null, svcId: null }); expect(t.shown()).toBe(true);
    t.closeLinkedSheet(); t.setAccLink({ svcId: 'etoro', keys: { userKey: 'K' } });
    t.byId('acc-link-edit').click();
    expect(t.cur().svcId).toBe('etoro'); expect(t.hidden('ls-key')).toBe(false);
    t.byId('acc-link-del').click();
    expect(t.accLink()).toBeNull(); expect(t.hidden('acc-link-recap')).toBe(true);
  });
  it('« modifier » sans choix en attente ouvre la liste', () => {
    const t = make(); t.byId('acc-link-edit').click();
    expect(t.cur().svcId).toBeNull(); expect(t.hidden('ls-list')).toBe(false);
  });
  it('linkedAccReset remet la création à l état de départ', () => {
    const t = make(); t.setAccLink({ svcId: 'etoro', keys: {} }); t.linkedAccSync();
    expect(t.hidden('acc-link-recap')).toBe(false);
    t.linkedAccReset();
    expect(t.accLink()).toBeNull(); expect(t.hidden('acc-link-recap')).toBe(true); expect(t.hidden('acc-link-api')).toBe(false);
  });
});

describe('compte lié : « À surveiller »', () => {
  it('compte jamais synchronisé signalé ; compte récent et compte non lié ignorés', () => {
    const t = make({ accounts: [{ id: 'n', name: 'Neuf', sync: { provider: 'etoro' } }, { id: 'ok', name: 'OK', sync: { provider: 'etoro', lastSync: Date.now() - 1000 } }, { id: 'm', name: 'Manuel' }] });
    const r = t.g.HOME_WATCH.linked();
    expect(r).toEqual([{ level: 'alert', go: 'account', accountId: 'n', text: '« Neuf » non mis à jour par eToro', sub: 'Dernière synchro de plus de 24 h' }]);
  });
  it('exactement 24 h : pas encore signalé', () => {
    const t = make({ accounts: [{ id: 'p', name: 'P', sync: { provider: 'etoro', lastSync: Date.now() - 24 * 3600e3 + 5000 } }] });
    expect(t.g.HOME_WATCH.linked()).toEqual([]);
  });
});
