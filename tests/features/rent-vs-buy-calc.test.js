import { it, expect } from 'vitest';
import { loadClassic } from '../helpers/load-classic.js';

// Moteur du simulateur « acheter, louer et placer, ou investir dans un locatif » (js/features/rent-vs-buy-calc.ts)
const E = loadClassic('js/features/rent-vs-buy-calc.ts', { exports: ['rvbSimulate', 'rvbSensitivity', 'rvbPmt', 'rvbLoanYears', 'rvbAbattIR', 'rvbAbattPS', 'rvbSurtaxe', 'rvbPvTax', 'rvbIRA', 'RVB_DEFAULTS', 'RVB_RULES'] });
const assert = { ok: (c, m) => expect(c, m).toBe(true), equal: (a, b, m) => expect(a, m).toBe(b), deepEqual: (a, b, m) => expect(a, m).toEqual(b) };

it('moteur : mensualités, fiscalité, scénarios et exemple par défaut (11 groupes de contrôles)', () => {
  const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);

  // 1. Mensualité : 240 000 € sur 25 ans à 3,91 % ≈ 1 255 € hors assurance (exemple Pretto, déc. 2026)
  near(E.rvbPmt(240000, 3.91, 300), 1255, 1, 'mensualité Pretto');
  // Taux nul : capital / nombre de mois
  near(E.rvbPmt(120000, 0, 240), 500, 1e-9, 'taux 0');

  // 2. Échéancier : capital remboursé = montant ; CRD nul à la fin ; intérêts = total payé − capital
  const L = E.rvbLoanYears(200000, 3.8, 20, 0.3, 25);
  const paid = L.years.reduce((s, y) => s + y.payment, 0), princ = L.years.reduce((s, y) => s + y.principal, 0);
  near(princ, 200000, 0.01, 'capital remboursé');
  near(L.years[19].crd, 0, 0.01, 'CRD fin');
  near(paid, L.pmt * 240, 0.05, 'total payé');
  near(L.years[21].payment, 0, 0, 'rien après la durée');
  near(L.years[0].insurance, 200000 * 0.003, 1e-6, 'assurance annuelle');

  // 3. Abattements plus-value : IR exonéré à 22 ans, PS à 30 ans ; 28 % de PS à 22 ans
  near(E.rvbAbattIR(5), 0, 0, 'IR 5 ans'); near(E.rvbAbattIR(6), 0.06, 1e-12, 'IR 6 ans'); near(E.rvbAbattIR(21), 0.96, 1e-12, 'IR 21 ans'); near(E.rvbAbattIR(22), 1, 0, 'IR 22 ans');
  near(E.rvbAbattPS(21), 0.264, 1e-12, 'PS 21 ans'); near(E.rvbAbattPS(22), 0.28, 1e-12, 'PS 22 ans'); near(E.rvbAbattPS(29), 0.91, 1e-12, 'PS 29 ans'); near(E.rvbAbattPS(30), 1, 0, 'PS 30 ans');

  // 4. Surtaxe : continuité aux bornes (lissage)
  near(E.rvbSurtaxe(50000), 0, 0, 'surtaxe 50k'); near(E.rvbSurtaxe(60000), 1200, 1e-9, 'surtaxe 60k');
  near(E.rvbSurtaxe(110000), 3300, 1e-9, 'surtaxe 110k'); near(E.rvbSurtaxe(100000), 2000, 1e-9, 'surtaxe 100k');
  near(E.rvbSurtaxe(260000), 15600, 1e-9, 'surtaxe 260k');

  // 5. Plus-value : bien acheté 200 000 (notaire 15 000), revendu 260 000 net après 10 ans, sans travaux
  //    prix d'acquisition = 200 000 + max(15 000, 15 000) + forfait travaux 15 % = 30 000 → 245 000 ; PV = 15 000
  const pv = E.rvbPvTax({ sale: 260000, price: 200000, notary: 15000, works: 0, years: 10, reintegrate: 0 });
  near(pv.pv, 15000, 1e-9, 'PV brute');
  near(pv.tax, 15000 * (1 - 0.30) * 0.19 + 15000 * (1 - 0.0825) * 0.172, 1e-6, 'impôt PV 10 ans');
  // Réintégration LMNP : +40 000 de PV
  near(E.rvbPvTax({ sale: 260000, price: 200000, notary: 15000, works: 0, years: 10, reintegrate: 40000 }).pv, 55000, 1e-9, 'réintégration');

  // 6. IRA : min(3 % CRD, 6 mois d'intérêts)
  near(E.rvbIRA(100000, 4), Math.min(3000, 100000 * 0.04 / 12 * 6), 1e-9, 'IRA');

  // 7. Scénarios : cas neutre (tout à zéro sauf loyer) — location placée sans rendement : patrimoine = épargne
  let s = E.rvbSimulate({ stockReturn: 0, stockFees: 0, horizon: 10, rpGrowth: 0, lGrowth: 0 });
  assert.ok(s.rows.length === 10);
  // Le budget est le maximum des sorties : chaque scénario place la différence (aucun versement négatif)
  s.rows.forEach(r => { assert.ok(r.budget >= r.outA - 1e-6 && r.budget >= r.outB - 1e-6 && r.budget >= r.outC - 1e-6); });
  // Sans rendement, la location placée vaut épargne + somme (budget − loyer), moins rien d'impôt (aucune plus-value)
  const sumB = s.rows.reduce((t, r) => t + r.budget - r.outB, 0);
  near(s.last.netB, 60000 + sumB, 0.01, 'location placée sans rendement');

  // 8. Achat : avec une hausse de 3 %/an et une bourse à 0 %, l'achat finit devant à 25 ans
  s = E.rvbSimulate({ stockReturn: 0, stockFees: 0, horizon: 25, rpGrowth: 3 });
  assert.ok(s.last.netA > s.last.netB, 'achat devant si immobilier +3 % et bourse 0 %');
  assert.ok(s.breakeven !== null);
  // et l'inverse avec un immobilier qui baisse et une bourse à 8 %
  s = E.rvbSimulate({ stockReturn: 8, horizon: 25, rpGrowth: -1 });
  assert.ok(s.last.netA < s.last.netB, 'location devant si immobilier −1 % et bourse 8 %');

  // 9. Défauts : cohérence des grandeurs
  s = E.rvbSimulate({});
  near(s.rp.costs, 320000 * 1.075, 1e-6, 'coût RP');
  assert.ok(s.rp.loan > 280000 && s.rp.loan < 290000, 'prêt RP ' + s.rp.loan);
  assert.ok(s.debtRatio.rp > 0.25 && s.debtRatio.rp < 0.35, 'endettement ' + s.debtRatio.rp);
  // Chaque régime fiscal du locatif donne un résultat fini ; la sensibilité couvre 4 hypothèses
  for (const reg of ['nue-micro', 'nue-reel', 'jeanbrun', 'lmnp-micro', 'lmnp-reel']) {
    const x = E.rvbSimulate({ regime: reg });
    assert.ok(Number.isFinite(x.last.netC) && Number.isFinite(x.rows[0].taxC), 'régime ' + reg);
  }
  const sens = E.rvbSensitivity({});
  assert.equal(sens.lines.length, 4, 'sensibilité');
  assert.ok(sens.lines[1].high.buy < sens.lines[1].low.buy, 'bourse plus forte : achat moins favorable');
  // 10. Discipline d'épargne : placer 50 % de l'écart réduit la location placée
  const full = E.rvbSimulate({}), halfS = E.rvbSimulate({ investShare: 50 });
  assert.ok(halfS.last.netB < full.last.netB && halfS.last.netA === full.last.netA, 'part placée');
  // 11. Mode « garder les biens » : ni frais de vente, ni impôts de sortie
  const keep = E.rvbSimulate({ sellAtEnd: false });
  assert.ok(keep.last.pvTaxC === 0 && keep.last.iraA === 0 && keep.last.netA > full.last.netA, 'garder');
  // Exemple de l'étude (valeurs par défaut, 20 ans) : acheter ≈ 326 000 €, louer et placer ≈ 495 700 €, louer et locatif ≈ 398 000 €
  const d = E.rvbSimulate({});
  expect(Math.abs(d.last.netA - 326000)).toBeLessThan(1000);
  expect(Math.abs(d.last.netB - 495700)).toBeLessThan(1000);
  expect(Math.abs(d.last.netC - 398000)).toBeLessThan(1000);
  expect(Math.abs(E.rvbSimulate({ investShare: 50 }).last.netB - 330300)).toBeLessThan(1000);
});
