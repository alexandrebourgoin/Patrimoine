import { describe, it, expect, vi, beforeEach } from 'vitest';
import { loadClassic } from '../helpers/load-classic.js';

// Mise à jour de l'application (js/core/app-update.ts) : la page doit recharger quand le nouveau service worker
// prend la main, sans vider les caches ni recharger depuis le cache HTTP du navigateur.

function setup({ hadController = true, remoteVersion = '1.11.200', remoteCache = '', busy = false, offline = false, dev = false, cacheKeys = ['patrimoine-v113'] } = {}) {
  const listeners = { sw: {}, win: {}, doc: {} };
  const reg = { update: vi.fn(async () => {}), unregister: vi.fn() };
  const navigator = {
    serviceWorker: {
      controller: hadController ? {} : null,
      addEventListener: (ev, fn) => { listeners.sw[ev] = fn; },
      register: vi.fn(async () => reg),
      getRegistration: vi.fn(async () => reg),
      getRegistrations: vi.fn(async () => [reg]),
    },
  };
  const document = {
    hidden: false,
    _busy: busy,
    querySelector: () => (document._busy ? {} : null),
    addEventListener: (ev, fn) => { listeners.doc[ev] = fn; },
  };
  const window = { PATRIMOINE_DEV: dev, addEventListener: (ev, fn) => { listeners.win[ev] = fn; } };
  const location = { reload: vi.fn() };
  const caches = { keys: vi.fn(async () => cacheKeys), delete: vi.fn() };
  const toasts = [];
  const fetch = vi.fn(async () => { if (offline) throw new Error('offline'); return { ok: true, text: async () => dev ? 'const APP_VERSION = ' + JSON.stringify(remoteVersion) + ';' : `const APP_VERSION = '${remoteVersion}';\n// APP_CACHE = '${remoteCache}'` }; });
  const mod = loadClassic('js/core/app-update.ts', {
    globals: { navigator, document, window, location, caches, fetch, toast: m => toasts.push(m), APP_VERSION: '1.11.113', console: { log() {}, warn() {} } },
    exports: ['forceAppUpdate'],
  });
  return { mod, reg, listeners, location, caches, toasts, document, navigator, window, fetch };
}

beforeEach(() => { vi.useRealTimers(); });

describe('rechargement à la prise de contrôle du nouveau service worker', () => {
  it('recharge une fois quand une nouvelle version prend la main', () => {
    const t = setup();
    t.listeners.sw.controllerchange();
    t.listeners.sw.controllerchange();
    expect(t.location.reload).toHaveBeenCalledTimes(1);
  });
  it('ne recharge pas au tout premier lancement (aucun SW auparavant)', () => {
    const t = setup({ hadController: false });
    t.listeners.sw.controllerchange();
    expect(t.location.reload).not.toHaveBeenCalled();
  });
  it('fenêtre de saisie ouverte : rechargement différé jusqu\'à sa fermeture', () => {
    const t = setup({ busy: true });
    t.listeners.sw.controllerchange();
    expect(t.location.reload).not.toHaveBeenCalled();
    t.document.hidden = true; t.listeners.doc.visibilitychange();
    expect(t.location.reload).not.toHaveBeenCalled();        // toujours ouverte : on attend
    t.document._busy = false; t.listeners.doc.visibilitychange();
    expect(t.location.reload).toHaveBeenCalledTimes(1);
  });
  it('fenêtre ouverte puis fermée sans quitter l\'app : rechargement complet dès la fermeture', () => {
    vi.useFakeTimers();
    const t = setup({ busy: true });
    t.listeners.sw.controllerchange();
    vi.advanceTimersByTime(3000);
    expect(t.location.reload).not.toHaveBeenCalled();
    t.document._busy = false;
    vi.advanceTimersByTime(1000);
    expect(t.location.reload).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(5000);
    expect(t.location.reload).toHaveBeenCalledTimes(1);
  });
});

describe('page périmée (code d\'une ancienne version alors que le service worker en sert une nouvelle)', () => {
  const tick = () => new Promise(r => setTimeout(r, 0));
  it('au démarrage : le cache de la version de la page n\'existe plus → rechargement complet, une seule fois', async () => {
    const t = setup({ cacheKeys: ['patrimoine-v114'] });
    t.listeners.win.load(); await tick();
    expect(t.location.reload).toHaveBeenCalledTimes(1);
    expect(t.window.name.split('|')).toContain('stale-reload:patrimoine-v113');   // jeton anti-boucle (+ repère de mise à jour)
  });
  it('installez un build différent même si le numéro affiché reste le même', async () => {
    const t = setup({ remoteVersion: '1.11.113', remoteCache: 'patrimoine-v113-0123456789abcdef' });
    await t.mod.forceAppUpdate();
    expect(t.reg.update).toHaveBeenCalledOnce();
  });
  it('même version : aucun rechargement', async () => {
    const t = setup({ cacheKeys: ['patrimoine-v113'] });
    t.listeners.win.load(); await tick();
    t.listeners.doc.visibilitychange(); await tick();
    t.listeners.win.pageshow({ persisted: true }); await tick();
    expect(t.location.reload).not.toHaveBeenCalled();
  });
  it('nouvelle version en cours d\'installation (deux caches) : pas de rechargement prématuré', async () => {
    const t = setup({ cacheKeys: ['patrimoine-v113', 'patrimoine-v114'] });
    t.listeners.win.load(); await tick();
    expect(t.location.reload).not.toHaveBeenCalled();
  });
  it('retour sur l\'app ou depuis le cache de navigation : rechargement si périmée', async () => {
    const t = setup({ cacheKeys: ['patrimoine-v114'] });
    t.listeners.win.pageshow({ persisted: true }); await tick();
    expect(t.location.reload).toHaveBeenCalledTimes(1);
    const u = setup({ cacheKeys: ['patrimoine-v114'] });
    u.listeners.doc.visibilitychange(); await tick();
    expect(u.location.reload).toHaveBeenCalledTimes(1);
  });
  it('anti-boucle : déjà rechargée pour cette version dans cet onglet → ne recharge plus', async () => {
    const t = setup({ cacheKeys: ['patrimoine-v114'] });
    t.window.name = 'stale-reload:patrimoine-v113';   // nom de l'onglet, conservé au rechargement
    t.listeners.win.load(); await tick();
    expect(t.location.reload).not.toHaveBeenCalled();
  });
  it('premier lancement (pas encore de service worker) ou caches inconnus : rien', async () => {
    const t = setup({ hadController: false, cacheKeys: ['patrimoine-v114'] });
    t.listeners.win.load(); await tick();
    const u = setup({ cacheKeys: ['autre-cache'] });
    u.listeners.win.load(); await tick();
    expect(t.location.reload).not.toHaveBeenCalled();
    expect(u.location.reload).not.toHaveBeenCalled();
  });
});

describe('vérification au retour sur l\'application', () => {
  it('relancez la vérification du service worker quand l\'app redevient visible', async () => {
    const t = setup();
    t.listeners.win.load();
    await new Promise(r => setTimeout(r, 0));   // laisse la promesse d'enregistrement du SW se résoudre (indépendant du nombre de ticks)
    t.listeners.doc.visibilitychange();
    expect(t.reg.update).toHaveBeenCalledTimes(1);
  });
});

describe('« Rechercher une mise à jour »', () => {
  it('en développement, lit la version entre guillemets doubles servie par Vite', async () => {
    const t = setup({ dev: true, remoteVersion: '1.11.113' });
    await t.mod.forceAppUpdate();
    expect(t.fetch).toHaveBeenCalledWith(expect.stringMatching(/^\.\/version\.ts\?_=/), { cache: 'no-store' });
    expect(t.toasts.at(-1)).toContain('Déjà à jour (version 1.11.113)');
    expect(t.reg.update).not.toHaveBeenCalled();
    expect(t.location.reload).not.toHaveBeenCalled();
  });
  it('nouvelle version : met à jour le SW sans le désinscrire ni vider les caches, puis recharge à la prise de contrôle', async () => {
    const t = setup();
    await t.mod.forceAppUpdate();
    expect(t.reg.update).toHaveBeenCalledTimes(1);
    expect(t.reg.unregister).not.toHaveBeenCalled();
    expect(t.caches.delete).not.toHaveBeenCalled();
    t.listeners.sw.controllerchange();
    expect(t.location.reload).toHaveBeenCalledTimes(1);
  });
  it('même version : aucun rechargement', async () => {
    const t = setup({ remoteVersion: '1.11.113' });
    await t.mod.forceAppUpdate();
    expect(t.reg.update).not.toHaveBeenCalled();
    expect(t.toasts.at(-1)).toContain('Déjà à jour');
  });
  it('hors ligne : rien n\'est touché', async () => {
    const t = setup({ offline: true });
    await t.mod.forceAppUpdate();
    expect(t.reg.update).not.toHaveBeenCalled();
    expect(t.location.reload).not.toHaveBeenCalled();
    expect(t.caches.delete).not.toHaveBeenCalled();
    expect(t.toasts.at(-1)).toContain('Hors ligne');
  });
});

// ── Message « Mise à jour en cours… » / « effectuée » ──
function setupUi({ hadController = true, busy = false, from = null } = {}) {
  const listeners = { sw: {}, win: {}, doc: {}, reg: {}, worker: {} };
  const worker = { state: 'installing', addEventListener: (ev, fn) => { listeners.worker[ev] = fn; } };
  const reg = { installing: worker, update: vi.fn(async () => {}), addEventListener: (ev, fn) => { listeners.reg[ev] = fn; } };
  const nodes = {};
  const mkEl = () => { const el = { id: '', innerHTML: '', classes: new Set(), classList: { add: c => el.classes.add(c), remove: c => el.classes.delete(c) }, setAttribute() {}, remove() { delete nodes[el.id]; }, textContent: '' }; return el; };
  const subEl = { textContent: '' };
  const document = {
    hidden: false, _busy: busy, body: { appendChild: el => { nodes[el.id] = el; } },
    createElement: () => mkEl(),
    getElementById: id => nodes[id] || null,
    querySelector: sel => (sel === '#update-overlay .upd-sub' ? (nodes['update-overlay'] ? subEl : null) : document._busy ? {} : null),
    addEventListener: (ev, fn) => { listeners.doc[ev] = fn; },
  };
  const window = { name: from == null ? '' : 'updated-from:' + from, addEventListener: (ev, fn) => { listeners.win[ev] = fn; } };
  const navigator = { serviceWorker: { controller: hadController ? {} : null, addEventListener: (ev, fn) => { listeners.sw[ev] = fn; }, register: vi.fn(async () => reg), getRegistration: vi.fn(async () => reg) } };
  const location = { reload: vi.fn() };
  loadClassic('js/core/app-update.ts', { globals: { navigator, document, window, location, caches: { keys: async () => ['patrimoine-v113'] }, fetch: vi.fn(), toast() {}, APP_VERSION: '1.11.113', console: { log() {}, warn() {} } }, exports: [] });
  return { listeners, location, window, nodes, document, worker, subEl };
}
const flush = () => new Promise(r => setTimeout(r, 0));

describe('message de mise à jour', () => {
  it('nouvelle version qui s\'installe : « Mise à jour en cours… » affiché avant le redémarrage', async () => {
    const t = setupUi();
    t.listeners.win.load(); await flush();
    t.listeners.reg.updatefound();
    expect(t.nodes['update-overlay'].innerHTML).toContain('Mise à jour en cours');
    expect(t.location.reload).not.toHaveBeenCalled();
  });
  it('installation abandonnée (redundant) : le message disparaît, l\'ancienne version reste', async () => {
    const t = setupUi();
    t.listeners.win.load(); await flush();
    t.listeners.reg.updatefound();
    t.worker.state = 'redundant'; t.listeners.worker.statechange();
    expect(t.nodes['update-overlay'].classes.has('out')).toBe(true);
  });
  it('premier lancement (pas d\'ancienne version) ou fenêtre de saisie ouverte : aucun message', async () => {
    const a = setupUi({ hadController: false });
    a.listeners.win.load(); await flush(); a.listeners.reg.updatefound();
    const b = setupUi({ busy: true });
    b.listeners.win.load(); await flush(); b.listeners.reg.updatefound();
    expect(a.nodes['update-overlay']).toBeUndefined();
    expect(b.nodes['update-overlay']).toBeUndefined();
  });
  it('au rechargement : message affiché et repère de la version laissée pour la page suivante', () => {
    const t = setupUi();
    t.listeners.sw.controllerchange();
    expect(t.location.reload).toHaveBeenCalledTimes(1);
    expect(t.nodes['update-overlay'].innerHTML).toContain('Mise à jour en cours');
    expect(t.window.name).toBe('updated-from:1.11.113');
  });
  it('page rechargée après une mise à jour : « Mise à jour effectuée » avec l\'ancienne et la nouvelle version, repérez effacé', async () => {
    const t = setupUi({ from: '1.11.100' });
    expect(t.nodes['update-overlay'].innerHTML).toContain('Mise à jour effectuée');
    expect(t.window.name).toBe('');
    await flush();
    expect(t.subEl.textContent).toBe('Version 1.11.100 → 1.11.113');
  });
  it('même version qu\'avant le rechargement : rien à annoncer, le message est retiré', async () => {
    const t = setupUi({ from: '1.11.113' });
    await flush();
    expect(t.nodes['update-overlay'].classes.has('out')).toBe(true);
  });
  it('lancement normal (aucun repère) : aucun message', () => {
    expect(setupUi().nodes['update-overlay']).toBeUndefined();
  });
});

describe('window.name : gardez anti-boucle et repère de mise à jour cohabitent', () => {
  it('le rechargement d\'une page périmée garde le jeton anti-boucle et ajoutez le repère', async () => {
    const t = setup({ cacheKeys: ['patrimoine-v114'] });
    t.listeners.win.load(); await new Promise(r => setTimeout(r, 0));
    expect(t.window.name.split('|').sort()).toEqual(['stale-reload:patrimoine-v113', 'updated-from:1.11.113']);
  });
  it('lecture/écriture des deux jetons sans se marcher dessus', async () => {
    const t = setupUi({ from: '1.11.100' });
    t.window.name = 'stale-reload:patrimoine-v113|updated-from:1.11.100';
    t.listeners.sw.controllerchange();
    expect(t.window.name.split('|').sort()).toEqual(['stale-reload:patrimoine-v113', 'updated-from:1.11.113']);
  });
});
