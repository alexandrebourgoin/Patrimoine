import { fileURLToPath } from 'node:url';
import { readClassicScript } from '../../scripts/read-classic-script.js';
import { createContext, runInContext } from 'node:vm';
import { expect, it, vi } from 'vitest';

// Un rechargement crée un nouveau contexte JS, mais retrouve le stockage du même site.
function startApp(store) {
  const document = {
    body: { classList: { add: vi.fn() } },
    documentElement: { classList: { remove() {} } },
    getElementById: () => ({ classList: { remove() {} } }),
  };
  const context = createContext({
    localStorage: {
      getItem: key => store.get(key) ?? null,
      setItem: (key, value) => store.set(key, String(value)),
      removeItem: key => store.delete(key),
    },
    document, window: { matchMedia: () => ({ addEventListener() {} }) },
    genDemoWatchlist: () => [], genDemo: () => [{ id: 'demo', holdings: [] }],
    _appCache: () => null, loadDca() {}, _bgPrivacySync() {}, _idleReset() {}, applyTheme() {},
    renderScreen: vi.fn(), renderNav() {}, bioAvailable: async () => false, _lockState: null,
    lockArmed: () => false, setTimeout() {}, maybeRemindBackup() {}, CHANGELOG: {},
  });
  for (const file of ['utils.ts', 'js/features/account-rules.ts', 'js/features/wealth.ts', 'js/core/storage.ts', 'version.ts', 'mon-patrimoine.ts']) {
    runInContext(readClassicScript(fileURLToPath(new URL('../../src/' + file, import.meta.url))), context, { filename: file });
  }
  return context;
}

it('préserve les comptes réels au démarrage quand les réglages sont illisibles', () => {
  const accounts = JSON.stringify({ accounts: [{ id: 'livret-test', holdings: [], value: 120 }], isDemo: false });
  const store = new Map([['patrimoine-accounts', accounts], ['patrimoine-settings', '{']]);
  const app = startApp(store);
  expect(store.get('patrimoine-accounts')).toBe(accounts);
  expect(store.get('patrimoine-settings')).toBe('{');
  expect(app.renderScreen).not.toHaveBeenCalled();
  expect(app.document.body.classList.add).toHaveBeenCalledWith('storage-error');

  store.set('patrimoine-settings', '{}');
  const reloaded = startApp(store);
  expect(reloaded.renderScreen.mock.calls.map(([screen]) => screen)).toContain('dashboard');
  expect(runInContext('S.isDemo', reloaded)).toBe(false);
  expect(runInContext('S.accounts.map(account => account.id)', reloaded)).toEqual(['livret-test']);
  expect(store.get('patrimoine-accounts')).toBe(accounts);
});

it('initialise les comptes de démonstration à la première ouverture', () => {
  const store = new Map();
  startApp(store);
  expect(JSON.parse(store.get('patrimoine-accounts'))).toMatchObject({ isDemo: true, accounts: [{ id: 'demo' }] });
  expect(JSON.parse(store.get('patrimoine-settings')).currency).toBe('EUR');
});

it('signalez un stockage inaccessible sans initialiser la démonstration', () => {
  const store = {
    get() { throw new DOMException('Accès refusé', 'SecurityError'); },
    set: vi.fn(),
  };
  const app = startApp(store);
  expect(store.set).not.toHaveBeenCalled();
  expect(app.renderScreen).not.toHaveBeenCalled();
  expect(app.document.body.classList.add).toHaveBeenCalledWith('storage-error');
});

it.each(['', '{', 'null', '[]'])('préserve aussi un bloc de comptes illisible (%j)', raw => {
  const store = new Map([['patrimoine-accounts', raw], ['patrimoine-settings', '{}']]);
  const app = startApp(store);
  expect(store.get('patrimoine-accounts')).toBe(raw);
  expect(app.renderScreen).not.toHaveBeenCalled();
});
