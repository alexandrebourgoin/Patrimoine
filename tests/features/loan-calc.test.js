import { describe, it, expect } from 'vitest';
import { LOAN } from '../helpers/loan.js';

// Moteur de crédit commun (immobilier et, ensuite, autres crédits).
const { loanAddMonths, loanSchedule } = LOAN;
const L = (o = {}) => ({ amount: 120000, rate: 3, years: 20, first: '2025-01-05', ...o });

describe('loanSchedule', () => {
  it('mensualité constante classique et capital intégralement remboursé', () => {
    const s = loanSchedule(L(), '2025-01-05', '2024-12-31');
    expect(s.n).toBe(240);
    expect(s.pmt).toBeCloseTo(665.52, 2);
    expect(s.rows.reduce((t, r) => t + r.princ, 0)).toBeCloseTo(120000, 6);
    expect(s.rows.at(-1).bal).toBe(0);
    expect(s.end).toBe('2044-12-05');
    expect(s.remaining).toBe(120000);   // aucune échéance passée
  });
  it('taux 0 % (PTZ) : mensualité = montant / nombre de mois, aucun intérêt', () => {
    const s = loanSchedule(L({ rate: 0, amount: 24000, years: 10 }), null, '2030-01-01');
    expect(s.pmt).toBe(200);
    expect(s.interestPaid).toBe(0);
  });
  it('capital restant dû au jour J (échéances datées au plus tard ce jour)', () => {
    const s = loanSchedule(L(), null, '2025-03-05');
    expect(s.rows.filter(r => r.past)).toHaveLength(3);
    expect(s.remaining).toBeCloseTo(120000 - s.rows.slice(0, 3).reduce((t, r) => t + r.princ, 0), 6);
    expect(s.next.date).toBe('2025-04-05');
  });
  it('assurance : montant mensuel saisi, prioritaire sur l\'ancienne « mensualité totale »', () => {
    expect(loanSchedule(L({ insurance: 25 }), null, '2025-01-01').ins).toBe(25);
    expect(loanSchedule(L({ insurance: 25, payment: 999 }), null, '2025-01-01').ins).toBe(25);
  });
  it('ancienne saisie : assurance = mensualité totale − mensualité calculée ; alerte si inférieure', () => {
    const s = loanSchedule(L({ payment: 700 }), null, '2025-01-01');
    expect(s.ins).toBeCloseTo(700 - 665.52, 1);
    expect(loanSchedule(L({ payment: 600 }), null, '2025-01-01').warn).toBe(true);
    expect(loanSchedule(L({ payment: 600, insurance: 20 }), null, '2025-01-01').warn).toBe(false);
  });
  it('1re échéance par défaut, et crédit incomplet → null', () => {
    expect(loanSchedule(L({ first: undefined }), '2025-02-11', '2025-01-01').rows[0].date).toBe('2025-02-11');
    expect(loanSchedule(null, '2025-01-01', '2025-01-01')).toBeNull();
    expect(loanSchedule(L({ years: 0 }), '2025-01-01', '2025-01-01')).toBeNull();
  });
});

describe('loanAddMonths', () => {
  it('garde le jour, ramené à la fin du mois si besoin', () => {
    expect(loanAddMonths('2025-01-31', 1)).toBe('2025-02-28');
    expect(loanAddMonths('2024-01-31', 1)).toBe('2024-02-29');
    expect(loanAddMonths('2025-11-15', 3)).toBe('2026-02-15');
  });
});

describe('prêt in fine', () => {
  const L = { amount: 200000, rate: 3, years: 10, type: 'infine', insurance: 20 };
  const s = LOAN.loanSchedule(L, '2025-01-05', '2026-01-05');
  it('chaque mois les intérêts seuls, tout le capital à la dernière échéance', () => {
    expect(s.inFine).toBe(true);
    expect(s.pmt).toBeCloseTo(500, 6);                          // 200 000 × 3 % / 12
    expect(s.rows).toHaveLength(120);
    expect(s.rows[0]).toMatchObject({ princ: 0, interest: 500, bal: 200000, ins: 20 });
    expect(s.rows[118].bal).toBe(200000);
    expect(s.rows[119]).toMatchObject({ princ: 200000, interest: 500, bal: 0, date: '2034-12-05' });
    expect(s.end).toBe('2034-12-05');
  });
  it('en cours : rien de remboursé, tout le capital restant dû ; intérêts payés = échéances passées × intérêts', () => {
    expect(s.repaid).toBe(0); expect(s.remaining).toBe(200000); expect(s.pct).toBe(0);
    expect(s.interestPaid).toBeCloseTo(13 * 500, 6);            // échéances du 05/01/2025 au 05/01/2026
  });
  it('terminé : tout est remboursé', () => {
    const e = LOAN.loanSchedule(L, '2025-01-05', '2035-01-01');
    expect(e.remaining).toBe(0); expect(e.pct).toBe(100);
  });
  it('taux 0 % en in fine : aucune mensualité, capital à la fin ; amortissable inchangé', () => {
    expect(LOAN.loanSchedule({ ...L, rate: 0 }, '2025-01-05', '2025-01-01').pmt).toBe(0);
    const a = LOAN.loanSchedule({ amount: 120000, rate: 0, years: 10 }, '2025-01-05', '2025-01-01');
    expect(a.inFine).toBe(false); expect(a.pmt).toBe(1000);
  });
});
