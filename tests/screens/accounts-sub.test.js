// Liste des comptes : sous-titre sans le type (porté par la pastille), sauf type hors liste ; taux pour un livret
import { describe, it, expect } from 'vitest';
import { loadClassic } from '../helpers/load-classic.js';

const A = loadClassic('js/screens/accounts.ts', {
  globals: { SCREEN_BIND: {}, ACCOUNT_TYPE_INFO: { 'PEA-PME': {}, 'Livret A': {}, 'Compte courant': {} }, isSavingsAccount: a => a.type === 'Livret A' || a.type === 'Compte courant' },
  exports: ['accListSub'],
});

describe('liste des comptes : sous-titre', () => {
  it('type connu : nombre de valeurs et établissement', () => {
    expect(A.accListSub({ type: 'PEA-PME', holdings: [1, 2], bank: 'Boursorama' })).toBe('2 valeurs · Boursorama');
    expect(A.accListSub({ type: 'PEA-PME', holdings: [1] })).toBe('1 valeur');
  });
  it('livret sans titres : taux', () => {
    expect(A.accListSub({ type: 'Livret A', holdings: [], rate: 1.7, bank: 'BNP' })).toBe('1,7 % · BNP');
  });
  it('livret sans taux : « Livret » ; compte courant : jamais « Livret »', () => {
    expect(A.accListSub({ type: 'Livret A', holdings: [], bank: 'BNP' })).toBe('Livret · BNP');
    expect(A.accListSub({ type: 'Compte courant', holdings: [], bank: 'BNP' })).toBe('Compte courant · BNP');
  });
  it('type hors liste (données anciennes) : écrit en clair', () => {
    expect(A.accListSub({ type: 'SCPI', holdings: [], bank: 'X' })).toBe('SCPI · 0 valeur · X');
  });
});

describe('Livret A et LDDS : mêmes informations, taux saisi ou non', () => {
  const SV = loadClassic('js/features/savings.ts', { globals: { TAX_ENVELOPES: {}, accFlows: () => [] }, exports: ['savingsRate'] });
  const B = loadClassic('js/screens/accounts.ts', {
    globals: { SCREEN_BIND: {}, ACCOUNT_TYPE_INFO: { 'Livret A': {}, LDDS: {} }, isSavingsAccount: a => ['Livret A', 'LDDS'].includes(a.type), ...SV },
    exports: ['accListSub'],
  });
  it('sans taux saisi : taux réglementé, comme le LDDS qui a le sien', () => {
    expect(B.accListSub({ type: 'Livret A', holdings: [] })).toBe('1,7 %');
    expect(B.accListSub({ type: 'LDDS', holdings: [], rate: 1.7 })).toBe('1,7 %');
  });
});

describe('liste des comptes : 2e pilier (12/12)', () => {
  const C = loadClassic('js/screens/accounts.ts', {
    globals: { SCREEN_BIND: {}, ACCOUNT_TYPE_INFO: { '2e pilier (LPP)': {} }, isSavingsAccount: () => true, isLppType: t => t === '2e pilier (LPP)' },
    exports: ['accListSub'],
  });
  it('affichez « 2e pilier (LPP) », pas « Livret »', () => {
    expect(C.accListSub({ type: '2e pilier (LPP)', holdings: [], bank: 'CPEG' })).toBe('2e pilier (LPP) · CPEG');
  });
});
