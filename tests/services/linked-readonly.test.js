// Comptes liés : lecture seule côté données, clés effacées avec les comptes, clé jamais affichée en partie haute
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { loadClassic } from '../helpers/load-classic.js';

function fakeStorage(init = {}) {
  const m = new Map(Object.entries(init));
  return {
    get length() { return m.size; },
    key: i => [...m.keys()][i] ?? null,
    getItem: k => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: k => { m.delete(k); },
  };
}
const toasts = [];
const L = loadClassic('js/services/linked.js', {
  globals: { S: { accounts: [] }, toast: m => toasts.push(m) },
  exports: ['LINKED_SERVICES', 'linkedKeysSave', 'linkedKeysAll', 'linkedKeysPrune', 'linkedMask', 'accReadOnly', 'linkedGuard'],
});

describe('clés des comptes liés', () => {
  it('linkedKeysPrune garde les comptes listés, efface les autres', () => {
    const st = fakeStorage();
    L.linkedKeysSave('a', { userKey: 'k1' }, st);
    L.linkedKeysSave('b', { userKey: 'k2' }, st);
    expect(L.linkedKeysPrune(['a'], st)).toBe(1);
    expect(Object.keys(L.linkedKeysAll(st))).toEqual(['a']);
    expect(L.linkedKeysPrune([], st)).toBe(1);
    expect(L.linkedKeysAll(st)).toEqual({});
    expect(L.linkedKeysPrune([], st)).toBe(0);   // rien à effacer : pas d'écriture inutile
  });
  it('la clé n\'est jamais affichée en partie haute (4 derniers caractères seulement)', () => {
    const k = 'ABCDEFGH12345678';
    expect(L.linkedMask(k)).toBe('••••5678');
    expect(L.linkedMask(k)).not.toContain('ABCD');
    expect(L.linkedMask('court')).toBe('••••');
    expect(L.linkedMask('')).toBe('');
  });
  it('« Supprimer tous les comptes » efface aussi les clés', () => {
    const src = readFileSync('js/screens/settings.js', 'utf8');
    const reset = src.slice(src.indexOf("#js-reset-all"), src.indexOf('location.reload()', src.indexOf("#js-reset-all")));
    expect(reset).toContain('linkedKeysPrune([])');
  });
});

describe('restauration d\'une sauvegarde : clés orphelines retirées', () => {
  const bk = (storage) => loadClassic('js/features/backup.js', {
    globals: { S: { isDemo: false }, toast() {}, openConfirm() {}, registerModal() {}, linkedKeysPrune: L.linkedKeysPrune },
    exports: ['restoreBackup'],
  });
  it('seules les clés des comptes restaurés (actif, démo, réel) restent', () => {
    const dst = fakeStorage({ 'patrimoine-accounts': '{"accounts":[{"id":"x"}]}' });
    ['keep', 'keep-real', 'gone'].forEach(id => L.linkedKeysSave(id, { userKey: 'k' }, dst));
    const backup = { app: 'mon-patrimoine', format: 2, data: {
      'patrimoine-accounts': '{"accounts":[{"id":"keep"}]}',
      'patrimoine-accounts-real': '{"accounts":[{"id":"keep-real"}]}',
    } };
    bk(dst).restoreBackup(dst, backup);
    expect(Object.keys(L.linkedKeysAll(dst)).sort()).toEqual(['keep', 'keep-real']);
  });
});

describe('compte lié : lecture seule côté données', () => {
  it('accReadOnly / linkedGuard : bloquent un compte synchronisé avec un message, laissent passer les autres', () => {
    L.LINKED_SERVICES.etoro = { label: 'eToro' };
    toasts.length = 0;
    expect(L.accReadOnly({ id: 'a' })).toBe(false);
    expect(L.linkedGuard({ id: 'a' })).toBe(false);
    expect(L.linkedGuard(undefined)).toBe(false);
    expect(toasts).toEqual([]);
    expect(L.linkedGuard({ id: 'e', sync: { provider: 'etoro' } })).toBe(true);
    expect(toasts).toEqual(['Compte géré par eToro (lecture seule)']);
  });
  it('chaque point d\'entrée d\'écriture appelle le garde', () => {
    const entries = {
      'js/modals/cashflow.js': 'function openCfModal',
      'js/modals/cash-adjust.js': 'function openCashAdjust',
      'js/modals/order.js': 'function openEditTx',
      'js/modals/position.js': 'function openEditHolding',
    };   // l'import CSV a son propre refus (csv-import.js, testé dans csv-import-linked.test.js)
    for (const [f, sig] of Object.entries(entries)) {
      const src = readFileSync(f, 'utf8'), i = src.indexOf(sig);
      expect(i, f).toBeGreaterThan(-1);
      expect(src.slice(i, i + 700), f).toContain('linkedGuard');
    }
    const order = readFileSync('js/modals/order.js', 'utf8');
    expect(order.slice(order.indexOf('function openAddOrder'), order.indexOf('function openAddOrder') + 300)).toContain('linkedGuard');
  });
  it('l\'import CSV ne propose pas les comptes synchronisés', () => {
    const src = readFileSync('js/services/csv-import.js', 'utf8');
    const m = loadClassic('js/services/csv-import.js', { globals: { S: { accounts: [] }, esc: s => String(s) }, exports: ['csvAccountOptionsHTML'] });
    const html = m.csvAccountOptionsHTML([{ id: 'a', name: 'PEA' }, { id: 'e', name: 'eToro', sync: { provider: 'etoro' } }], null);
    expect(html).toContain('PEA');
    expect(html).not.toContain('eToro');
    expect(html).toContain('__new__');
  });
  it('la création d\'un compte lié est annulée si la fiche est fermée pendant la connexion', () => {
    const src = readFileSync('js/screens/linked.js', 'utf8');
    const i = src.indexOf('await svc.sync(acc, { keys: _accLink.keys');
    expect(src.slice(i, i + 500)).toContain("classList.contains('show')");
  });
});
