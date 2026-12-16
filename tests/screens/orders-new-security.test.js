import { beforeEach, describe, expect, it } from 'vitest';
import '../../src/utils.ts';
import { loadClassic, fakeDocument } from '../helpers/load-classic.js';

// Ordre limite sur un titre pas encore détenu (achat) : règles, stockage, formulaire, exécution qui crée la position.
const { createOrderAlertStore, oaValidOrder } = loadClassic('js/features/order-alert-storage.ts', { exports: ['createOrderAlertStore', 'oaValidOrder'] });
const RULE_NAMES = ['OA_EPS', 'oaHeldQty', 'oaFindTarget', 'oaIsNewHolding', 'oaOrderableAccounts', 'oaQuote', 'oaAlertTriggered', 'oaBadgeCount', 'oaPriceHint',
  'oaOrderError', 'oaExecutionError', 'oaQtyAfter', 'oaIsDuplicateAlert', 'oaFmtQty', 'oaNewId', 'oaGapPct'];
const rules = loadClassic('js/features/order-alert-rules.ts', { exports: RULE_NAMES });
const accRules = loadClassic('js/features/account-rules.ts', { exports: ['assetTypeError', 'csvGuessSecurity'] });
const txCheck = loadClassic('js/features/transaction-check.ts', { globals: { PU: globalThis.PU, fmtDate: d => d }, exports: ['txCheckAdd'] });

const holding = (over = {}) => ({ id: 'h1', ticker: 'MC', name: 'LVMH', type: 'Action', country: 'France', currency: 'EUR', quantity: 10, currentPrice: 100, transactions: [], ...over });

describe('règles et stockage', () => {
  const accounts = [{ id: 'a1', name: 'CTO', holdings: [holding()] }, { id: 'a2', name: 'Vide', holdings: [] }, { id: 'a3', name: 'Obs', observer: true, holdings: [] }];
  const watch = [{ ticker: 'AAPL', name: 'Apple', currency: 'USD', price: 200 }];
  it('titre non détenu : position « à créer » au cours suivi, sans mouvement', () => {
    const r = rules.oaFindTarget(accounts, { accId: 'a2', sec: { ticker: 'AAPL', name: 'Apple', ccy: 'USD' } }, watch);
    expect(r.acc.id).toBe('a2');
    expect(rules.oaIsNewHolding(r.h)).toBe(true);
    expect(r.h).toMatchObject({ ticker: 'AAPL', currency: 'USD', currentPrice: 200, quantity: 0, transactions: [] });
  });
  it('titre acheté à la main entre-temps : l\'ordre vise la position existante', () => {
    const r = rules.oaFindTarget(accounts, { accId: 'a1', sec: { ticker: 'MC' } });
    expect(r.h.id).toBe('h1');
    expect(rules.oaIsNewHolding(r.h)).toBe(false);
  });
  it('compte disparu : null ; anciens ordres (holdId) inchangés', () => {
    expect(rules.oaFindTarget(accounts, { accId: 'zz', sec: { ticker: 'AAPL' } })).toBeNull();
    expect(rules.oaFindTarget(accounts, { accId: 'a1', holdId: 'h1' }).h.id).toBe('h1');
    expect(rules.oaFindTarget(accounts, { accId: 'a1', holdId: 'gone' })).toBeNull();
  });
  it('comptes : vides acceptés pour acheter un nouveau titre, observateurs jamais', () => {
    expect(rules.oaOrderableAccounts(accounts).map(a => a.id)).toEqual(['a1']);
    expect(rules.oaOrderableAccounts(accounts, true).map(a => a.id)).toEqual(['a1', 'a2']);
  });
  it('stockage : un ordre « sec » n\'est valide qu\'à l\'achat', () => {
    const base = { id: 'o1', accId: 'a2', type: 'BUY', qty: 1, limit: 10 };
    expect(oaValidOrder({ ...base, sec: { ticker: 'AAPL' } })).toBe(true);
    expect(oaValidOrder({ ...base, type: 'SELL', sec: { ticker: 'AAPL' } })).toBe(false);
    expect(oaValidOrder({ ...base, sec: { ticker: '' } })).toBe(false);
    expect(oaValidOrder(base)).toBe(false);
  });
});

function makeDom() {
  const els = {}, handlers = {}, base = fakeDocument();
  const get = id => (els[id] ??= {
    id, value: '', innerHTML: '', textContent: '',
    classList: { add() {}, remove() {}, toggle() {} },
    addEventListener(type, fn) { (handlers[id] ??= {})[type] = fn; },
  });
  return { els, handlers, document: { ...base, getElementById: get, querySelector: () => null } };
}
function memoryStorage() {
  const data = new Map();
  return { data, getItem: k => (data.has(k) ? data.get(k) : null), setItem: (k, v) => { data.set(k, v); }, removeItem: k => { data.delete(k); } };
}
const clickOn = (attr, value) => ({ target: { closest: sel => (sel === `[${attr}]` ? { dataset: { [attr.replace('data-', '')]: value } } : null) } });

describe('écran Ordres : titre pas encore détenu', () => {
  let S, dom, storage, toasts, calls, api;
  beforeEach(() => {
    S = { isDemo: false, screen: 'orders', dca: { programs: [] }, watchlist: [{ ticker: 'AAPL', name: 'Apple', currency: 'USD', price: 200 }],
      accounts: [{ id: 'a1', name: 'PEA', type: "Plan d'Épargne en Actions (PEA)", holdings: [holding()] }, { id: 'a2', name: 'CTO', type: 'CTO', holdings: [] }] };
    dom = makeDom(); storage = memoryStorage(); toasts = []; calls = {};
    api = loadClassic('js/screens/orders.ts', {
      globals: {
        ...rules, ...txCheck, ...accRules, SECURITIES_DB: {}, isSavingsType: t => t === 'Livret A',
        document: dom.document, S, localStorage: storage, createOrderAlertStore, NAV_BADGES: {},
        SCREEN_BIND: {}, registerModal() {}, toast: m => toasts.push(m), esc: s => String(s),
        maskedNative: (v, c) => `${v} ${c}`, fmtDate: d => d, _dayKey: () => '2026-12-16', getHistorySeries: () => null,
        recalcHolding(h) { h.quantity = h.transactions.reduce((q, t) => t.type === 'BUY' ? q + t.qty : q - t.qty, 0); },
        accTotal: () => 0, refreshMain() {}, renderScreen() {}, renderNav() {}, renderHoldsHTML() {}, openConfirm() {}, back() {},
        dcaDueList: () => [], dcaDueCount: () => 0, dcaDueCardHTML: () => '', _dcaToday: () => '2026-12-16', openDcaDone() {}, go() {},
        symbolSearchAll: async () => [], symbolSet: (t, e) => { calls.symbolSet = [t, e]; }, symbolEntry: c => ({ yahoo: c.id }), saveData() { calls.saved = true; },
      },
      exports: ['renderOrders', 'openOaOrder', 'openOaExec', 'oaExecute', 'SCREEN_BIND'],
    });
  });
  const store = () => createOrderAlertStore(storage, 'real');
  const fill = ({ acc = 'a2', hold = 'sec:AAPL', type = 'BUY', qty = '3', limit = '190' } = {}) => {
    api.openOaOrder();
    dom.handlers['oa-order-type-btns'].click(clickOn('data-otype', type));
    dom.els['oa-order-acc'].value = acc; dom.els['oa-order-hold'].value = hold;
    dom.els['oa-order-qty'].value = qty; dom.els['oa-order-limit'].value = limit;
  };
  const submit = () => dom.handlers['oa-order-submit'].click();

  it('les titres suivis non détenus sont proposés, avec la recherche', () => {
    api.openOaOrder();
    dom.els['oa-order-acc'].value = 'a2';
    dom.handlers['oa-order-acc'].change();
    expect(dom.els['oa-order-hold'].innerHTML).toContain('value="sec:AAPL"');
    expect(dom.els['oa-order-hold'].innerHTML).toContain('Chercher un autre titre');
  });
  it('enregistre un achat sur un titre non détenu (titre décrit, pas de position)', () => {
    fill(); submit();
    const [o] = store().read().orders;
    expect(o.holdId).toBeUndefined();
    expect(o.sec).toMatchObject({ ticker: 'AAPL', name: 'Apple', ccy: 'USD', type: 'Action', country: 'Inconnu' });
    expect(toasts.at(-1)).toBe('Ordre limite enregistré ✓');
    expect(api.renderOrders()).toContain('titre pas encore détenu');
  });
  it('vente refusée sur un titre non détenu', () => {
    fill({ type: 'SELL' }); submit();
    expect(store().read().orders).toHaveLength(0);
    expect(toasts.at(-1)).toBe('Vente impossible : ce titre n\'est pas détenu sur ce compte');
  });
  it('type de compte contrôlé (action américaine sur un PEA refusée)', () => {
    S.watchlist[0].ticker = 'AAPL';
    fill({ acc: 'a1' }); submit();
    expect(store().read().orders).toHaveLength(0);
    expect(toasts.at(-1)).toMatch(/^PEA/);
  });
  it('« Chercher un autre titre » sans choix : refusé', () => {
    fill({ hold: 'sec:?' }); submit();
    expect(toasts.at(-1)).toBe('Cherchez puis choisissez le titre à acheter');
  });
  it('exécution : la position est créée avec le mouvement, l\'ordre retiré', () => {
    store().saveOrders([{ id: 'o1', accId: 'a2', sec: { ticker: 'AAPL', name: 'Apple', ccy: 'USD', type: 'Action', country: 'États-Unis', sector: 'Tech' }, type: 'BUY', qty: 3, limit: 190, createdAt: 1 }]);
    api.openOaExec('o1');
    dom.els['oa-exec-price'] = { value: '189' }; dom.els['oa-exec-date'] = { value: '2026-12-16' };
    api.oaExecute();
    const h = S.accounts[1].holdings[0];
    expect(h).toMatchObject({ ticker: 'AAPL', currency: 'USD', country: 'États-Unis', sector: 'Tech', currentPrice: 200, quantity: 3 });
    expect(h.transactions).toEqual([{ date: '2026-12-16', type: 'BUY', qty: 3, price: 189 }]);
    expect(store().read().orders).toHaveLength(0);
  });
  it('exécution impossible à enregistrer : la position créée est retirée', () => {
    store().saveOrders([{ id: 'o1', accId: 'a2', sec: { ticker: 'AAPL' }, type: 'BUY', qty: 3, limit: 190 }]);
    api.openOaExec('o1');
    dom.els['oa-exec-price'] = { value: '189' }; dom.els['oa-exec-date'] = { value: '2026-12-16' };
    storage.setItem = () => { throw new Error('quota'); };
    api.oaExecute();
    expect(S.accounts[1].holdings).toHaveLength(0);
  });
  it('depuis une alerte « en dessous de » : achat préparé au prix de l\'alerte', () => {
    store().saveAlerts([{ id: 'x1', ticker: 'AAPL', name: 'Apple', ccy: 'USD', dir: 'below', price: 180 }]);
    expect(api.renderOrders()).toContain('data-aorder="x1"');
    const el = { querySelector: () => null }; api.SCREEN_BIND.orders(el);
    el.onclick(clickOn('data-aorder', 'x1'));
    expect(dom.els['oa-order-limit'].value).toBe(180);
    expect(dom.els['oa-order-hold'].value).toBe('sec:AAPL');
  });
});
