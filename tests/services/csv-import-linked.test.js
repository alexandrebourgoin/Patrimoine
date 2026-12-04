// Import CSV : un compte lié à un service (eToro…, lecture seule) ne reçoit jamais de positions par fichier
import { describe, expect, it } from 'vitest';
import { loadClassic } from '../helpers/load-classic.js';

const { SECURITIES_DB } = loadClassic('js/data/securities.js', { exports: ['SECURITIES_DB'] });
const rules = loadClassic('js/features/account-rules.js', { exports: ['ACCOUNT_TYPES', 'assetTypeError', 'allowedAssetTypes', 'csvRejectedTickers'] });
const FR = Object.entries(SECURITIES_DB).find(([, s]) => s.type === 'Action' && s.country === 'France')[0];

function setup(acc) {
  const S = { accounts: [acc], accountId: acc.id }, toasts = [], calls = { saved: 0, confirm: 0 };
  const els = {};
  const el = id => (els[id] ??= { value: id === 'csv-acc-select' ? acc.id : '', innerHTML: '', classList: { add() {}, remove() {}, toggle() {} }, addEventListener() {} });
  const api = loadClassic('js/services/csv-import.js', {
    globals: {
      ...rules, S, SECURITIES_DB, ISIN_MAP: {}, document: { getElementById: el, querySelectorAll: () => [] }, toast: m => toasts.push(m), esc: s => String(s), registerModal() {},
      recalcHolding() {}, accTotal: () => 0, saveData() { calls.saved++; }, refreshMain() {}, haptic() {}, openConfirm() { calls.confirm++; }, openAccModal() {},
    },
    exports: ['confirmImport', 'openImportPreview'],
  });
  api.openImportPreview([{ ticker: FR, name: FR, date: '2024-01-10', type: 'BUY', qty: 1, price: 10 }], 'Générique', new Set());
  el('csv-acc-select').value = acc.id;
  return { api, toasts, calls };
}

describe('import CSV vers un compte synchronisé', () => {
  it('refusé : rien n\'est importé ni enregistré, le message explique pourquoi', () => {
    const acc = { id: 'e1', name: 'eToro', type: 'Crypto / Exchange', holdings: [], cashflows: [], sync: { provider: 'etoro' } };
    const { api, toasts, calls } = setup(acc);
    api.confirmImport();
    expect(acc.holdings).toEqual([]);
    expect(calls.saved).toBe(0);
    expect(calls.confirm).toBe(0);
    expect(toasts.at(-1)).toContain('Compte synchronisé (lecture seule)');
  });
  it('compte classique : l\'import se fait normalement', () => {
    const acc = { id: 'c1', name: 'CTO', type: 'Compte-Titres Ordinaire', holdings: [], cashflows: [] };
    const { api, calls } = setup(acc);
    api.confirmImport();
    expect(acc.holdings.map(h => h.ticker)).toEqual([FR]);
    expect(calls.saved).toBe(1);
  });
});
