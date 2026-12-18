import { describe, it, expect } from 'vitest';
import '../../src/utils.ts';
import { loadClassic } from '../helpers/load-classic.js';

// Règles de l'écran d'un compte selon son type (js/features/account-type-rules.ts) : vrais accFlows et vraie liste des types.
const perf = loadClassic('js/features/account-perf.ts', { globals: { PU: globalThis.PU }, exports: ['accFlows'] });
const rules = loadClassic('js/features/account-rules.ts', { exports: ['ACCOUNT_TYPES'] });
const T = loadClassic('js/features/account-type-rules.ts', { globals: perf,
  exports: ['ACC_TYPE_SCREEN', 'accTypeScreenRule', 'accMoveLabel', 'accHoldingsTitle', 'accAvailability', 'accTransmission', 'accYearDeposits', 'accSplitAV', 'accTypeScreenProblems'] });
const AV = 'Assurance-Vie', PER = "Plan d'Épargne Retraite (PER)", P3 = 'Pilier 3a', CTO = 'Compte-Titres Ordinaire';
const dep = (date, amount, type = 'DEP') => ({ date, type, amount });

describe('règles de l\'écran par type de compte', () => {
  it('chaque clé de la table est un type de compte connu', () => {
    expect(T.accTypeScreenProblems(rules.ACCOUNT_TYPES)).toEqual([]);
    expect(T.accTypeScreenProblems(['Livret A'])).toContain(AV);
  });
  it('libellé du bouton et titre de la liste selon le type ; type inconnu : valeurs par défaut', () => {
    expect(T.accMoveLabel(AV)).toBe('Versement / Rachat');
    expect(T.accMoveLabel(P3)).toBe('Versement / Retrait');
    expect(T.accMoveLabel(PER)).toBe('Versement / Retrait');
    expect(T.accMoveLabel(CTO)).toBe('Apport / Retrait');
    expect(T.accMoveLabel('Livret A', true)).toBe('Versement / Retrait / Intérêts');
    expect(T.accMoveLabel('Ancien type')).toBe('Apport / Retrait');
    expect(T.accHoldingsTitle(AV)).toBe('Supports');
    expect(T.accHoldingsTitle(CTO)).toBe('Portefeuille');
    expect(T.accTypeScreenRule(undefined)).toEqual({});
  });
  it('disponibilité : 3a à 60 ans (année calculée si la naissance est connue), PER, PEE ; rien pour un CTO', () => {
    expect(T.accAvailability(P3, 1985)).toMatchObject({ title: 'Bloqué jusqu\'à 60 ans', from: 2045 });
    expect(T.accAvailability(P3, null).from).toBeNull();
    expect(T.accAvailability(P3, 'abc').from).toBeNull();
    expect(T.accAvailability(PER, 1985)).toMatchObject({ title: 'Bloqué jusqu\'à la retraite', from: null });
    expect(T.accAvailability('Épargne salariale (PEE / PERCO)').text).toContain('5 ans');
    expect(T.accAvailability(CTO)).toBeNull();
  });
  it('fiscalité 2026 : PFU 31,4 % sur le compte-titres et la crypto', () => {
    expect(T.accTypeScreenRule(CTO).tax).toContain('31,4 %');
    expect(T.accTypeScreenRule('Crypto / Exchange').tax).toContain('31,4 %');
    expect(T.accTypeScreenRule(AV).tax).toBeUndefined();
  });
  it('transmission : versements avant / après 70 ans, retraits ignorés ; naissance inconnue : tout « avant »', () => {
    const acc = { type: AV, cashflows: [dep('2020-05-01', 10000), dep('2045-03-01', 4000), dep('2046-01-01', 2000, 'WIT'), dep('2055-02-01', 3000)] };
    expect(T.accTransmission(acc, 1975)).toMatchObject({ before70: 10000, after70: 7000, known: true, limitBefore: 152500, limitAfter: 30500 });
    expect(T.accTransmission(acc, null)).toMatchObject({ before70: 17000, after70: 0, known: false });
    expect(T.accTransmission({ type: CTO, cashflows: [] }, 1975)).toBeNull();
  });
  it('versements de l\'année et plafond saisi (PER) ; dépassement', () => {
    const acc = { type: PER, cashflows: [dep('2025-06-01', 9000), dep('2026-02-01', 2000), dep('2026-09-01', 1000), dep('2026-10-01', 500, 'WIT')], perCaps: { 2026: 4000 } };
    expect(T.accYearDeposits(acc, 2026)).toMatchObject({ paid: 3000, cap: 4000, left: 1000, pct: 75, over: false });
    expect(T.accYearDeposits({ ...acc, perCaps: {} }, 2026)).toMatchObject({ cap: null, left: null, pct: 0 });
    expect(T.accYearDeposits({ ...acc, perCaps: { 2026: 2500 } }, 2026).over).toBe(true);
  });
  it('assurance-vie : fonds euros / unités de compte et leurs parts', () => {
    const hs = [{ t: 'Fonds euros', v: 600 }, { t: 'ETF', v: 400 }];
    expect(T.accSplitAV(hs, h => h.t === 'Fonds euros', h => h.v)).toEqual({ euro: 600, uc: 400, euroPct: 60, ucPct: 40 });
    expect(T.accSplitAV([], () => true, () => 0)).toEqual({ euro: 0, uc: 0, euroPct: 0, ucPct: 0 });
  });
});
