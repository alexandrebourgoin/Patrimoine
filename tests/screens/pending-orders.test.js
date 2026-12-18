import { readClassicScript } from '../../scripts/read-classic-script.js';
// Indicateur « ordre en cours » sur les lignes de positions du compte
import { describe, it, expect } from 'vitest';

const src = readClassicScript('src/js/screens/account.ts');
const fns = src.slice(src.indexOf('function pendingOrdersByHolding'), src.indexOf('function renderHoldsHTML'));
const load = oaRead => new Function('oaRead', 'esc', 'fmtNative', fns + '\nreturn { pendingOrdersByHolding, pendingOrderChipHTML };')(
  oaRead, s => String(s), (v, c) => `${v} ${c}`);

const ORDERS = { orders: [
  { id: 'o1', accId: 'c1', holdId: 'h1', type: 'BUY', qty: 10, limit: 150 },
  { id: 'o2', accId: 'c1', holdId: 'h1', type: 'SELL', qty: 5, limit: 200 },
  { id: 'o3', accId: 'c1', holdId: 'h2', type: 'SELL', qty: 2, limit: 90 },
  { id: 'o4', accId: 'c2', holdId: 'h9', type: 'BUY', qty: 1, limit: 1 },
], alerts: [] };

describe('ordres en cours par position', () => {
  it('regroupez les ordres du compte par position, ignore les autres comptes', () => {
    const m = load(() => ORDERS).pendingOrdersByHolding({ id: 'c1' });
    expect(Object.keys(m).sort()).toEqual(['h1', 'h2']);
    expect(m.h1.map(o => o.id)).toEqual(['o1', 'o2']);
  });
  it('données des ordres illisibles ou module absent : aucun indicateur, pas d\'erreur', () => {
    expect(load(() => { throw new Error('illisible'); }).pendingOrdersByHolding({ id: 'c1' })).toEqual({});
    expect(load(undefined).pendingOrdersByHolding({ id: 'c1' })).toEqual({});
  });
  it('pastille : sens de l\'ordre, ou nombre d\'ordres ; détail au survol', () => {
    const F = load(() => ORDERS);
    expect(F.pendingOrderChipHTML(undefined)).toBe('');
    expect(F.pendingOrderChipHTML([ORDERS.orders[2]], 'EUR')).toContain('⏱ Vente');
    expect(F.pendingOrderChipHTML([ORDERS.orders[0]], 'USD')).toContain('Achat 10 à 150 USD');
    const two = F.pendingOrderChipHTML(ORDERS.orders.slice(0, 2), 'EUR');
    expect(two).toContain('⏱ 2 ordres');
    expect(two).toContain('Achat 10 à 150 EUR · Vente 5 à 200 EUR');
  });
  it('branchée sur chaque ligne de position', () => {
    expect(src).toMatch(/const orders\s*=\s*pendingOrdersByHolding\(acc\);/);
    expect(src).toContain('${pendingOrderChipHTML(orders[String(h.id)], h.currency)}');
  });
});
