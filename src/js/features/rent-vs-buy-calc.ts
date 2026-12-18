// Moteur du simulateur (écran : js/screens/rent-vs-buy.ts). Script classique : fonctions globales, testées seules.
// Simulateur « Acheter sa résidence principale, rester locataire et placer, ou investir dans un locatif » — moteur PUR.
// Aucune dépendance (ni DOM, ni stockage, ni horloge). Pas annuel ; prêts calculés mois par mois puis cumulés par année.
// Principe d'équité : chaque scénario dépense le même budget chaque année (par défaut : le plus cher des trois) ;
// ce qui n'est pas dépensé pour le logement est placé en bourse. Même épargne de départ pour les trois.
// Règles fiscales vérifiées le 15/12/2026 (voir l'étude) : modifiables, jamais figées dans les écrans.

const RVB_RULES = {
  psFoncier: 0.172,      // revenus fonciers et plus-values immobilières : restés à 17,2 % en 2026
  psCapital: 0.186,      // dividendes, plus-values de titres, BIC des LMNP : 18,6 % depuis 2026
  psAV: 0.172,           // assurance-vie : 17,2 %
  pfuIR: 0.128,
  pvImmoIR: 0.19,
  microFoncierAbatt: 0.30, microFoncierPlafond: 15000,
  microBicAbatt: 0.50,
  deficitGlobalMax: 10700,
  peaPlafond: 150000,
  avAbatt: 4600, avAbattCouple: 9200, avIR8: 0.075,
};

function rvbPmt(amount: number, ratePct: number, months: number) {
  if (!(amount > 0) || !(months > 0)) return 0;
  var r = ratePct / 1200;
  return r > 0 ? amount * r / (1 - Math.pow(1 + r, -months)) : amount / months;
}

// Échéancier agrégé par année : [{ interest, principal, insurance, payment, crd }] sur `years` années (au-delà : zéros)
function rvbLoanYears(amount: number, ratePct: number, durYears: number, insPct: number, horizon: number) {
  var n = Math.round(durYears * 12), r = ratePct / 1200, pmt = rvbPmt(amount, ratePct, n);
  var insM = amount > 0 ? amount * insPct / 100 / 12 : 0, bal = amount > 0 ? amount : 0, out: RvbLoanYear[] = [];
  for (var y = 1; y <= horizon; y++) {
    var row = { interest: 0, principal: 0, insurance: 0, payment: 0, crd: 0 };
    for (var k = 0; k < 12; k++) {
      var m = (y - 1) * 12 + k;
      if (m >= n || bal <= 0.005) break;
      var it = bal * r, pr = Math.min(bal, pmt - it);
      bal -= pr; row.interest += it; row.principal += pr; row.insurance += insM; row.payment += it + pr;
    }
    row.crd = Math.max(0, bal);
    out.push(row);
  }
  return { pmt: pmt, insM: insM, years: out };
}

// Indemnités de remboursement anticipé : au plus 6 mois d'intérêts et 3 % du capital restant dû
function rvbIRA(crd: number, ratePct: number) { return crd > 0 ? Math.min(0.03 * crd, crd * ratePct / 1200 * 6) : 0; }

// Abattements pour durée de détention (CGI 150 VC, inchangés en 2026) ; y = années pleines de détention
function rvbAbattIR(y: number) { if (y <= 5) return 0; if (y <= 21) return 0.06 * (y - 5); return 1; }
function rvbAbattPS(y: number) {
  if (y <= 5) return 0; if (y <= 21) return 0.0165 * (y - 5); if (y === 22) return 0.28;
  if (y < 30) return Math.min(1, 0.28 + 0.09 * (y - 22)); return 1;
}
// Surtaxe sur les plus-values immobilières imposables (après abattement IR) de plus de 50 000 € (CGI 1609 nonies G)
function rvbSurtaxe(pv: number) {
  if (pv <= 50000) return 0;
  if (pv <= 60000) return 0.02 * pv - (60000 - pv) / 20;
  if (pv <= 100000) return 0.02 * pv;
  if (pv <= 110000) return 0.03 * pv - (110000 - pv) / 10;
  if (pv <= 150000) return 0.03 * pv;
  if (pv <= 160000) return 0.04 * pv - (160000 - pv) * 15 / 100;
  if (pv <= 200000) return 0.04 * pv;
  if (pv <= 210000) return 0.05 * pv - (210000 - pv) * 20 / 100;
  if (pv <= 250000) return 0.05 * pv;
  if (pv <= 260000) return 0.06 * pv - (260000 - pv) * 25 / 100;
  return 0.06 * pv;
}
// Impôt sur la plus-value d'un bien autre que la résidence principale
function rvbPvTax(o: { sale: number; price: number; notary: number; works: number; years: number; reintegrate?: number }) {
  // o : { sale (prix net de frais vendeur), price, notary, works, years, reintegrate }
  var acq = o.price + Math.max(o.notary, 0.075 * o.price) + (o.years > 5 ? Math.max(o.works, 0.15 * o.price) : o.works) - (o.reintegrate || 0);
  var pv = o.sale - acq;
  if (pv <= 0) return { pv: pv, tax: 0 };
  var baseIR = pv * (1 - rvbAbattIR(o.years)), basePS = pv * (1 - rvbAbattPS(o.years));
  var tax = baseIR * RVB_RULES.pvImmoIR + basePS * RVB_RULES.psFoncier + rvbSurtaxe(baseIR);
  return { pv: pv, tax: tax };
}

// Portefeuille boursier : seaux PEA (plafond de versements) et CTO, ou assurance-vie
function rvbPortfolio(env: RvbEnvelope): RvbPf { return { env: env, pea: { v: 0, b: 0, dep: 0 }, cto: { v: 0, b: 0 } }; }
function rvbPfAdd(pf: RvbPf, amount: number, grow: number) {
  // grow : facteur appliqué à un versement fait en cours d'année (versement en milieu d'année)
  if (amount >= 0) {
    var toPea = pf.env === 'pea' ? Math.max(0, Math.min(amount, RVB_RULES.peaPlafond - pf.pea.dep)) : (pf.env === 'av' ? amount : 0);
    var toCto = amount - toPea;
    pf.pea.v += toPea * grow; pf.pea.b += toPea; pf.pea.dep += toPea;
    pf.cto.v += toCto * grow; pf.cto.b += toCto;
    return;
  }
  var w = -amount;   // retrait : d'abord le CTO, puis le PEA ; le prix de revient baisse au prorata
  ([pf.cto, pf.pea] as RvbBucket[]).forEach(function (s) {
    if (w <= 0 || s.v <= 0) return;
    var take = Math.min(w, s.v);
    s.b -= s.b * take / s.v; s.v -= take; w -= take;
  });
  if (w > 0) { pf.cto.v -= w; }   // portefeuille épuisé : solde négatif = scénario non finançable
}
function rvbPfGrow(pf: RvbPf, f: number) { pf.pea.v *= f; pf.cto.v *= f; }
function rvbPfValue(pf: RvbPf) { return pf.pea.v + pf.cto.v; }
function rvbPfTax(pf: RvbPf, years: number, couple: boolean) {
  var R = RVB_RULES, g1 = Math.max(0, pf.pea.v - pf.pea.b), g2 = Math.max(0, pf.cto.v - pf.cto.b), t = g2 * (R.pfuIR + R.psCapital);
  if (pf.env === 'av') {
    t = 0; var g = g1 + g2;
    if (years >= 8) t = Math.max(0, g - (couple ? R.avAbattCouple : R.avAbatt)) * R.avIR8 + g * R.psAV;
    else t = g * (R.pfuIR + R.psAV);
    return t;
  }
  t += g1 * (years >= 5 ? R.psCapital : R.pfuIR + R.psCapital);
  return t;
}

const RVB_DEFAULTS = {
  horizon: 20, savings: 60000, income: 5500, tmi: 30, couple: true, withRental: true /* false : le budget n'est égalisé qu'entre acheter et louer */,
  stockReturn: 6, stockFees: 0.3, investShare: 100, envelope: 'pea', inflation: 2, budget: 0 /* 0 = automatique */, sellAtEnd: true, ira: true, saleFees: 5,
  // Résidence principale
  rpPrice: 320000, rpNotary: 7.5, rpWorks: 0, rpGuarantee: 1, rpFileFees: 1000, rpDown: 60000,
  rpRate: 3.9, rpYears: 25, rpIns: 0.3, rpTax: 1500, rpCondo: 1800, rpHomeIns: 250, rpUpkeep: 1, rpGrowth: 1.5, costGrowth: 3,
  // Locataire
  rent: 1200, rentGrowth: 1.8, tenantIns: 150,
  // Investissement locatif
  lPrice: 160000, lNotary: 8, lWorks: 0, lFurniture: 5000, lGuarantee: 1, lFileFees: 800, lDown: 30000,
  lRate: 3.9, lYears: 20, lIns: 0.3, lRent: 680, lVacancy: 4, lMgmt: 0, lGli: 0, lPno: 150, lTax: 900, lCondo: 500, lUpkeep: 1,
  lCfe: 250, lAccountant: 400, lGrowth: 1.5, regime: 'lmnp-reel' as RvbRegime, landShare: 15, jbRate: 3.5, jbCap: 8000, jbReintegrate: true,
};
type RvbRegime = 'nue-micro' | 'nue-reel' | 'jeanbrun' | 'lmnp-micro' | 'lmnp-reel';
type RvbEnvelope = 'pea' | 'cto' | 'av';
type RvbParams = Omit<typeof RVB_DEFAULTS, 'envelope'> & { envelope: RvbEnvelope };
type RvbInput = Partial<RvbParams>;
interface RvbLoanYear { interest: number; principal: number; insurance: number; payment: number; crd: number }
interface RvbBucket { v: number; b: number; dep?: number }
interface RvbPf { env: RvbEnvelope; pea: { v: number; b: number; dep: number }; cto: { v: number; b: number } }
interface RvbRow { y: number; outA: number; outB: number; outC: number; budget: number; netA: number; netB: number; netC: number;
  realA: number; realB: number; realC: number; pfA: number; pfB: number; pfC: number; valueA: number; valueC: number; crdA: number; crdC: number;
  rentIn: number; taxC: number; pvTaxC: number; iraA: number; iraC: number }

function rvbSimulate(input: RvbInput) {
  var p = { ...RVB_DEFAULTS } as RvbParams;
  (Object.keys(input || {}) as (keyof RvbParams)[]).forEach(k => { if (input[k] !== undefined) (p as Record<string, unknown>)[k] = input[k]; });
  var R = RVB_RULES, H = Math.max(1, Math.round(p.horizon)), r = (p.stockReturn - p.stockFees) / 100, half = Math.sqrt(1 + r);
  var cg = function (y: number) { return Math.pow(1 + p.costGrowth / 100, y - 1); };
  var meuble = p.regime === 'lmnp-reel' || p.regime === 'lmnp-micro';

  // Achats
  var rpDown = Math.min(p.rpDown, p.savings);
  var rpCosts = p.rpPrice * (1 + p.rpNotary / 100) + p.rpWorks;
  var rpLoanBase = Math.max(0, rpCosts + p.rpFileFees - rpDown);
  var rpLoan = rpLoanBase / (1 - p.rpGuarantee / 100);   // la caution est financée par le prêt
  var rpGuar = rpLoan - rpLoanBase;
  var A = rvbLoanYears(rpLoan, p.rpRate, p.rpYears, p.rpIns, H);

  var lDown = Math.min(p.lDown, p.savings);
  var lCosts = p.lPrice * (1 + p.lNotary / 100) + p.lWorks + (meuble ? p.lFurniture : 0);
  var lLoanBase = Math.max(0, lCosts + p.lFileFees - lDown);
  var lLoan = lLoanBase / (1 - p.lGuarantee / 100), lGuar = lLoan - lLoanBase;
  var C = rvbLoanYears(lLoan, p.lRate, p.lYears, p.lIns, H);

  var pfA = rvbPortfolio(p.envelope), pfB = rvbPortfolio(p.envelope), pfC = rvbPortfolio(p.envelope);
  rvbPfAdd(pfA, p.savings - rpDown, 1); rvbPfAdd(pfB, p.savings, 1); rvbPfAdd(pfC, p.savings - lDown, 1);

  var carry = 0, amortCarry = 0, amortDone = 0, rows: RvbRow[] = [];
  var amortBati = (p.lPrice * (1 + p.lNotary / 100)) * (1 - p.landShare / 100) / 30;
  var flags: string[] = [];
  for (var y = 1; y <= H; y++) {
    var ay = A.years[y - 1], cy = C.years[y - 1];
    var vA0 = (p.rpPrice + p.rpWorks) * Math.pow(1 + p.rpGrowth / 100, y - 1);
    var outA = ay.payment + ay.insurance + (p.rpTax + p.rpCondo + p.rpHomeIns) * cg(y) + vA0 * p.rpUpkeep / 100;
    var rentY = p.rent * 12 * Math.pow(1 + p.rentGrowth / 100, y - 1) + p.tenantIns * cg(y);
    var outB = rentY;

    // Locatif : loyers, charges, impôt de l'année
    var vC0 = (p.lPrice + p.lWorks) * Math.pow(1 + p.lGrowth / 100, y - 1);
    var G = p.lRent * 12 * Math.pow(1 + p.rentGrowth / 100, y - 1) * (1 - p.lVacancy / 100);
    var opex = G * (p.lMgmt + p.lGli) / 100 + (p.lPno + p.lTax + p.lCondo) * cg(y) + vC0 * p.lUpkeep / 100 + (meuble ? p.lCfe * cg(y) : 0);
    var acct = p.regime === 'lmnp-reel' ? p.lAccountant : 0;
    var fin = cy.interest + cy.insurance + (y === 1 ? lGuar + p.lFileFees : 0);
    var tax = 0, ps = meuble ? R.psCapital : R.psFoncier, tmi = p.tmi / 100;
    if (p.regime === 'nue-micro') {
      if (G > R.microFoncierPlafond) flags.push('micro-foncier');
      tax = G * (1 - R.microFoncierAbatt) * (tmi + ps);
    } else if (p.regime === 'lmnp-micro') {
      tax = G * (1 - R.microBicAbatt) * (tmi + ps);
    } else if (p.regime === 'nue-reel' || p.regime === 'jeanbrun') {
      var amort = p.regime === 'jeanbrun' ? Math.min(p.jbRate / 100 * 0.8 * (p.lPrice + p.lWorks), p.jbCap) : 0;
      if (p.regime === 'jeanbrun') amortDone += amort;
      var other = opex + amort, afterFin = G - fin;
      var globalDef = 0, newCarry = 0, res: number;
      if (afterFin >= 0) {
        res = afterFin - other;
        if (res < 0) { globalDef = Math.min(-res, R.deficitGlobalMax); newCarry = -res - globalDef; res = 0; }
      } else {
        newCarry = -afterFin; globalDef = Math.min(other, R.deficitGlobalMax); newCarry += other - globalDef; res = 0;
      }
      var used = Math.min(carry, res); res -= used; carry = carry - used + newCarry;
      tax = res * (tmi + ps) - globalDef * tmi;
    } else {   // LMNP réel
      var resB = G - opex - acct - fin;
      if (resB < 0) { carry += -resB; resB = 0; } else { var u = Math.min(carry, resB); carry -= u; resB -= u; }
      var annualAmort = amortBati + (y <= 7 ? p.lFurniture / 7 : 0) + (y <= 15 ? p.lWorks / 15 : 0);
      var avail = annualAmort + amortCarry, ded = Math.min(avail, resB);
      amortCarry = avail - ded; amortDone += ded;
      tax = (resB - ded) * (tmi + ps);
    }
    var outC = rentY + cy.payment + cy.insurance + opex + acct + tax - G;

    var budget = p.budget > 0 ? p.budget * 12 : p.withRental ? Math.max(outA, outB, outC) : Math.max(outA, outB);
    var gY = 1 + r;
    rvbPfGrow(pfA, gY); rvbPfGrow(pfB, gY); rvbPfGrow(pfC, gY);
    // Part de l'écart réellement placée (discipline d'épargne) : le reste est dépensé ; un manque est toujours pris sur le portefeuille
    var put = function (x: number) { return x > 0 ? x * p.investShare / 100 : x; };
    rvbPfAdd(pfA, put(budget - outA), half); rvbPfAdd(pfB, put(budget - outB), half); rvbPfAdd(pfC, put(budget - outC), half);

    // Valeur liquidative à la fin de l'année y
    var vA = (p.rpPrice + p.rpWorks) * Math.pow(1 + p.rpGrowth / 100, y), vC = (p.lPrice + p.lWorks) * Math.pow(1 + p.lGrowth / 100, y);
    var fv = p.sellAtEnd ? p.saleFees / 100 : 0;
    var iraA = p.sellAtEnd && p.ira ? rvbIRA(ay.crd, p.rpRate) : 0, iraC = p.sellAtEnd && p.ira ? rvbIRA(cy.crd, p.lRate) : 0;
    var pvC = p.sellAtEnd ? rvbPvTax({ sale: vC * (1 - fv), price: p.lPrice, notary: p.lPrice * p.lNotary / 100, works: p.lWorks, years: y,
      reintegrate: (p.regime === 'lmnp-reel' || (p.regime === 'jeanbrun' && p.jbReintegrate)) ? amortDone : 0 }) : { pv: 0, tax: 0 };
    var furnitureLeft = meuble ? p.lFurniture * Math.max(0, 1 - y / 10) : 0;   // valeur résiduelle des meubles, nulle après 10 ans
    var stockTax = function (pf: RvbPf) { return p.sellAtEnd ? rvbPfTax(pf, y, p.couple) : 0; };
    var netA = rvbPfValue(pfA) - stockTax(pfA) + vA * (1 - fv) - ay.crd - iraA;
    var netB = rvbPfValue(pfB) - stockTax(pfB);
    var netC = rvbPfValue(pfC) - stockTax(pfC) + vC * (1 - fv) - cy.crd - iraC - pvC.tax + furnitureLeft;
    var defl = Math.pow(1 + p.inflation / 100, y);
    rows.push({ y: y, outA: outA, outB: outB, outC: outC, budget: budget, netA: netA, netB: netB, netC: netC,
      realA: netA / defl, realB: netB / defl, realC: netC / defl,
      pfA: rvbPfValue(pfA), pfB: rvbPfValue(pfB), pfC: rvbPfValue(pfC), valueA: vA, valueC: vC, crdA: ay.crd, crdC: cy.crd,
      rentIn: G, taxC: tax, pvTaxC: pvC.tax, iraA: iraA, iraC: iraC });
  }
  var last = rows[rows.length - 1], first = rows[0];
  var breakeven: number | null = null;
  for (var i = 0; i < rows.length; i++) if (rows[i].netA >= rows[i].netB) { breakeven = rows[i].y; break; }
  // Coûts non récupérables de la 1re année, par mois : ce qui part sans construire de patrimoine
  var opp = rpDown * r;   // ce que l'apport aurait rapporté placé
  var unrecA = (A.years[0].interest + A.years[0].insurance + (p.rpTax + p.rpCondo + p.rpHomeIns) + (p.rpPrice + p.rpWorks) * p.rpUpkeep / 100 + opp) / 12;
  var unrecB = first.outB / 12;
  var debtA = p.income > 0 ? (A.pmt + A.insM) / p.income : null;
  var debtC = p.income > 0 ? (C.pmt + C.insM) / (p.income + 0.7 * p.lRent) : null;
  return {
    params: p, rows: rows, last: last, breakeven: breakeven,
    rp: { loan: rpLoan, guarantee: rpGuar, costs: rpCosts, down: rpDown, pmt: A.pmt, insM: A.insM, notary: p.rpPrice * p.rpNotary / 100, interestTotal: A.years.reduce(function (s: number, x: RvbLoanYear) { return s + x.interest; }, 0) },
    rental: { loan: lLoan, guarantee: lGuar, costs: lCosts, down: lDown, pmt: C.pmt, insM: C.insM, grossYield: p.lRent * 12 / p.lPrice,
      netYield: (p.lRent * 12 * (1 - p.lVacancy / 100) - (p.lPno + p.lTax + p.lCondo) - p.lPrice * p.lUpkeep / 100 - (meuble ? p.lCfe : 0)) / (lCosts),
      effortM: first.outC / 12 - first.outB / 12 },
    unrecoverable: { buy: unrecA, rent: unrecB, opportunity: opp / 12 },
    debtRatio: { rp: debtA, rental: debtC },
    flags: flags.filter(function (f: string, i: number, a: string[]) { return a.indexOf(f) === i; }),
  };
}

// Sensibilité : écart à l'horizon (achat − location placée, locatif − location placée) quand une hypothèse varie
function rvbSensitivity(input: RvbInput) {
  var base = rvbSimulate(input), tests: [string, keyof RvbParams, number, (keyof RvbParams)[]][] = [
    ['Prix de l\'immobilier', 'rpGrowth', 1, ['rpGrowth', 'lGrowth']],
    ['Rendement de la bourse', 'stockReturn', 2, ['stockReturn']],
    ['Taux des crédits', 'rpRate', 1, ['rpRate', 'lRate']],
    ['Hausse des loyers', 'rentGrowth', 1, ['rentGrowth']],
  ];
  var gap = function (s: ReturnType<typeof rvbSimulate>) { return { buy: s.last.netA - s.last.netB, rental: s.last.netC - s.last.netB }; };
  return { base: gap(base), lines: tests.map(function (t) {
    var lo: Record<string, unknown> = { ...input }, hi: Record<string, unknown> = { ...input };
    t[3].forEach(function (key) { var v = Number(input[key] !== undefined ? input[key] : (RVB_DEFAULTS as Record<string, unknown>)[key]); lo[key] = v - t[2]; hi[key] = v + t[2]; });
    return { label: t[0], step: t[2], low: gap(rvbSimulate(lo as RvbInput)), high: gap(rvbSimulate(hi as RvbInput)) };
  }) };
}
