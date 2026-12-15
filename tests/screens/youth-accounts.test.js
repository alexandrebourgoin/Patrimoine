import { describe, it, expect, vi } from 'vitest';
import '../../src/utils.ts';
import { loadClassic } from '../helpers/load-classic.js';
import { LOAN } from '../helpers/loan.js';

const PEA = "Plan d'Épargne en Actions (PEA)";
const S = { accounts: [], user: { name: '' } };
const refreshMain = vi.fn();
const handlers = {};
const document = { addEventListener: (type, fn) => { handlers[type] = fn; } };
const Y = loadClassic('js/screens/youth-accounts.ts', {
  globals: { S, refreshMain, esc: s => String(s), document },
  exports: ['youthCeiling', 'youthBirthYear', 'livretJeuneStatus', 'peaYoungStatus', 'accYouthHTML', 'PEA_YOUNG_CEILING'],
});
const P = loadClassic('js/features/account-perf.ts', { globals: { PU: globalThis.PU }, exports: ['accFlows', '_apDay'] });
const T = loadClassic('js/features/tax-envelope.ts', {
  globals: { ...LOAN, accFlows: P.accFlows, _apDay: P._apDay, youthCeiling: Y.youthCeiling },
  exports: ['taxEnvelopeInfo', 'envelopeDepositRoom'],
});
const dep = (date, amount) => ({ date, type: 'DEP', amount });

describe('PEA jeune', () => {
  it('plafond de 20 000 € seulement pour un PEA coché « PEA jeune »', () => {
    expect(Y.PEA_YOUNG_CEILING).toBe(20000);
    expect(Y.youthCeiling({ type: PEA, peaYoung: true }, 150000)).toBe(20000);
    expect(Y.youthCeiling({ type: PEA }, 150000)).toBe(150000);
    expect(Y.youthCeiling({ type: 'PEA-PME', peaYoung: true }, 225000)).toBe(225000);
  });
  it('l\'enveloppe fiscale et la place restante suivent ce plafond', () => {
    const acc = { id: 'p', type: PEA, currency: 'EUR', value: 0, holdings: [], cashflows: [dep('2025-03-01', 5000)], peaYoung: true };
    const info = T.taxEnvelopeInfo(acc, { today: '2026-12-15', conv: v => v, accounts: [acc] });
    expect(info.ceiling.amount).toBe(20000);
    expect(info.ceiling.left).toBe(15000);
    expect(T.envelopeDepositRoom(acc, [acc]).left).toBe(15000);
    delete acc.peaYoung;
    expect(T.taxEnvelopeInfo(acc, { today: '2026-12-15', conv: v => v, accounts: [acc] }).ceiling.amount).toBe(150000);
  });
  it('messages selon l\'âge du titulaire', () => {
    expect(Y.peaYoungStatus(null, 2026).text).toContain('20 000 €');
    expect(Y.peaYoungStatus(2010, 2026).level).toBe('warn');          // 16 ans
    expect(Y.peaYoungStatus(2006, 2026).text).toContain('21 ans');     // 20 ans
    expect(Y.peaYoungStatus(2003, 2026).text).toContain('étudiant');   // 23 ans
    const old = Y.peaYoungStatus(1990, 2026);
    expect(old.level).toBe('warn'); expect(old.text).toContain('décochez');
  });
});

describe('Livret Jeune', () => {
  it('clôture au plus tard le 31 décembre de l\'année des 25 ans', () => {
    expect(Y.livretJeuneStatus(null, 2026)).toBe(null);
    expect(Y.livretJeuneStatus(2016, 2026).level).toBe('warn');                 // 10 ans : trop tôt
    expect(Y.livretJeuneStatus(2005, 2026)).toMatchObject({ level: 'info', close: 2030 });
    expect(Y.livretJeuneStatus(2001, 2026)).toMatchObject({ level: 'warn', close: 2026 });
    expect(Y.livretJeuneStatus(1998, 2026)).toMatchObject({ level: 'alert', close: 2023 });
  });
  it('année du titulaire : celle du compte, sinon celle du Profil si elle laisse le livret possible', () => {
    expect(Y.youthBirthYear({ holderBirthYear: 2012 }, 1990, 25, 2026)).toEqual({ year: 2012, fromProfile: false });
    expect(Y.youthBirthYear({}, 2004, 25, 2026)).toEqual({ year: 2004, fromProfile: true });
    expect(Y.youthBirthYear({}, 1990, 25, 2026)).toBe(null);   // parent de 36 ans : le livret est sans doute celui d'un enfant
  });
  it('bloc affiché : date de clôture et champ de l\'année du titulaire', () => {
    const html = Y.accYouthHTML({ id: 'l', type: 'Livret Jeune', holderBirthYear: 2001 });
    expect(html).toContain('31 décembre 2026');
    expect(html).toContain('data-youth-year="l"');
    expect(Y.accYouthHTML({ id: 'l', type: 'Livret Jeune' })).toContain('Indiquez l\'année de naissance du titulaire');
    expect(Y.accYouthHTML({ id: 'x', type: 'Livret A' })).toBe('');
  });
});

describe('saisies', () => {
  it('case « PEA jeune » et année du titulaire enregistrées sur le compte', () => {
    const acc = { id: 'p', type: PEA };
    S.accounts.push(acc);
    const fire = target => handlers.change({ target });
    fire({ dataset: { peaYoung: 'p' }, checked: true });
    expect(acc.peaYoung).toBe(true);
    fire({ dataset: { peaYoung: 'p' }, checked: false });
    expect('peaYoung' in acc).toBe(false);
    fire({ dataset: { youthYear: 'p' }, value: '2005' });
    expect(acc.holderBirthYear).toBe(2005);
    fire({ dataset: { youthYear: 'p' }, value: 'abc' });
    expect('holderBirthYear' in acc).toBe(false);
    fire({ dataset: { youthYear: 'zz' }, value: '2005' });   // compte inconnu : rien
    expect(refreshMain).toHaveBeenCalledTimes(4);
  });
});
