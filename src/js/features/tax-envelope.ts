// Enveloppes fiscales (E11) : jalons de durée et plafonds de versements, déduits du TYPE du compte. Fonctions PURES (aucun accès à S ni au DOM).
// Règles vérifiées sur service-public.gouv.fr (PEA : fiche F2385 ; assurance-vie : F22414 ; livrets réglementés), novembre 2026.
// Un type absent de la table n'a pas d'enveloppe : aucune information n'est affichée.
//
// Clés : libellés EXACTS de ACCOUNT_TYPES (js/features/account-rules.ts) ; une faute de frappe est détectée par taxEnvelopeProblems().
//   years   : durée de détention qui change la fiscalité (point de départ : date d'ouverture du compte, sinon 1er versement connu)
//   ceiling : plafond des versements (€), hors intérêts / plus-values
//   shared  : plafond commun avec d'autres types (PEA + PEA-PME : 225 000 € au total)
//   basis   : 'deposits' = versements cumulés (PEA : un retrait ne libère pas de plafond) ; 'balance' = solde, intérêts compris (livrets : plus aucun versement dès que le solde atteint le plafond ;
//             les intérêts capitalisés peuvent, eux, le dépasser)
interface TaxAccount extends AccountWithCashFlows {
  id: string | number;
  type: string;
  startDate?: string;
  value?: number;
}

interface TaxEnvelopeContext {
  today: string;
  conv?: ConvertFlowAmount;
  accounts?: readonly TaxAccount[];
}

type TaxEnvelopeRule = {
  short: string;
  note?: string;
  ceiling?: number;
  basis?: 'deposits' | 'balance';
  shared?: { with: readonly string[]; total: number };
} & (
  | { years: number; before: string; after: string }
  | { years?: never; before?: never; after?: never }
);

const TAX_ENVELOPES: Record<string, TaxEnvelopeRule> = {
  "Plan d'Épargne en Actions (PEA)": {
    short: 'PEA', years: 5, ceiling: 150000, basis: 'deposits',
    before: 'Avant 5 ans, un retrait clôture le plan (sauf licenciement, invalidité, retraite anticipée, création d\'entreprise).',
    after: 'Depuis 5 ans : gains exonérés d\'impôt sur le revenu (prélèvements sociaux dus) ; un retrait partiel ne clôture plus le plan.',
  },
  "PEA-PME": {
    short: 'PEA-PME', years: 5, ceiling: 225000, basis: 'deposits', shared: { with: ["Plan d'Épargne en Actions (PEA)"], total: 225000 },
    before: 'Avant 5 ans, un retrait clôture le plan (sauf exceptions légales).',
    after: 'Depuis 5 ans : gains exonérés d\'impôt sur le revenu (prélèvements sociaux dus).',
  },
  "Assurance-Vie": {
    short: 'Assurance-vie', years: 8,
    before: 'Avant 8 ans, les gains rachetés sont imposés sans abattement.',
    after: 'Depuis 8 ans : abattement annuel sur les gains rachetés de 4 600 € (9 200 € pour un couple imposé en commun).',
  },
  "Plan d'Épargne Retraite (PER)": {
    short: 'PER', note: 'Épargne bloquée jusqu\'à la retraite, sauf cas de déblocage anticipé prévus par la loi.',
  },
  "Livret A": { short: 'Livret A', ceiling: 22950, basis: 'balance', note: 'Intérêts exonérés d\'impôt et de prélèvements sociaux ; les intérêts capitalisés peuvent dépasser le plafond.' },
  "LDDS": { short: 'LDDS', ceiling: 12000, basis: 'balance', note: 'Intérêts exonérés d\'impôt et de prélèvements sociaux ; les intérêts capitalisés peuvent dépasser le plafond.' },
  "LEP": { short: 'LEP', ceiling: 10000, basis: 'balance', note: 'Réservé sous conditions de revenus ; intérêts exonérés.' },
  "Livret Jeune": { short: 'Livret Jeune', ceiling: 1600, basis: 'balance', note: 'Réservé aux 12-25 ans, à clôturer au plus tard le 31 décembre de l\'année des 25 ans ; taux fixé par la banque, au moins celui du Livret A ; intérêts exonérés.' },
};
// Plafond propre au compte : PEA coché « PEA jeune » → 20 000 € (youthCeiling, js/screens/youth-accounts.ts, s'il est chargé)
function _teCeiling(acc: TaxAccount, ceiling: number) {
  return typeof youthCeiling === 'function' ? youthCeiling(acc as TaxAccount & { peaYoung?: boolean }, ceiling) : ceiling;
}

// Types de la table absents de la liste des comptes (faute de frappe) → [] si tout va bien
function taxEnvelopeProblems(types: readonly string[]) {
  const keys = Object.keys(TAX_ENVELOPES);
  const shared = keys.flatMap(k => (TAX_ENVELOPES[k].shared?.with || []));
  return [...new Set([...keys, ...shared])].filter(k => !types.includes(k));
}

// Dépend (à l'appel) de loanAddMonths (js/features/loan-calc.ts) et accFlows, _apDay (js/features/account-perf.ts), chargés avant.
function _teUsed(acc: TaxAccount, rule: TaxEnvelopeRule, conv: ConvertFlowAmount) {
  if (rule.basis === 'balance') return Math.max(0, acc.value || 0);
  const fl = accFlows(acc, conv);
  if (!fl.length) return null;
  return fl.filter(f => f.amt > 0).reduce((s, f) => s + f.amt, 0);
}

// Informations fiscales d'un compte, ou null s'il n'a pas d'enveloppe.
// ctx = { today:'YYYY-MM-DD', conv(v, ccy), accounts:[…] (pour les plafonds communs) }
// → { short, note, milestone:{years, start, date, reached, daysLeft, text} | null, ceiling:{amount, used, left, pct, over, sharedNote} | null }
function taxEnvelopeInfo(acc: TaxAccount | null | undefined, ctx: TaxEnvelopeContext) {
  const rule = acc && TAX_ENVELOPES[acc.type];
  if (!acc || !rule) return null;
  const conv: ConvertFlowAmount = ctx.conv || (v => v);
  let milestone = null;
  if (rule.years) {
    const fl = accFlows(acc, conv);
    const start = acc.startDate || fl.map(f => f.date).sort()[0] || null;
    if (start) {
      const date = loanAddMonths(start, 12 * rule.years);
      const daysLeft = Math.ceil(_apDay(date) - _apDay(ctx.today));
      const reached = daysLeft <= 0;
      milestone = { years: rule.years, start, date, reached, daysLeft: reached ? 0 : daysLeft, text: reached ? rule.after : rule.before, auto: !acc.startDate };
    } else milestone = { years: rule.years, start: null, date: null, reached: false, daysLeft: null, text: rule.before, auto: true };
  }
  let ceiling = null;
  if (rule.ceiling) {
    const used = _teUsed(acc, rule, conv);
    if (used != null) {
      let amount = _teCeiling(acc, rule.ceiling), sharedNote = '';
      const shared = rule.shared;
      if (shared) {
        // Plafond commun : ce qui est déjà versé sur les autres plans (PEA) réduit la place restante de celui-ci
        const others = (ctx.accounts || []).filter(a => a && a.id !== acc.id && shared.with.includes(a.type))
          .reduce((s, a) => s + (_teUsed(a, TAX_ENVELOPES[a.type] || rule, conv) || 0), 0);
        amount = Math.max(0, shared.total - others);
        sharedNote = `Plafond commun PEA + PEA-PME : ${shared.total.toLocaleString('fr-FR')} €${others > 0 ? ' (déjà versé sur le PEA déduit)' : ''}`;
      }
      const left = Math.max(0, amount - used);
      ceiling = { amount, used, left, pct: amount > 0 ? Math.min(100, used / amount * 100) : 100, over: used > amount + 0.005, sharedNote, basis: rule.basis };
    }
  }
  return { short: rule.short, note: rule.note || '', milestone, ceiling };
}

// Place restante sous un plafond d'APPORTS (PEA, PEA-PME) : seuls les apports comptent, un retrait ne libère pas de place.
// Plafond commun PEA + PEA-PME : les apports des deux plans réduisent la place de chacun.
// → { short, ceiling, used, left, shared } (shared = total commun s'il est le plus restrictif) | null si le compte n'a pas ce plafond
function envelopeDepositRoom(acc: TaxAccount | null | undefined, accounts?: readonly TaxAccount[], conv: ConvertFlowAmount = v => v) {
  const rule = acc && TAX_ENVELOPES[acc.type];
  if (!acc || !rule || rule.basis !== 'deposits' || !rule.ceiling) return null;
  const usedOf = (a: TaxAccount) => { const r = TAX_ENVELOPES[a.type]; return r && r.basis === 'deposits' ? (_teUsed(a, r, conv) || 0) : 0; };
  const used = usedOf(acc);
  let left = _teCeiling(acc, rule.ceiling) - used, shared: number | null = null;
  Object.entries(TAX_ENVELOPES).forEach(([type, r]) => {
    if (!r.shared) return;
    const group = [type, ...r.shared.with];
    if (!group.includes(acc.type)) return;
    const all = used + (accounts || []).filter(a => a && a.id !== acc.id && group.includes(a.type)).reduce((s, a) => s + usedOf(a), 0);
    if (r.shared.total - all < left) { left = r.shared.total - all; shared = r.shared.total; }
  });
  return { short: rule.short, ceiling: rule.ceiling, used, left: Math.max(0, left), shared };
}
const _teFmt = (v: number) => (Math.round(Math.max(0, v) * 100) / 100).toLocaleString('fr-FR', { maximumFractionDigits: 2 }) + ' €';
// Message si un apport de `amount` (devise appli) dépasse le plafond d'apports ; '' sinon
function envelopeDepositError(acc: TaxAccount | null | undefined, amount: number, accounts?: readonly TaxAccount[], conv: ConvertFlowAmount = v => v) {
  if (!(amount > 0)) return '';
  const r = envelopeDepositRoom(acc, accounts, conv);
  if (!r || amount <= r.left + 0.005) return '';
  const cap = r.shared ? `plafond commun PEA + PEA-PME (${_teFmt(r.shared)})` : `plafond ${r.short} (${_teFmt(r.ceiling)} d'apports)`;
  return `Apport refusé : ${cap}. Seuls les apports comptent, un retrait ne libère pas de place. Il reste ${_teFmt(r.left)} à verser.`;
}

// Jalon fiscal proche (≤ days jours) : pour le bloc « À surveiller » de l'accueil → [{ acc, info }]
function taxMilestonesSoon<T extends TaxAccount>(accounts: readonly T[] | undefined, ctx: TaxEnvelopeContext, days = 90) {
  return (accounts || []).map(acc => ({ acc, info: taxEnvelopeInfo(acc, { ...ctx, accounts }) }))
    .filter(x => x.info && x.info.milestone && !x.info.milestone.reached && x.info.milestone.daysLeft != null && x.info.milestone.daysLeft <= days);
}

// Plafonds et seuils fixés en euros (PEA, livrets…) : montants convertis en EUR quelle que soit la devise de
// l'appli (EUR, USD, CHF), puis affichés en euros. Dépendent, À L'APPEL seulement, de S, toRefCcy, masked, maskedNative.
function envConvEur(v: number, ccy: string) { const eur = toRefCcy(1, 'EUR'); return eur > 0 ? toRefCcy(v, ccy) / eur : toRefCcy(v, ccy); }
function maskedEur(v: number) { return (S.currency || 'EUR') === 'EUR' ? masked(v) : maskedNative(v, 'EUR'); }
