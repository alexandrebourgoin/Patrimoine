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
    expect(loanSchedule(L({ first: undefined }), null, '2025-01-01')).toBeNull();
    expect(loanSchedule(L({ years: 0.01 }), null, '2025-01-01')).toBeNull();
    expect(loanSchedule(null, '2025-01-01', '2025-01-01')).toBeNull();
    expect(loanSchedule(L({ years: 0 }), '2025-01-01', '2025-01-01')).toBeNull();
  });
});

describe('loanAddMonths', () => {
  it('gardez le jour, ramené à la fin du mois si besoin', () => {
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

describe('prêt à paliers', () => {
  // Cas réel : 255 000 € à 3,20 % sur 20 ans, 732,25 €/mois hors assurance pendant 10 ans, puis le dernier palier calculé
  const P = { amount: 255000, rate: 3.2, years: 20, type: 'paliers', steps: [{ months: 120, payment: 732.25 }], insurance: 34.18, first: '2025-01-05' };
  const s = LOAN.loanSchedule(P, null, '2026-12-09');
  it('mensualités par palier ; le dernier palier solde exactement le crédit', () => {
    expect(s.paliers).toBe(true);
    expect(s.rows).toHaveLength(240);
    expect(s.rows[0].interest).toBeCloseTo(680, 6); expect(s.rows[0].ins).toBe(34.18);
    expect(s.rows[0].princ).toBeCloseTo(52.25, 2);
    expect(s.rows[119].pmt).toBeCloseTo(732.25, 6);
    expect(s.rows[120].pmt).toBeCloseTo(2414, 0);                 // 29 378,16 €/an assurance comprise sur le tableau de la banque
    expect(s.rows.at(-1).bal).toBe(0);
    expect(s.rows.reduce((t, r) => t + r.princ, 0)).toBeCloseTo(255000, 6);
  });
  it('capital restant dû conforme au tableau de la banque (fin d\'année 2 et 10)', () => {
    expect(s.rows[23].bal).toBeCloseTo(253706.78, 1);
    expect(s.rows[119].bal).toBeCloseTo(247621.69, -1);           // écart d'arrondi de la banque < 1 €
  });
  it('mensualité courante = celle de la prochaine échéance ; paliers datés, dernier marqué « calculé »', () => {
    expect(s.pmt).toBeCloseTo(732.25, 6);
    expect(LOAN.loanSchedule(P, null, '2035-06-01').pmt).toBeCloseTo(2414, 0);
    expect(s.steps).toEqual([
      { months: 120, pmt: 732.25, computed: false, from: '2025-01-05', to: '2034-12-05' },
      { months: 120, pmt: expect.any(Number), computed: true, from: '2035-01-05', to: '2044-12-05' },
    ]);
  });
  it('plusieurs paliers saisis, taux 0 %, amortissement négatif accepté', () => {
    const z = LOAN.loanSchedule({ amount: 12000, rate: 0, years: 3, type: 'paliers', steps: [{ months: 12, payment: 100 }, { months: 12, payment: 200 }] }, '2025-01-01', '2024-01-01');
    expect(z.steps.map(x => x.pmt)).toEqual([100, 200, 700]);       // (12 000 − 1 200 − 2 400) / 12
    const neg = LOAN.loanStepsPlan({ amount: 100000, rate: 6, years: 20, type: 'paliers', steps: [{ months: 12, payment: 0 }] });
    expect(neg.steps[1].payment).toBeGreaterThan(0);
  });
  it('paliers incohérents → null (aucun échéancier)', () => {
    const bad = steps => LOAN.loanSchedule({ ...P, steps }, null, '2026-01-01');
    expect(bad([])).toBeNull();
    expect(bad([{ months: 240, payment: 700 }])).toBeNull();      // plus de dernier palier
    expect(bad([{ months: 1.5, payment: 700 }])).toBeNull();
    expect(bad([{ months: 12, payment: -1 }])).toBeNull();
    expect(bad([{ months: 120, payment: 5000 }])).toBeNull();     // soldé avant le dernier palier
    expect(LOAN.loanIsSteps(P)).toBe(true);
  });
});
