// Plafond d'apports du PEA (150 000 €) et du PEA-PME (225 000 € communs) : seuls les apports comptent, jamais les retraits
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import '../../src/utils.ts';
import { loadClassic } from '../helpers/load-classic.js';
import { LOAN } from '../helpers/loan.js';

const P = loadClassic('js/features/account-perf.ts', { globals: { PU: globalThis.PU }, exports: ['accFlows', '_apDay'] });
const T = loadClassic('js/features/tax-envelope.ts', {
  globals: { ...LOAN, accFlows: P.accFlows, _apDay: P._apDay },
  exports: ['envelopeDepositRoom', 'envelopeDepositError'],
});
const PEA = "Plan d'Épargne en Actions (PEA)";
const dep = (date, amount) => ({ date, type: 'DEP', amount });
const wit = (date, amount) => ({ date, type: 'WIT', amount });
const acc = (id, type, cashflows = []) => ({ id, type, currency: 'EUR', value: 0, holdings: [], cashflows });

describe('PEA : 150 000 € d\'apports au maximum', () => {
  it('place restante = plafond − apports ; un retrait ne libère rien', () => {
    const a = acc('p', PEA, [dep('2020-01-01', 100000), wit('2022-01-01', 40000), dep('2023-01-01', 30000)]);
    expect(T.envelopeDepositRoom(a, [a])).toMatchObject({ short: 'PEA', ceiling: 150000, used: 130000, left: 20000, shared: null });
  });
  it('apport au-delà : refusé avec la place restante ; jusqu\'au plafond : accepté', () => {
    const a = acc('p', PEA, [dep('2020-01-01', 140000), wit('2022-01-01', 100000)]);
    expect(T.envelopeDepositError(a, 10000, [a])).toBe('');
    const err = T.envelopeDepositError(a, 10000.01, [a]);
    expect(err).toContain('Apport refusé');
    expect(err).toContain('150');
    expect(err).toContain('un retrait ne libère pas de place');
    expect(err).toContain('Il reste 10');
  });
  it('compte sans apport : toute la place ; montant nul : rien à refuser', () => {
    const a = acc('p', PEA);
    expect(T.envelopeDepositRoom(a, [a]).left).toBe(150000);
    expect(T.envelopeDepositError(a, 0, [a])).toBe('');
  });
  it('devise : les apports sont convertis', () => {
    const a = { ...acc('p', PEA, [{ date: '2024-01-01', type: 'DEP', amount: 100000, ccy: 'USD' }]) };
    expect(T.envelopeDepositRoom(a, [a], (v, c) => (c === 'USD' ? v * 0.9 : v)).used).toBe(90000);
  });
});

describe('PEA + PEA-PME : 225 000 € communs', () => {
  it('le PEA-PME est limité par ce qui est versé sur le PEA', () => {
    const pea = acc('p', PEA, [dep('2020-01-01', 150000)]);
    const pme = acc('m', 'PEA-PME', [dep('2021-01-01', 50000), wit('2022-01-01', 50000)]);
    expect(T.envelopeDepositRoom(pme, [pea, pme])).toMatchObject({ used: 50000, left: 25000, shared: 225000 });
    expect(T.envelopeDepositError(pme, 30000, [pea, pme])).toContain('plafond commun PEA + PEA-PME');
  });
  it('le PEA est aussi limité par ce qui est versé sur le PEA-PME', () => {
    const pea = acc('p', PEA, [dep('2020-01-01', 50000)]);
    const pme = acc('m', 'PEA-PME', [dep('2021-01-01', 200000)]);
    expect(T.envelopeDepositRoom(pea, [pea, pme])).toMatchObject({ left: 0, shared: 225000 });
    expect(T.envelopeDepositError(pea, 1, [pea, pme])).toContain('Il reste 0');
  });
  it('sans plafond d\'apports (livret, compte-titres) : null', () => {
    expect(T.envelopeDepositRoom(acc('l', 'Livret A'), [])).toBe(null);
    expect(T.envelopeDepositRoom(acc('c', 'Compte-Titres Ordinaire'), [])).toBe(null);
    expect(T.envelopeDepositError(acc('c', 'Compte-Titres Ordinaire'), 1e9, [])).toBe('');
  });
});

describe('fenêtre Apport / Retrait', () => {
  const cf = readFileSync('src/js/modals/cashflow.ts', 'utf8');
  it('refuse l\'apport et affichez la place restante', () => {
    // chk / accs : sans le mouvement en cours de modification ; plafonds en euros quelle que soit la devise de l'appli
    expect(cf).toContain("envelopeDepositError(chk,envConvEur(amount,ccy),accs,envConvEur)");
    expect(cf).toContain('envelopeDepositRoom(acc,S.accounts,envConvEur)');
    expect(cf).toContain('Un retrait ne libère pas de place.');
  });
});
