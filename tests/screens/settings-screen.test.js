import { describe, it, expect, vi } from 'vitest';
import { loadClassic } from '../helpers/load-classic.js';
import { appFmt } from '../helpers/app-fmt.js';
import { parseHTML, El } from '../helpers/mini-dom.js';

// Écran Réglages (js/screens/settings.ts) : le HTML réellement produit est parsé, les clics et saisies sont rejoués.
// Services (verrou, sauvegarde, thèmes, stockage…) = doublons enregistreurs ; seul le câblage et le rendu de l'écran sont éprouvés.

const flush = () => new Promise(r => setTimeout(r, 0));
const STORE = { STORE_ACCOUNTS: 'acc', STORE_ACCOUNTS_DEMO: 'acc-demo', STORE_ACCOUNTS_REAL: 'acc-real', STORE_DCA_DEMO: 'dca-demo', STORE_DCA_REAL: 'dca-real',
  STORE_LEGACY: 'acc-legacy', STORE_ORDERS_LEGACY: 'ord-legacy', STORE_ALERTS_LEGACY: 'alert-legacy', STORE_IMMO_LEGACY: 'immo-legacy', STORE_PRICES: 'prices', STORE_WEALTH: 'wealth' };
const THEMES = [{ key: 'auto', label: 'Auto', swatch: ['#111', '#222'] }, { key: 'sable', label: 'Sable', swatch: ['#333', '#444'] }];

function make({ S: s = {}, bioOk = false, crypto = true, armed = false, due = false, prices = null, fxAt = 0, storage = {}, caches, clipboard, bgLog } = {}) {
  const S = { user: { name: 'Alexandre' }, isDemo: false, currency: 'EUR', theme: 'auto', autoRefresh: false, assistantEnabled: false, bgPrivacy: false, bgIdle: 0, debug: false, _debugLog: [],
    lockEnabled: false, lockBio: false, lockBioId: '', lockDelay: 60, priceApiKey: '', fmpApiKey: '', accounts: [], watchlist: [], targets: {}, lastPriceUpdate: 5, ...s };
  const fm = appFmt(S), calls = [], rec = n => vi.fn((...a) => { calls.push([n, ...a]); });
  const store = new Map(Object.entries(storage));
  const localStorage = { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); calls.push(['ls.set', k]); }, removeItem: k => { store.delete(k); calls.push(['ls.remove', k]); } };
  const reg = {};
  const byId = id => (reg[id] ??= new El('div', { id }));
  Object.assign(byId('csv-file'), { click: () => calls.push(['csv-file.click']) });
  Object.assign(byId('backup-file'), { click: () => calls.push(['backup-file.click']) });
  const badges = [new El('i', { class: 'log-badge' }), new El('i', { class: 'log-badge' })];
  const body = new El('body');
  const document = { getElementById: byId, querySelectorAll: sel => (sel === '.log-badge' ? badges : []), createElement: tag => Object.assign(new El(tag), { select() {} }), body, execCommand: vi.fn(c => { calls.push(['execCommand', c]); }) };
  body.appendChild = c => { calls.push(['body.append', c.tag]); return c; }; body.removeChild = c => { calls.push(['body.remove', c.tag]); };
  const confirms = [];
  const stores = [];
  const mkStore = n => (ls, mode) => { const st = { clear: vi.fn(() => calls.push([n + '.clear', mode])), mode }; stores.push(st); return st; };
  const g = {
    S, ...fm, ...STORE, SCREEN_BIND: {}, navLabel: k => 'Lbl:' + k, THEMES, APP_VERSION: '9.9.9', CACHE_NAME: 'patrimoine-v9', FX_RATES: { EUR: 1, USD: 1.08, GBP: 1.16, CHF: 1.05, JPY: 163 }, _fxUpdatedAt: fxAt, LOCK_LEN: 6, _bioOk: bioOk, loadWealth: () => wealthStore.slice(), saveWealth: a => { wealthStore = a; },
    document, localStorage, window: { __bgLog: bgLog ?? [] }, navigator: { clipboard }, caches, location: { reload: rec('location.reload') },
    toast: rec('toast'), back: rec('back'), renderScreen: rec('renderScreen'), renderNav: rec('renderNav'), refreshMain: rec('refreshMain'), saveData: rec('saveData'), saveSettings: rec('saveSettings'),
    activeAccountsRecord: () => ({ accounts: S.accounts, user: S.user, watchlist: S.watchlist, targets: S.targets, isDemo: S.isDemo, lastDcaBooking: S.lastDcaBooking }),
    saveAccounts: rec('saveAccounts'), openConfirm: (msg, cb) => confirms.push({ msg, cb }),
    backupDue: vi.fn(() => due), backupAgeLabel: () => 'Dernière sauvegarde : hier', loadPrices: () => prices, cryptoOk: () => crypto, lockArmed: () => armed,
    genDemo: vi.fn(() => [{ id: 'demo1', holdings: [] }]), genDemoWatchlist: () => [{ ticker: 'DEMO' }], accTotal: a => 100 + (a.id === 'real1' ? 1 : 0), loadDca: rec('loadDca'),
    createOrderAlertStore: mkStore('orders'), createImmoStore: mkStore('immo'), linkedKeysPrune: rec('linkedKeysPrune'), exportCsvFull: rec('exportCsvFull'), runBackup: rec('runBackup'),
    applyTheme: rec('applyTheme'), _bgPrivacySync: rec('_bgPrivacySync'), _bgShield: rec('_bgShield'), _idleReset: rec('_idleReset'),
    lockEnable: vi.fn(cb => { calls.push(['lockEnable']); cb(); }), lockDisable: vi.fn(cb => { calls.push(['lockDisable']); cb(); }), lockChange: vi.fn(cb => { calls.push(['lockChange']); cb(); }),
    lockResetCode: vi.fn(cb => { calls.push(['lockResetCode']); cb(); }), bioRegister: vi.fn(async () => 'bio-id'),
    versionEggTap: rec('versionEggTap'),
    openFxModal: rec('openFxModal'), openChangelogModal: rec('openChangelogModal'), forceAppUpdate: rec('forceAppUpdate'), _copyText: rec('_copyText'), HOME_WATCH: {},
  };
  const m = loadClassic('js/screens/settings.ts', { globals: g, exports: ['renderSettings', 'renderFxModalRows', 'fxSubText'] });
  const t = { S, g, calls, confirms, stores, store, reg, badges, document, body, ...m, names: () => calls.map(c => c[0]), last: n => calls.filter(c => c[0] === n).at(-1) };
  t.mount = () => { t.el = parseHTML(m.renderSettings()); g.SCREEN_BIND.settings(t.el, 'settings'); return t; };
  t.q = sel => t.el.querySelector(sel);
  t.on = sel => t.q(sel).classList.contains('on');
  t.toasts = () => calls.filter(c => c[0] === 'toast').map(c => c[1]);
  return t;
}
const html = (o) => make(o).renderSettings();
const doc = (o) => parseHTML(html(o));

let wealthStore = [];
describe('écran Réglages : rendu', () => {
  it('profil : nom échappé dans le champ, version affichée, zone d état du cache', () => {
    const el = doc({ S: { user: { name: 'A"<b>' } } });
    expect(el.querySelector('#js-name').attrs.value).toBe('A"<b>');
    expect(html({ S: { user: { name: 'A"<b>' } } })).toContain('value="A&quot;&lt;b&gt;"');
    expect(el.textContent).toContain('Version 9.9.9');
    expect(el.querySelector('#js-cache-state')).not.toBeNull();
  });
  it('mode démo : interrupteur et ligne « Réinitialiser » seulement en démo', () => {
    const on = doc({ S: { isDemo: true } }), off = doc();
    expect(on.querySelector('#js-demo-tog').classList.contains('on')).toBe(true);
    expect(on.querySelector('#js-demo-reset')).not.toBeNull();
    expect(off.querySelector('#js-demo-tog').classList.contains('on')).toBe(false);
    expect(off.querySelector('#js-demo-reset')).toBeNull();
  });
  it('sauvegarde : libellé d ancienneté ; rouge seulement si due ET hors démo', () => {
    const style = o => doc(o).querySelector('#js-backup-age').attrs.style;
    expect(doc().querySelector('#js-backup-age').textContent).toContain('Dernière sauvegarde : hier');
    expect(style({ due: true })).toContain('var(--loss)');
    expect(style({ due: false })).not.toContain('var(--loss)');
    expect(style({ due: true, S: { isDemo: true } })).not.toContain('var(--loss)');
  });
  it('cache des prix : « Aucun cache enregistré » ou ancienneté', () => {
    expect(doc().querySelector('#js-price-cache-age').textContent).toBe('Aucun cache enregistré');
    const now = Date.now();
    expect(doc({ prices: { updatedAt: now - 5 * 60e3 } }).querySelector('#js-price-cache-age').textContent).toBe('Mis à jour ' + globalThis.PU.timeSince(now - 5 * 60e3));
  });
  it('actualisation auto, assistant, masquage en arrière-plan : état des interrupteurs', () => {
    const el = doc({ S: { autoRefresh: true, assistantEnabled: true, bgPrivacy: true } });
    for (const id of ['#js-autorefresh-inner', '#js-assistant-inner', '#js-bgpriv-inner']) expect(el.querySelector(id).classList.contains('on'), id).toBe(true);
    const off = doc();
    for (const id of ['#js-autorefresh-inner', '#js-assistant-inner', '#js-bgpriv-inner']) expect(off.querySelector(id).classList.contains('on'), id).toBe(false);
  });
  it('titre de la section assistant = libellé du module', () => {
    expect(html()).toContain('<div class="s-section">' + make().g.navLabel('assistant') + '</div>');
  });
  it('cours de change : sous-titre issu de PU.fxSubText', () => {
    const t = make({ fxAt: 0 });
    expect(parseHTML(t.renderSettings()).querySelector('#js-fx-sub').textContent).toBe(t.fxSubText());
    expect(t.fxSubText()).toBe(globalThis.PU.fxSubText(t.g.FX_RATES, 'EUR', 0));
  });
  it('clés API : valeurs échappées', () => {
    const el = doc({ S: { priceApiKey: 'k"1', fmpApiKey: '<f>' } });
    expect(el.querySelector('#js-price-key').attrs.value).toBe('k"1');
    expect(el.querySelector('#js-fmp-key').attrs.value).toBe('<f>');
  });
  it('débogage éteint : aucun journal', () => {
    const el = doc({ S: { debug: false, _debugLog: ['[OK] x'] } });
    expect(el.querySelector('#js-debug-log')).toBeNull(); expect(el.querySelector('#js-bg-log')).toBeNull();
    expect(el.querySelector('#js-debug-tog-inner').classList.contains('on')).toBe(false);
  });
  it('débogage allumé sans log réseau : seul le journal d arrière-plan, avec message vide', () => {
    const el = doc({ S: { debug: true, _debugLog: [] } });
    expect(el.querySelector('#js-debug-tog-inner').classList.contains('on')).toBe(true);
    expect(el.querySelector('#js-debug-log')).toBeNull();
    expect(el.querySelector('#js-bg-log').textContent).toContain('Aucun événement');
  });
  it('journal réseau : couleur par préfixe, « < » échappé, boutons copier / effacer', () => {
    const html1 = html({ S: { debug: true, _debugLog: ['[OK] bon', '[ERR] mauvais <b>', '[WRN] attention', 'autre'] } });
    const el = parseHTML(html1);
    const spans = el.querySelector('#js-debug-log').querySelectorAll('span');
    expect(spans.map(s => s.attrs.style)).toEqual(['color:var(--gain)', 'color:var(--loss)', 'color:#F59E0B', 'color:var(--text2)']);
    expect(html1).toContain('mauvais &lt;b>');
    expect(el.querySelector('#js-debug-copy')).not.toBeNull(); expect(el.querySelector('#js-debug-clear')).not.toBeNull();
  });
  it('journal d arrière-plan : lignes échappées', () => {
    const el = doc({ S: { debug: true }, bgLog: ['a <b>', 'c'] });
    expect(el.querySelector('#js-bg-log').textContent).toBe('a <b>\nc');
    expect(html({ S: { debug: true }, bgLog: ['a <b>'] })).toContain('a &lt;b&gt;');
  });
  it('verrouillage : HTTPS indisponible / code à N chiffres', () => {
    expect(doc({ crypto: false }).querySelector('#js-lock-tog').textContent).toContain('Indisponible : nécessite une connexion HTTPS');
    expect(doc().querySelector('#js-lock-tog').textContent).toContain('Code à 6 chiffres');
  });
  it('verrou non armé : pas de changement de code, ni biométrie, ni délai', () => {
    const el = doc({ armed: false, bioOk: true });
    for (const id of ['#js-lock-change', '#js-lock-bio', '#js-lock-reset', '[data-lockdelay]']) expect(el.querySelector(id), id).toBeNull();
    expect(el.querySelector('#js-lock-inner').classList.contains('on')).toBe(false);
  });
  it('verrou armé : changer le code, délais (celui du réglage coché), pas de biométrie sans capteur', () => {
    const el = doc({ armed: true, S: { lockEnabled: true, lockDelay: 300 } });
    expect(el.querySelector('#js-lock-inner').classList.contains('on')).toBe(true);
    expect(el.querySelector('#js-lock-change')).not.toBeNull();
    expect(el.querySelectorAll('[data-lockdelay]').map(o => [o.dataset.lockdelay, o.classList.contains('on')])).toEqual([['0', false], ['60', false], ['300', true]]);
    expect(el.querySelector('#js-lock-bio')).toBeNull();
  });
  it('délai immédiat (0) coché quand lockDelay vaut 0', () => {
    const el = doc({ armed: true, S: { lockDelay: 0 } });
    expect(el.querySelectorAll('[data-lockdelay]').map(o => o.classList.contains('on'))).toEqual([true, false, false]);
  });
  it('biométrie : ligne avec capteur ; « Réinitialiser le code » seulement si biométrie activée ET enregistrée', () => {
    expect(doc({ armed: true, bioOk: true }).querySelector('#js-lock-bio')).not.toBeNull();
    expect(doc({ armed: true, bioOk: true }).querySelector('#js-lock-bio-inner').classList.contains('on')).toBe(false);
    expect(doc({ armed: true, bioOk: true, S: { lockBio: true, lockBioId: 'x' } }).querySelector('#js-lock-bio-inner').classList.contains('on')).toBe(true);
    expect(doc({ armed: true, bioOk: true }).querySelector('#js-lock-reset')).toBeNull();
    expect(doc({ armed: true, bioOk: true, S: { lockBio: true, lockBioId: '' } }).querySelector('#js-lock-reset')).toBeNull();
    expect(doc({ armed: true, bioOk: false, S: { lockBio: true, lockBioId: 'x' } }).querySelector('#js-lock-reset')).toBeNull();
    expect(doc({ armed: true, bioOk: true, S: { lockBio: true, lockBioId: 'x' } }).querySelector('#js-lock-reset')).not.toBeNull();
  });
  it('masquage après inactivité : texte et pastille cochée selon le délai', () => {
    const sub = o => doc(o).querySelector('#js-bgidle-sub').textContent;
    const on = o => doc(o).querySelectorAll('[data-bgidle]').map(x => x.classList.contains('on'));
    expect(sub({ S: { bgIdle: 0 } })).toContain('Désactivé');
    expect(sub({ S: { bgIdle: 15 } })).toBe('Voile automatique après 15 s sans toucher l\'écran');
    expect(sub({ S: { bgIdle: 60 } })).toBe('Voile automatique après 1 min sans toucher l\'écran');
    expect(on({ S: { bgIdle: 0 } })).toEqual([true, false, false, false]);
    expect(on({ S: { bgIdle: 30 } })).toEqual([false, false, true, false]);
    expect(on({ S: { bgIdle: undefined } })).toEqual([true, false, false, false]);
  });
  it('devise et thème : option courante cochée ; tous les thèmes proposés', () => {
    const el = doc({ S: { currency: 'USD', theme: 'sable' } });
    expect(el.querySelectorAll('[data-cur]').map(o => [o.dataset.cur, o.classList.contains('on')])).toEqual([['EUR', false], ['USD', true], ['CHF', false]]);
    expect(el.querySelectorAll('[data-theme-opt]').map(o => [o.dataset.themeOpt, o.classList.contains('on'), o.textContent])).toEqual([['auto', false, 'Auto'], ['sable', true, 'Sable']]);
    expect(html({})).toContain('linear-gradient(135deg,#111 50%,#222 50%)');
  });
  it('lignes d action présentes : import / export CSV, sauvegarde, restauration, mise à jour, nouveautés', () => {
    const el = doc();
    for (const id of ['#js-csv-btn', '#js-csv-export-btn', '#js-export-btn', '#js-restore-btn', '#js-clear-prices', '#js-reset-all', '#js-force-update', '#js-open-changelog', '#js-fx-row']) expect(el.querySelector(id), id).not.toBeNull();
  });
});

describe('fenêtre des cours de change', () => {
  it('EUR : une ligne par autre devise, taux à 4 décimales (2 si ≥ 10), pas de ligne EUR', () => {
    const el = parseHTML(make({ fxAt: 0 }).renderFxModalRows());
    const t = el.textContent;
    expect(t).toContain('EUR / USD'); expect(t).toContain('EUR / GBP'); expect(t).toContain('EUR / CHF'); expect(t).toContain('EUR / JPY');
    expect(t).not.toContain('EUR / EUR');
    expect(t).toContain('1.0800'); expect(t).toContain('163.00'); expect(t).toContain('1.1600'); expect(t).toContain('1.0500');
    expect(t).toContain('Valeurs approximatives (non actualisées)');
  });
  it('devise d application USD : taux croisés rapportés à l USD, ligne EUR présente', () => {
    const t = parseHTML(make({ S: { currency: 'USD' } }).renderFxModalRows()).textContent;
    expect(t).toContain('USD / EUR'); expect(t).not.toContain('USD / USD');
    expect(t).toContain((1 / 1.08).toFixed(4));
    expect(t).toContain((163 / 1.08).toFixed(2));
  });
  it('date de mise à jour connue : « Mis à jour … »', () => {
    const at = Date.now() - 3 * 3600e3;
    expect(parseHTML(make({ fxAt: at }).renderFxModalRows()).textContent).toContain('Mis à jour ' + globalThis.PU.timeSince(at));
  });
  it('devise absente de la table : taux 1 par défaut, sans planter', () => {
    expect(() => make({ S: { currency: 'XXX' } }).renderFxModalRows()).not.toThrow();
  });
});

describe('écran Réglages : binding général', () => {
  it('retirez les pastilles de logs des boutons ⚙ et gère le retour', () => {
    const t = make().mount();
    expect(t.badges.every(b => b.parent === null)).toBe(true);   // remove() appelé
    t.el.querySelector('#js-back')?.click();
  });
  it('nom : enregistré puis l accueil est redessiné ; un champ vidé garde l ancien nom', () => {
    const t = make().mount(), inp = t.q('#js-name');
    inp.value = 'Zoé'; inp.fire('change', { target: inp });
    expect(t.S.user.name).toBe('Zoé');
    expect(t.names().filter(n => ['renderScreen', 'saveData', 'toast'].includes(n))).toEqual(['renderScreen', 'saveData', 'toast']);
    expect(t.last('renderScreen')[1]).toBe('dashboard');
    expect(t.toasts()).toEqual(['Nom mis à jour']);
    inp.value = ''; inp.fire('change', { target: inp });
    expect(t.S.user.name).toBe('Zoé');
  });
  it('CSV et sauvegarde : ouverture des sélecteurs de fichiers, export, sauvegarde', () => {
    const t = make().mount();
    t.q('#js-csv-btn').click(); t.q('#js-restore-btn').click(); t.q('#js-csv-export-btn').click(); t.q('#js-export-btn').click();
    expect(t.names()).toEqual(expect.arrayContaining(['csv-file.click', 'backup-file.click', 'exportCsvFull', 'runBackup']));
  });
  it('devise : mémorisée, pastilles mises à jour, écrans redessinés, message', () => {
    const t = make().mount();
    t.el.querySelectorAll('[data-cur]')[1].click();
    expect(t.S.currency).toBe('USD');
    expect(t.el.querySelectorAll('[data-cur]').map(o => o.classList.contains('on'))).toEqual([false, true, false]);
    expect(t.names()).toContain('refreshMain'); expect(t.toasts()).toEqual(['Devise : USD']);
    wealthStore = [{ d: '2026-01-01', v: 1080 }];
    t.el.querySelectorAll('[data-cur]')[2].click();   // franc suisse (12/12, frontaliers)
    expect(t.S.currency).toBe('CHF');
    // historique du patrimoine net converti au taux du jour (USD → CHF : × 1,05 / 1,08)
    expect(wealthStore).toEqual([{ d: '2026-01-01', v: 1050 }]);
  });
  it('thème : appliqué, graphiques redessinés, pastille cochée, enregistré, message avec le libellé', () => {
    const t = make().mount();
    t.el.querySelectorAll('[data-theme-opt]')[1].click();
    expect(t.S.theme).toBe('sable');
    expect(t.last('applyTheme')[1]).toBe('sable');
    expect(t.el.querySelectorAll('[data-theme-opt]').map(o => o.classList.contains('on'))).toEqual([false, true]);
    expect(t.names()).toEqual(expect.arrayContaining(['refreshMain', 'saveData']));
    expect(t.toasts()).toEqual(['Thème : Sable']);
  });
  it('effacer le cache des prix : clé supprimée, date oubliée, sous-titre remis, message', () => {
    const t = make({ storage: { prices: '{}' }, prices: { updatedAt: 1 } }).mount();
    t.q('#js-clear-prices').click();
    expect(t.store.has('prices')).toBe(false);
    expect(t.S.lastPriceUpdate).toBeNull();
    expect(t.q('#js-price-cache-age').textContent).toBe('Aucun cache enregistré');
    expect(t.toasts()).toEqual(['Cache des prix effacé']);
  });
  it('actualisation auto : bascule, enregistrez, message dans les deux sens', () => {
    const t = make().mount();
    t.q('#js-autorefresh-tog').click();
    expect(t.S.autoRefresh).toBe(true); expect(t.on('#js-autorefresh-inner')).toBe(true);
    t.q('#js-autorefresh-tog').click();
    expect(t.S.autoRefresh).toBe(false); expect(t.on('#js-autorefresh-inner')).toBe(false);
    expect(t.toasts()).toEqual(['Actualisation auto activée', 'Actualisation auto désactivée']);
    expect(t.calls.filter(c => c[0] === 'saveData')).toHaveLength(2);
  });
  it('assistant : bascule, enregistrez, redessine les écrans à barre du haut, message avec libellé', () => {
    const t = make().mount();
    t.q('#js-assistant-tog').click();
    expect(t.S.assistantEnabled).toBe(true); expect(t.on('#js-assistant-inner')).toBe(true);
    expect(t.names()).toContain('saveSettings'); expect(t.names()).toContain('renderNav');
    expect(t.calls.filter(c => c[0] === 'renderScreen').map(c => c[1])).toEqual(['dashboard', 'comptes', 'recherche', 'analysis']);
    t.q('#js-assistant-tog').click();
    expect(t.toasts()).toEqual([t.g.navLabel('assistant') + ' activé', t.g.navLabel('assistant') + ' masqué']);
  });
  it('masquage en arrière-plan : synchro ; le voile posé n est retiré qu à la désactivation', () => {
    const t = make().mount();
    t.q('#js-bgpriv-tog').click();
    expect(t.S.bgPrivacy).toBe(true);
    expect(t.names()).toContain('_bgPrivacySync'); expect(t.names()).not.toContain('_bgShield');
    t.q('#js-bgpriv-tog').click();
    expect(t.S.bgPrivacy).toBe(false);
    expect(t.last('_bgShield')).toEqual(['_bgShield', false]);
    expect(t.toasts()).toEqual(['Masquage en arrière-plan activé', 'Masquage en arrière-plan désactivé']);
    expect(t.calls.filter(c => c[0] === 'saveSettings')).toHaveLength(2);
  });
  it('masquage par inactivité : valeur numérique, pastilles, sous-titre, minuteur relancé, messages', () => {
    const t = make().mount();
    const opts = t.el.querySelectorAll('[data-bgidle]');
    opts[2].click();   // 30 s
    expect(t.S.bgIdle).toBe(30);
    expect(opts.map(o => o.classList.contains('on'))).toEqual([false, false, true, false]);
    expect(t.q('#js-bgidle-sub').textContent).toBe('Voile automatique après 30 s sans toucher l\'écran');
    opts[3].click();   // 1 min
    expect(t.S.bgIdle).toBe(60);
    expect(t.q('#js-bgidle-sub').textContent).toContain('après 1 min');
    opts[0].click();   // jamais
    expect(t.S.bgIdle).toBe(0);
    expect(t.q('#js-bgidle-sub').textContent).toContain('Désactivé');
    expect(t.calls.filter(c => c[0] === '_idleReset')).toHaveLength(3);
    expect(t.calls.filter(c => c[0] === 'saveSettings')).toHaveLength(3);
    expect(t.toasts()).toEqual(['Masquage après 30 s sans activité', 'Masquage après 1 min sans activité', 'Masquage par inactivité désactivé']);
  });
  it('liens : cours de change, nouveautés, mise à jour de l application', () => {
    const t = make().mount();
    t.q('#js-fx-row').click(); t.q('#js-open-changelog').click(); t.q('#js-force-update').click();
    expect(t.names()).toEqual(['openFxModal', 'openChangelogModal', 'forceAppUpdate']);
  });
  it('ligne « Version » : chaque appui est transmis au clin d\'œil caché, sans autre effet', () => {
    const t = make().mount();
    expect(t.q('#js-about').textContent).toContain('Version 9.9.9');
    t.q('#js-about').click(); t.q('#js-about').click();
    expect(t.names()).toEqual(['versionEggTap', 'versionEggTap']);
  });
  it('clés API : rognées, enregistrées, message selon présence ou suppression', () => {
    const t = make().mount();
    const p = t.q('#js-price-key'), f = t.q('#js-fmp-key');
    p.value = '  abc  '; p.fire('change', { target: p });
    expect(t.S.priceApiKey).toBe('abc');
    p.value = '  '; p.fire('change', { target: p });
    expect(t.S.priceApiKey).toBe('');
    f.value = ' xyz '; f.fire('change', { target: f });
    expect(t.S.fmpApiKey).toBe('xyz');
    f.value = ''; f.fire('change', { target: f });
    expect(t.toasts()).toEqual(['Clé Twelve Data enregistrée ✓', 'Clé Twelve Data supprimée', 'Clé FMP enregistrée ✓', 'Clé FMP supprimée']);
    expect(t.calls.filter(c => c[0] === 'saveSettings')).toHaveLength(4);
  });
  it('débogage : bascule ; l écran n est redessiné qu à l activation (pour afficher le journal)', () => {
    const t = make().mount();
    t.q('#js-debug-tog').click();
    expect(t.S.debug).toBe(true); expect(t.last('renderScreen')[1]).toBe('settings');
    const n = t.calls.filter(c => c[0] === 'renderScreen').length;
    t.q('#js-debug-tog').click();
    expect(t.S.debug).toBe(false);
    expect(t.calls.filter(c => c[0] === 'renderScreen')).toHaveLength(n);
    expect(t.toasts()).toEqual(['Mode débogage activé', 'Mode débogage désactivé']);
    expect(t.calls.filter(c => c[0] === 'saveData')).toHaveLength(2);
  });
});

describe('écran Réglages : démo / réel', () => {
  it('propose le secours si le portefeuille actif reste en attente', () => {
    const t = make({ S: { accountsSavePending: true } }).mount();
    t.g.saveAccounts.mockReturnValue(false);
    t.q('#js-demo-tog').click();
    expect(t.names()).toContain('runBackup');
    expect(t.names()).not.toContain('ls.set');
    expect(t.S.isDemo).toBe(false);
  });
  it('gardez le mode et les comptes si le nouveau portefeuille ne peut être écrit', () => {
    const t = make({ S: { lastDcaBooking: 'achat-réel' } }).mount(), before = t.S.accounts;
    t.g.saveAccounts.mockReturnValue(false);
    t.q('#js-demo-tog').click();
    expect(t.S.accounts).toBe(before);
    expect(t.S.lastDcaBooking).toBe('achat-réel');
    expect(t.S.isDemo).toBe(false);
    expect(t.names()).not.toContain('loadDca');
  });
  const realData = { accounts: [{ id: 'real1', holdings: [] }], watchlist: [{ ticker: 'R' }], targets: { Action: 1 }, user: { name: 'Réel' }, lastDcaBooking: 'achat-réel' };
  it('démo → réel : slot démo sauvegardé, slot réel chargé (comptes, suivi, objectifs, profil), soldes recalculés', () => {
    const t = make({ S: { isDemo: true, accounts: [{ id: 'd' }] }, storage: { acc: '{"demo":1}', 'acc-real': JSON.stringify(realData) } }).mount();
    t.q('#js-demo-tog').click();
    expect(t.store.get('acc-demo')).toBe('{"demo":1}');
    expect(t.S.lastDcaBooking).toBe('achat-réel');
    expect(t.S).toMatchObject({ isDemo: false, user: { name: 'Réel' }, targets: { Action: 1 } });
    expect(t.S.accounts.map(a => [a.id, a.value])).toEqual([['real1', 101]]);
    expect(t.S.watchlist).toEqual([{ ticker: 'R' }]);
    expect(t.toasts()).toEqual(['Mode réel chargé']);
    expect(t.names()).toEqual(expect.arrayContaining(['saveAccounts', 'loadDca', 'refreshMain']));
    expect(t.last('renderScreen')[1]).toBe('settings');
  });
  it('démo → réel sans slot réel (ou illisible) : comptes vides et objectifs par défaut, rien d hérité de la démo', () => {
    for (const storage of [{}, { 'acc-real': '{pas du json' }]) {
      const t = make({ S: { isDemo: true, accounts: [{ id: 'd' }], watchlist: [{ ticker: 'DEMO' }], targets: { x: 1 } }, storage }).mount();
      t.q('#js-demo-tog').click();
      expect(t.S).toMatchObject({ isDemo: false, accounts: [], watchlist: [], targets: { Action: 60, ETF: 25, Obligation: 10, Cash: 5 } });
    }
  });
  it('slot démo sauvegardé même sans comptes enregistrés : « {} »', () => {
    const t = make({ S: { isDemo: true } }).mount();
    t.q('#js-demo-tog').click();
    expect(t.store.get('acc-demo')).toBe('{}');
  });
  it('réel → démo : slot réel sauvegardé, slot démo rechargé', () => {
    const demoData = { accounts: [{ id: 'dd' }], watchlist: [{ ticker: 'W' }], targets: { ETF: 2 }, user: { name: 'Démo' } };
    const t = make({ storage: { acc: '{"real":1}', 'acc-demo': JSON.stringify(demoData) } }).mount();
    t.q('#js-demo-tog').click();
    expect(t.store.get('acc-real')).toBe('{"real":1}');
    expect(t.S).toMatchObject({ isDemo: true, user: { name: 'Démo' }, targets: { ETF: 2 } });
    expect(t.S.accounts.map(a => a.id)).toEqual(['dd']);
    expect(t.toasts()).toEqual(['Mode démo chargé ✓']);
    expect(t.g.genDemo).not.toHaveBeenCalled();
  });
  it('réel → démo sans slot démo : données d exemple générées, objectifs par défaut', () => {
    const t = make().mount();
    t.q('#js-demo-tog').click();
    expect(t.g.genDemo).toHaveBeenCalledTimes(1);
    expect(t.S).toMatchObject({ isDemo: true, accounts: [{ id: 'demo1', value: 100 }], watchlist: [{ ticker: 'DEMO' }], targets: { Action: 60, ETF: 25, Obligation: 10, Cash: 5 } });
    expect(t.store.get('acc-real')).toBe('{}');
  });
  it('slot réel sauvegardé AVANT que les données démo ne remplacent S', () => {
    const t = make({ S: { accounts: [{ id: 'garde' }] }, storage: { acc: '{"x":1}' } }).mount();
    t.q('#js-demo-tog').click();
    const order = t.calls.map(c => c[0] === 'ls.set' ? c[1] : c[0]);
    expect(order.indexOf('acc-real')).toBeLessThan(order.indexOf('saveAccounts'));
  });
  it('réinitialiser les données démo : confirmation d abord ; puis démo régénérée, DCA, ordres et immo démo vidés, écran redessiné', () => {
    const t = make({ S: { isDemo: true }, storage: { 'dca-demo': 'x' } }).mount();
    t.q('#js-demo-reset').click();
    expect(t.confirms).toHaveLength(1); expect(t.confirms[0].msg).toBe('Réinitialiser les données démo ?');
    expect(t.g.genDemo).not.toHaveBeenCalled(); expect(t.store.has('dca-demo')).toBe(true);
    t.confirms[0].cb();
    expect(t.S.accounts.map(a => a.id)).toEqual(['demo1']);
    expect(t.store.has('dca-demo')).toBe(false);
    expect(t.calls.filter(c => c[0] === 'orders.clear').map(c => c[1])).toEqual(['demo']);
    expect(t.calls.filter(c => c[0] === 'immo.clear').map(c => c[1])).toEqual(['demo']);
    expect(t.names()).toEqual(expect.arrayContaining(['loadDca', 'saveAccounts', 'refreshMain']));
    expect(t.toasts()).toEqual(['Données démo réinitialisées ✓']);
  });
});

describe('écran Réglages : réinitialiser toutes les données', () => {
  const KEYS = ['acc', 'acc-demo', 'acc-real', 'acc-legacy', 'dca-demo', 'dca-real', 'ord-legacy', 'alert-legacy', 'immo-legacy', 'prices', 'wealth'];
  it('rien n est supprimé avant la confirmation ; message qui précise que les réglages sont conservés', () => {
    const t = make({ storage: Object.fromEntries([...KEYS, 'reglage'].map(k => [k, '1'])) }).mount();
    t.q('#js-reset-all').click();
    expect(t.confirms[0].msg).toBe('Supprimer tous les comptes et transactions ? Les réglages sont conservés.');
    expect(t.names()).toEqual([]);
    expect(t.store.size).toBe(KEYS.length + 1);
  });
  it('confirmé : toutes les clés de données, ordres, immo (démo ET réel), clés des comptes liés, puis rechargement ; les réglages restent', () => {
    const t = make({ storage: Object.fromEntries([...KEYS, 'reglage'].map(k => [k, '1'])) }).mount();
    t.q('#js-reset-all').click(); t.confirms[0].cb();
    expect([...t.store.keys()]).toEqual(['reglage']);
    expect(t.calls.filter(c => c[0] === 'orders.clear').map(c => c[1])).toEqual(['demo', 'real']);
    expect(t.calls.filter(c => c[0] === 'immo.clear').map(c => c[1])).toEqual(['demo', 'real']);
    expect(t.last('linkedKeysPrune')).toEqual(['linkedKeysPrune', []]);
    expect(t.names().at(-1)).toBe('location.reload');
  });
});

describe('écran Réglages : verrouillage', () => {
  it('sans HTTPS : message, aucun appel au verrou', () => {
    const t = make({ crypto: false }).mount();
    t.q('#js-lock-tog').click();
    expect(t.toasts()).toEqual(['Le verrouillage nécessite une connexion HTTPS']);
    expect(t.names()).not.toContain('lockEnable'); expect(t.names()).not.toContain('lockDisable');
  });
  it('verrou éteint → activation ; allumé → désactivation ; l écran se redessine ensuite', () => {
    const off = make().mount(); off.q('#js-lock-tog').click();
    expect(off.names()).toEqual(['lockEnable', 'renderScreen']); expect(off.last('renderScreen')[1]).toBe('settings');
    const on = make({ S: { lockEnabled: true } }).mount(); on.q('#js-lock-tog').click();
    expect(on.names()).toEqual(['lockDisable', 'renderScreen']);
  });
  it('changer le code et réinitialiser le code (biométrie) redessinent l écran', () => {
    const t = make({ armed: true, bioOk: true, S: { lockBio: true, lockBioId: 'x' } }).mount();
    t.q('#js-lock-change').click(); t.q('#js-lock-reset').click();
    expect(t.names()).toEqual(['lockChange', 'renderScreen', 'lockResetCode', 'renderScreen']);
  });
  it('biométrie active : touchée, elle est désactivée (identifiant effacé)', () => {
    const t = make({ armed: true, bioOk: true, S: { lockBio: true, lockBioId: 'x' } }).mount();
    t.q('#js-lock-bio').click();
    expect(t.S).toMatchObject({ lockBio: false, lockBioId: '' });
    expect(t.names()).toEqual(expect.arrayContaining(['saveSettings', 'renderScreen']));
    expect(t.toasts()).toEqual(['Déverrouillage biométrique désactivé']);
    expect(t.g.bioRegister).not.toHaveBeenCalled();
  });
  it('biométrie inactive : enregistrement puis activation', async () => {
    const t = make({ armed: true, bioOk: true }).mount();
    t.q('#js-lock-bio').click(); await flush();
    expect(t.S).toMatchObject({ lockBio: true, lockBioId: 'bio-id' });
    expect(t.toasts()).toEqual(['Biométrie activée ✓']);
    expect(t.names()).toEqual(expect.arrayContaining(['saveSettings', 'renderScreen']));
  });
  it('enregistrement refusé ou interrompu : « annulé » ; autre erreur : « indisponible » ; rien n est activé', async () => {
    for (const [name, msg] of [['NotAllowedError', 'Enregistrement annulé'], ['AbortError', 'Enregistrement annulé'], ['Autre', 'Biométrie indisponible sur cet appareil']]) {
      const t = make({ armed: true, bioOk: true }).mount();
      t.g.bioRegister.mockRejectedValueOnce(Object.assign(new Error('x'), { name }));
      t.q('#js-lock-bio').click(); await flush();
      expect(t.toasts()).toEqual([msg]);
      expect(t.S.lockBio).toBe(false);
    }
    const t = make({ armed: true, bioOk: true }).mount();
    t.g.bioRegister.mockRejectedValueOnce(undefined);
    t.q('#js-lock-bio').click(); await flush();
    expect(t.toasts()).toEqual(['Biométrie indisponible sur cet appareil']);
  });
  it('délai de verrouillage : valeur enregistrée, écran redessiné, message en minutes ou « immédiat »', () => {
    const t = make({ armed: true }).mount();
    const opts = t.el.querySelectorAll('[data-lockdelay]');
    opts[0].click(); opts[1].click(); opts[2].click();
    expect(t.toasts()).toEqual(['Verrouillage immédiat', 'Verrouillage après 1 min', 'Verrouillage après 5 min']);
    expect(t.S.lockDelay).toBe(300);
    expect(t.calls.filter(c => c[0] === 'saveSettings')).toHaveLength(3);
    expect(t.calls.filter(c => c[0] === 'renderScreen')).toHaveLength(3);
  });
});

describe('écran Réglages : état du cache et journaux', () => {
  it('cache hors ligne : aucun cache / cache attendu / caches multiples ou inattendus (en rouge)', async () => {
    const state = async ks => { const t = make({ caches: { keys: async () => ks } }).mount(); await flush(); return [t.q('#js-cache-state').textContent, t.q('#js-cache-state').style.color]; };
    expect(await state(['autre-cache'])).toEqual([' · sans cache hors ligne', undefined]);
    expect(await state([])).toEqual([' · sans cache hors ligne', undefined]);
    expect(await state(['patrimoine-v9'])).toEqual([' · cache patrimoine-v9 ✓', undefined]);
    expect(await state(['patrimoine-v8'])).toEqual([' · ⚠ cache patrimoine-v8', 'var(--loss)']);
    expect(await state(['patrimoine-v8', 'patrimoine-v9'])).toEqual([' · ⚠ cache patrimoine-v8 + patrimoine-v9', 'var(--loss)']);
  });
  it('API des caches absente ou en échec : l écran se monte quand même', async () => {
    expect(() => make({ caches: undefined }).mount()).not.toThrow();
    const t = make({ caches: { keys: async () => { throw new Error('x'); } } }).mount(); await flush();
    expect(t.q('#js-cache-state').textContent).toBe('');
  });
  it('journal d arrière-plan : copier tel quel ; effacer vide la mémoire et le stockage puis redessine', () => {
    const t = make({ S: { debug: true }, bgLog: ['un', 'deux'], storage: { 'patrimoine-bglog': 'x' } }).mount();
    t.q('#js-bg-copy').click();
    expect(t.last('_copyText')).toEqual(['_copyText', 'un\ndeux']);
    t.q('#js-bg-clear').click();
    expect(t.g.window.__bgLog).toEqual([]);
    expect(t.store.has('patrimoine-bglog')).toBe(false);
    expect(t.last('renderScreen')[1]).toBe('settings');
  });
  it('journal réseau : copié du plus ancien au plus récent (ordre inversé), message de confirmation', async () => {
    const written = [];
    const t = make({ S: { debug: true, _debugLog: ['récent', 'ancien'] }, clipboard: { writeText: async s => { written.push(s); } } }).mount();
    t.q('#js-debug-copy').click(); await flush();
    expect(written).toEqual(['ancien\nrécent']);
    expect(t.S._debugLog).toEqual(['récent', 'ancien']);   // l original n est pas inversé
    expect(t.toasts()).toEqual(['Log copié ✓']);
  });
  it('presse-papiers refusé : repli par zone de texte cachée, puis message', async () => {
    const t = make({ S: { debug: true, _debugLog: ['b', 'a'] }, clipboard: { writeText: async () => { throw new Error('refus'); } } }).mount();
    t.q('#js-debug-copy').click(); await flush();
    expect(t.calls.filter(c => ['body.append', 'execCommand', 'body.remove'].includes(c[0]))).toEqual([['body.append', 'textarea'], ['execCommand', 'copy'], ['body.remove', 'textarea']]);
    expect(t.toasts()).toEqual(['Log copié ✓']);
  });
  it('sans API presse-papiers : rien ne se passe, sans erreur', async () => {
    const t = make({ S: { debug: true, _debugLog: ['x'] } }).mount();
    expect(() => t.q('#js-debug-copy').click()).not.toThrow(); await flush();
    expect(t.toasts()).toEqual([]);
  });
  it('journal réseau : effacer vide la liste et redessine', () => {
    const t = make({ S: { debug: true, _debugLog: ['x', 'y'] } }).mount();
    t.q('#js-debug-clear').click();
    expect(t.S._debugLog).toEqual([]);
    expect(t.last('renderScreen')[1]).toBe('settings');
  });
});
