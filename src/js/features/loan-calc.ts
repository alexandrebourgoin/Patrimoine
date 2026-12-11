// Crédits amortissables : calculs PURS communs à l'immobilier (realestate-calc.ts) et aux autres crédits.
// Aucun accès à S, au DOM, au stockage ni à l'horloge : « today » est passé ('AAAA-MM-JJ').
// Crédit : { amount, rate (%/an, nominal), years, first ('AAAA-MM-JJ', 1re échéance, optionnelle),
//            insurance (€/mois, optionnelle), payment (ancienne saisie : mensualité totale assurance comprise, optionnelle) }
// Taux fixe (0 % accepté, ex. PTZ). type : 'amort' (défaut, mensualités constantes), 'infine' (prêt in fine : chaque mois
// les intérêts seuls, tout le capital à la dernière échéance) ou 'paliers' (prêt à paliers, voir loanStepsPlan).
// Pas de différé ni de taux variable.
const LOAN_TYPES = { amort: 'Amortissable', infine: 'In fine', paliers: 'À paliers' };
interface LoanStep {
  months: number;
  payment: number;
}

interface LoanInput {
  amount: number;
  years: number;
  rate?: number;
  type?: keyof typeof LOAN_TYPES;
  first?: string;
  insurance?: number;
  payment?: number;
  steps?: LoanStep[];
}

interface LoanInstallment {
  k: number;
  date: string;
  pmt: number;
  princ: number;
  interest: number;
  ins: number;
  bal: number;
  past: boolean;
}

interface LoanStepsPlan {
  n: number;
  steps: (LoanStep & { computed?: boolean })[];
}

const loanIsInFine = (L: LoanInput | null | undefined) => !!L && L.type === 'infine';
const loanIsSteps = (L: LoanInput | null | undefined) => !!L && L.type === 'paliers';

// Prêt à paliers : L.steps = [{ months, payment }] = les premiers paliers, mensualité HORS assurance, dans l'ordre.
// Le dernier palier n'est pas saisi : il couvre les mois restants et sa mensualité est calculée pour solder exactement le crédit
// (c'est ainsi que se lisent les tableaux des banques : la dernière mensualité « équilibre » le prêt).
// → { steps: [{ months, payment }] (dernier palier compris), n } ; null si les paliers sont incohérents
//   (durée des paliers saisis ≥ durée du crédit, mois non entiers, mensualité négative, ou capital déjà soldé avant le dernier palier).
function loanStepsPlan(L: LoanInput | null | undefined): LoanStepsPlan | null {
  if (!L || !(L.amount > 0) || !(L.years > 0) || !Array.isArray(L.steps) || !L.steps.length) return null;
  const n = Math.round(L.years * 12), r = (L.rate || 0) / 1200;
  let used = 0, bal = L.amount;
  for (const st of L.steps) {
    if (!st || !Number.isInteger(st.months) || st.months <= 0 || !(typeof st.payment === 'number' && Number.isFinite(st.payment) && st.payment >= 0)) return null;
    used += st.months;
    for (let k = 0; k < st.months; k++) bal = bal * (1 + r) - st.payment;
  }
  const last = n - used;
  if (last <= 0 || !(bal > 0.005)) return null;
  const pay = r > 0 ? bal * r / (1 - Math.pow(1 + r, -last)) : bal / last;
  return { n, steps: [...L.steps.map(x => ({ months: x.months, payment: x.payment })), { months: last, payment: pay, computed: true }] };
}

// Date + n mois, en gardant le jour (ramené à la fin du mois si besoin) : 31 janv. + 1 mois = 28/29 févr. Calcul en UTC.
function loanAddMonths(ymd: string, n: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1 + n, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  return first.getUTCFullYear() + '-' + String(first.getUTCMonth() + 1).padStart(2, '0') + '-' + String(Math.min(d, last)).padStart(2, '0');
}

// Assurance mensuelle : montant saisi (€/mois) ; à défaut, ancienne saisie « mensualité totale » − mensualité calculée.
function loanInsurance(L: LoanInput, pmt: number): number {
  const { insurance = 0, payment = 0 } = L;
  if (insurance > 0) return insurance;
  return payment > 0 ? Math.max(0, payment - pmt) : 0;
}

// Échéancier complet. defaultFirst : 1re échéance si L.first est absente. Échéance « passée » = datée au plus tard d'aujourd'hui.
// null si le crédit n'est pas calculable (montant ou durée manquants).
function loanSchedule(L: LoanInput | null | undefined, defaultFirst: string | null, today: string) {
  if (!L || !(L.amount > 0) || !(L.years > 0)) return null;
  const n = Math.round(L.years * 12), r = (L.rate || 0) / 1200, inFine = loanIsInFine(L);
  const plan = loanIsSteps(L) ? loanStepsPlan(L) : null;
  if (loanIsSteps(L) && !plan) return null;
  // Mensualité de chaque mois (1 à n) pour un prêt à paliers
  const stepPmt: number[] = [];
  if (plan) plan.steps.forEach(st => { for (let k = 0; k < st.months; k++) stepPmt.push(st.payment); });
  // In fine : la mensualité « courante » est celle des intérêts ; le capital part en une fois à la fin
  const pmt0 = inFine ? L.amount * r : plan ? stepPmt[0] : r > 0 ? L.amount * r / (1 - Math.pow(1 + r, -n)) : L.amount / n;
  const ins = loanInsurance(L, pmt0);
  const first = L.first || defaultFirst;
  if (!first || n < 1) return null;
  const rows: LoanInstallment[] = [];
  let bal = L.amount;
  for (let k = 1; k <= n; k++) {
    const interest = bal * r;
    let princ = inFine ? 0 : (plan ? stepPmt[k - 1] : pmt0) - interest;   // paliers : amortissement négatif possible (mensualité < intérêts)
    if (k === n || princ > bal) princ = bal;   // dernière échéance : solde exact
    bal = Math.max(0, bal - princ);
    const date = loanAddMonths(first, k - 1);
    rows.push({ k, date, pmt: princ + interest, princ, interest, ins, bal, past: date <= today });
  }
  const past = rows.filter(x => x.past);
  const repaid = past.reduce((s, x) => s + x.princ, 0);
  const next = rows.find(x => !x.past) || null;
  // Paliers : mensualité « courante » = celle de la prochaine échéance (la dernière une fois le crédit terminé)
  const pmt = plan ? (next || rows[rows.length - 1]).pmt : pmt0;
  let at = 0;
  const steps = plan ? plan.steps.map(st => { const o = { months: st.months, pmt: st.payment, computed: !!st.computed,
    from: rows[at].date, to: rows[at + st.months - 1].date }; at += st.months; return o; }) : null;
  return {
    n, pmt, ins, rows, repaid, remaining: L.amount - repaid, pct: repaid / L.amount * 100, inFine, paliers: !!plan, steps,
    interestPaid: past.reduce((s, x) => s + x.interest, 0), insPaid: past.reduce((s, x) => s + x.ins, 0),
    next, end: rows[rows.length - 1].date,
    warn: !((L.insurance ?? 0) > 0) && L.payment !== undefined && L.payment > 0 && L.payment < pmt - 1,   // mensualité saisie inférieure à la mensualité calculée
  };
}
