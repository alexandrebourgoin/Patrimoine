// Règles de l'écran d'un compte selon son TYPE : libellé du bouton de mouvements, titre de la liste, cartes du haut,
// disponibilité de l'épargne, transmission (assurance-vie), fiscalité des gains, versements de l'année (PER).
// Fonctions PURES (aucun accès à S ni au DOM). Affichage : js/screens/account-details.ts.
// Règles vérifiées le 15/12/2026 :
//   - PFU 31,4 % depuis le 1er janvier 2026 (12,8 % d'impôt + 18,6 % de prélèvements sociaux), assurance-vie à 17,2 % (LFSS 2026, economie.gouv.fr) ;
//   - assurance-vie : 152 500 € par bénéficiaire pour les versements avant 70 ans (CGI art. 990 I), 30 500 € au total après 70 ans (art. 757 B) ;
//   - pilier 3a : retrait au plus tôt 5 ans avant l'âge de référence AVS (65 ans), exceptions légales (OPP 3) ;
//   - PER : bloqué jusqu'à la retraite, déblocage anticipé (résidence principale, accidents de la vie) ;
//   - PEE : 5 ans, PERCO : retraite, avec cas de déblocage anticipé ; PEL 61 200 €, CEL 15 300 €.
// Clés : libellés EXACTS de ACCOUNT_TYPES (js/features/account-rules.ts) ; une faute de frappe est détectée par accTypeScreenProblems().

// Champ propre à cet écran : plafond PER de l'année, saisi par l'utilisateur (avis d'impôt) → { '2026': 4500 }
interface AppAccount { perCaps?: Record<string, number> }

interface AccTypeScreenRule {
  move?: string;                 // libellé du bouton de mouvements
  list?: string;                 // titre de la liste des positions
  split?: 'av';                  // cartes Fonds euros / Unités de compte au lieu de Titres / Liquidités
  availability?: { title: string; text: string; age?: number };
  tax?: string;                  // fiscalité des gains (comptes sans enveloppe)
  transmission?: boolean;        // assurance-vie : versements avant / après 70 ans
  yearDeposits?: 'per';          // versements de l'année, plafond saisi
}

const ACC_TYPE_SCREEN: Record<string, AccTypeScreenRule> = {
  "Compte-Titres Ordinaire": {
    tax: 'Dividendes et plus-values imposés au prélèvement forfaitaire unique de 31,4 % (12,8 % d\'impôt + 18,6 % de prélèvements sociaux), ou au barème de l\'impôt sur option. Les moins-values s\'imputent sur les plus-values des 10 années suivantes.',
  },
  "Plan d'Épargne en Actions (PEA)": {},
  "PEA-PME": {},
  "Crypto / Exchange": {
    tax: 'Plus-values de cession (vente contre des euros, achat d\'un bien) imposées à 31,4 % (12,8 % d\'impôt + 18,6 % de prélèvements sociaux). Un échange entre cryptos n\'est pas imposé. Comptes détenus à l\'étranger : à déclarer (formulaire 3916-bis).',
  },
  "Assurance-Vie": { move: 'Versement / Rachat', list: 'Supports', split: 'av', transmission: true },
  "Plan d'Épargne Retraite (PER)": {
    move: 'Versement / Retrait', yearDeposits: 'per',
    availability: { title: 'Bloqué jusqu\'à la retraite', text: 'Déblocage anticipé possible pour l\'achat de la résidence principale et pour certains accidents de la vie (invalidité, décès du conjoint, fin des droits au chômage, surendettement…).' },
  },
  "Épargne salariale (PEE / PERCO)": {
    move: 'Versement / Retrait',
    availability: { title: 'PEE : 5 ans · PERCO : retraite', text: 'Chaque versement sur un PEE est bloqué 5 ans ; un PERCO (ou PER collectif) jusqu\'à la retraite. Déblocage anticipé possible : mariage ou PACS, naissance d\'un 3e enfant, achat de la résidence principale, fin du contrat de travail, invalidité…' },
  },
  "Pilier 3a": {
    move: 'Versement / Retrait',
    availability: { title: 'Bloqué jusqu\'à 60 ans', age: 60, text: 'Retrait au plus tôt 5 ans avant l\'âge de référence AVS (65 ans), au plus tard 5 ans après en continuant de travailler. Avant : achat de la résidence principale, départ définitif de Suisse, début d\'une activité indépendante, invalidité.' },
  },
  "Compte courant": { move: 'Dépôt / Retrait' },
  "Compte épargne Suisse": {},
  "Livret A": {}, "LDDS": {}, "LEP": {}, "Livret Jeune": {},
  "PEL / CEL": {
    availability: { title: 'PEL : un retrait le clôture', text: 'PEL : plafond de 61 200 €, au moins 540 € versés par an ; tout retrait clôture le plan. CEL : plafond de 15 300 €, retraits libres. Intérêts imposés comme les autres revenus de placement (PEL ouverts depuis 2018).' },
  },
};
// Plafonds de transmission de l'assurance-vie (CGI 990 I et 757 B)
const AV_BEFORE_70 = 152500, AV_AFTER_70 = 30500;

function accTypeScreenRule(type?: string | null): AccTypeScreenRule { return ACC_TYPE_SCREEN[type || ''] || {}; }
function accMoveLabel(type?: string | null, savings = false) { return accTypeScreenRule(type).move || (savings ? 'Versement / Retrait / Intérêts' : 'Apport / Retrait'); }
function accHoldingsTitle(type?: string | null) { return accTypeScreenRule(type).list || 'Portefeuille'; }

// Disponibilité : texte fixe, et pour le 3a l'année de disponibilité si l'année de naissance est connue
function accAvailability(type: string | null | undefined, birthYear?: number | null) {
  const a = accTypeScreenRule(type).availability;
  if (!a) return null;
  const by = Number(birthYear);
  const from = a.age && Number.isInteger(by) && by > 1900 ? by + a.age : null;
  return { title: a.title, text: a.text, from };
}

// Transmission d'une assurance-vie : versements avant / après 70 ans (année de naissance requise ; à défaut, total seul)
// conv(v, ccy) : montant d'un versement dans la devise de l'appli. → { before70, after70, known, limitBefore, limitAfter } | null
function accTransmission(acc: AccountWithCashFlows & { type?: string }, birthYear?: number | null, conv: ConvertFlowAmount = v => v) {
  if (!acc || !accTypeScreenRule(acc.type).transmission) return null;
  const by = Number(birthYear), known = Number.isInteger(by) && by > 1900;
  const limit = known ? `${by + 70}-01-01` : null;   // année seule : prudent, un versement de l'année des 70 ans compte après
  let before70 = 0, after70 = 0;
  for (const f of accFlows(acc, conv)) {
    if (!(f.amt > 0)) continue;
    if (!limit || f.date < limit) before70 += f.amt; else after70 += f.amt;
  }
  return { before70, after70, known, limitBefore: AV_BEFORE_70, limitAfter: AV_AFTER_70 };
}

// Versements de l'année (devise appli) et plafond saisi pour cette année
function accYearDeposits(acc: AccountWithCashFlows & { perCaps?: Record<string, number> }, year: number, conv: ConvertFlowAmount = v => v) {
  const y = String(year);
  const paid = accFlows(acc, conv).filter(f => f.amt > 0 && f.date.slice(0, 4) === y).reduce((s, f) => s + f.amt, 0);
  const cap = acc.perCaps && Number(acc.perCaps[y]) > 0 ? Number(acc.perCaps[y]) : null;
  return { year, paid, cap, left: cap == null ? null : Math.max(0, cap - paid), pct: cap ? Math.min(100, paid / cap * 100) : 0, over: cap != null && paid > cap + 0.005 };
}

// Répartition d'une assurance-vie : fonds euros (capital garanti) / unités de compte. hv(h) : valeur d'une position (devise appli)
function accSplitAV<H>(holdings: readonly H[] | undefined, isEuro: (h: H) => boolean, hv: (h: H) => number) {
  let euro = 0, uc = 0;
  for (const h of holdings || []) { const v = hv(h) || 0; if (isEuro(h)) euro += v; else uc += v; }
  const tot = euro + uc;
  return { euro, uc, euroPct: tot > 0 ? euro / tot * 100 : 0, ucPct: tot > 0 ? uc / tot * 100 : 0 };
}

// Clés de la table absentes de la liste des types (faute de frappe) → [] si tout va bien
function accTypeScreenProblems(types: readonly string[]) { return Object.keys(ACC_TYPE_SCREEN).filter(k => !types.includes(k)); }
