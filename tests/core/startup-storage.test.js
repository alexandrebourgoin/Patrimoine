import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';
import { expect, it, vi } from 'vitest';

// Un rechargement crée un nouveau contexte JS, mais retrouve le stockage du même site.
function startApp(store) {
  const document = {
    body: { textContent: '' },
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
    loadDca() {}, _bgPrivacySync() {}, _idleReset() {}, applyTheme() {}, accShare: () => 1,
    renderScreen: vi.fn(), renderNav() {}, bioAvailable: async () => false, _lockState: null,
    lockArmed: () => false, setTimeout() {}, maybeRemindBackup() {}, CHANGELOG: {},
  });
  for (const file of ['utils.js', 'js/core/storage.js', 'mon-patrimoine.js']) {
    runInContext(readFileSync(new URL('../../' + file, import.meta.url), 'utf8'), context, { filename: file });
  }
  return context;
}

it('préserve les comptes réels au démarrage quand les réglages sont illisibles', () => {
  const accounts = JSON.stringify({ accounts: [{ id: 'livret-test', holdings: [], value: 120 }], isDemo: false });
  const store = new Map([['patrimoine-accounts', accounts], ['patrimoine-settings', '{']]);
  startApp(store);
  expect(store.get('patrimoine-accounts')).toBe(accounts);
  expect(store.get('patrimoine-settings')).toBe('{');
});
