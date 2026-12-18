import { describe, it, expect } from 'vitest';
import '../../src/utils.ts';
import { loadClassic } from '../helpers/load-classic.js';

// Écran d'un livret : vrais calculs (savings.ts), rendu sans portefeuille.
const taxEnv = loadClassic('js/features/tax-envelope.ts', { exports: ['TAX_ENVELOPES'] });
const accPerf = loadClassic('js/features/account-perf.ts', { globals: { PU: globalThis.PU }, exports: ['accFlows'] });
const SV = loadClassic('js/features/savings.ts', { globals: { ...taxEnv, ...accPerf }, exports: ['SAVINGS_RATES', 'SAVINGS_RATES_DATE', 'savingsSummary'] });
const TR = loadClassic('js/features/account-type-rules.ts', { globals: { ...accPerf }, exports: ['accTypeScreenRule', 'accMoveLabel', 'accAvailability', 'accTransmission', 'accYearDeposits', 'accSplitAV'] });
const screen = (rate, store = {}) => {
  const base = { S: { user: {}, currency: 'EUR' }, masked: v => v.toFixed(2), fmtDate: d => d, esc: s => String(s), toRefCcy: v => v, _dayKey: () => '2026-12-15',
    localStorage: { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); } } };
  const D = loadClassic('js/screens/account-details.ts', { globals: { ...base, ...TR },
    exports: ['_accCard', 'accOptionalCardHTML', 'accActionsHTML', 'accDetailsHTML', 'accTypeBlocksHTML', '_ACC_BOX'] });
  return loadClassic('js/screens/savings.ts', {
    globals: { ...base, ...SV, ...D, TAX_ENVELOPES: taxEnv.TAX_ENVELOPES, accTypeBadgeHTML: t => '[' + t + ']', accHeroValHTML: a => a.value.toFixed(2), accEnvelopeHTML: () => '<ENV/>' },
    exports: ['renderSavingsAccount'],
  }).renderSavingsAccount({ id: 'l', name: 'Livret', type: 'Livret A', currency: 'EUR', value: 10150, holdings: [], rate,
    cashflows: [{ type: 'DEP', amount: 10000, date: '2026-01-01' }, { type: 'INT', amount: 150, date: '2026-12-31' }] });
};

describe('écran livret', () => {
  it('cartes Taux et Intérêts / an, un seul bouton ; pas de totaux versé / retiré ; ni portefeuille ni ajout de titre', () => {
    const html = screen(1.7);
    expect(html).toContain('>Taux<'); expect(html).toContain('1,7 %'); expect(html).toContain("réglementé, net d'impôt");
    expect(html).toContain('≈ 172.55'); expect(html).toContain('au solde actuel');
    expect(html).toContain('Versement / Retrait / Intérêts');
    expect(html.includes('js-ca-btn')).toBe(false);
    for (const k of ['Versé<', 'Retiré<', 'Intérêts reçus<']) expect(html.includes(k)).toBe(false);
    expect(html).toContain('id="js-moves"');
    for (const id of ['js-add-hold', 'js-holds', 'js-search', 'Portefeuille']) expect(html.includes(id)).toBe(false);
  });
  it('plafond et intérêts dans « Détails du compte », replié par défaut puis selon le dernier choix', () => {
    const closed = screen(1.7);
    expect(closed).toContain('Détails du compte'); expect(closed).toContain('<ENV/>');
    expect(closed).toMatch(/id="js-acc-details-body" hidden/);
    expect(closed).toContain('Calculés par quinzaine'); expect(closed).toContain('1er février et au 1er août');
    expect(screen(1.7, { 'patrimoine-acc-details': '1' })).not.toMatch(/id="js-acc-details-body" hidden/);
  });
  it('taux absent : taux réglementé utilisé ; taux différent du taux réglementé : rappel', () => {
    expect(screen(undefined)).toContain("réglementé, net d'impôt");
    expect(screen(1.5)).toContain('Taux réglementé en vigueur depuis le 2026-08-01 : 1,7 %');
    expect(screen(1.7).includes('Taux réglementé en vigueur')).toBe(false);
  });
});
