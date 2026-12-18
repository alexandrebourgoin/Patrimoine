// Indépendance financière : capital visé et date d'arrivée d'après la projection de la Synthèse — fonctions PURES.
//
// Capital visé = dépenses annuelles ÷ taux de retrait (repère des 4 % : on retire chaque année 4 % du capital de départ,
// ce qui revient à viser 25 fois ses dépenses annuelles). Le repère vient d'études sur les marchés américains : un ordre de
// grandeur, pas une garantie.
// Date d'arrivée (retour de Julien, 12/12) : la section ne refait pas ses propres hypothèses, elle lit la projection
// « Projection et objectifs » (js/features/dca-calc.ts) : même patrimoine de départ, même investissement programmé, mêmes
// rendements (liquidités, autres actifs ; prudent / central / optimiste = −3 / 0 / +3 points). L'appelant fournit
// project(mois, écart) = capital projeté au bout de « mois » avec l'écart de rendement des autres actifs.
// Réglages enregistrés par mode (démo / réel) sous patrimoine-fire-<mode>, donc sauvegardés : dépenses du mois, taux de retrait.

interface FireSettings { spending?: number | null; rate?: number }
type FireProject = (months: number, delta: number) => number;

const STORE_FIRE_PREFIX = 'patrimoine-fire-';
const FIRE_RATES = [3, 3.5, 4];               // taux de retrait proposés (%)
const FIRE_SCENARIOS = [['prudent', -3], ['central', 0], ['optimistic', 3]] as const;   // comme le tableau de la projection
const FIRE_MAX_YEARS = 60;

function fireTarget(monthlySpending: number, ratePct = 4) {
  return monthlySpending > 0 && ratePct > 0 ? monthlySpending * 12 / (ratePct / 100) : null;
}

// Premier mois où la projection atteint le capital visé : 0 si déjà atteint, null au-delà de 60 ans (ou projection illisible).
function fireMonths(target: number, project: FireProject, delta: number) {
  try {
    if (project(0, delta) >= target) return 0;
    for (let m = 1; m <= FIRE_MAX_YEARS * 12; m++) if (project(m, delta) >= target) return m;
  } catch (e) { /* hypothèses hors limites : pas de date */ }
  return null;
}
// Mois et année d'arrivée à partir d'aujourd'hui (AAAA-MM-JJ)
function fireWhen(months: number | null, today: string) {
  if (months == null) return null;
  const y = +today.slice(0, 4), m0 = +today.slice(5, 7) - 1 + months;
  return { months, years: months / 12, year: y + Math.floor(m0 / 12), month: (m0 % 12) + 1 };
}

// Tout le calcul de la section. current = patrimoine financier de la projection ; project : voir plus haut (null : pas de date).
// → null si les dépenses ne sont pas renseignées.
function firePlan(current: number, set: FireSettings, today: string, project: FireProject | null = null) {
  const rate = FIRE_RATES.includes(Number(set.rate)) ? Number(set.rate) : 4;
  const target = fireTarget(Number(set.spending) || 0, rate);
  if (!target) return null;
  const reach = project ? Object.fromEntries(FIRE_SCENARIOS.map(([k, d]) => [k, fireWhen(fireMonths(target, project, d), today)])) as
    Record<'prudent' | 'central' | 'optimistic', ReturnType<typeof fireWhen>> : null;
  return { rate, target, current, progress: Math.max(0, Math.min(1, current / target)), reached: current >= target, reach };
}

// Saisie : dépenses ≥ 0 (vide = non renseigné) → { settings } ou { error }
function fireInput(raw: { spending?: unknown; rate?: unknown }): { settings?: FireSettings; error?: string } {
  const s = String(raw.spending ?? '').replace(/[\s  ']/g, '').replace(',', '.');
  const spending = s === '' ? null : Number(s);
  if (spending != null && !(Number.isFinite(spending) && spending >= 0)) return { error: 'Dépenses du mois : montant illisible' };
  const rate = Number(raw.rate);
  return { settings: { spending, rate: FIRE_RATES.includes(rate) ? rate : 4 } };
}

// Stockage injecté (localStorage ou faux stockage des tests). Données illisibles : réglages vides, jamais d'exception.
// Seuls les réglages de cette section sont lus (une ancienne « épargne du mois » saisie ici est ignorée).
function fireRead(storage: Pick<Storage, 'getItem'>, mode: 'demo' | 'real'): FireSettings {
  try {
    const o = JSON.parse(storage.getItem(STORE_FIRE_PREFIX + mode) || '{}');
    if (!o || typeof o !== 'object' || Array.isArray(o)) return {};
    return { ...(o.spending != null ? { spending: o.spending } : {}), ...(o.rate != null ? { rate: o.rate } : {}) };
  } catch (e) { return {}; }
}
function fireSave(storage: Pick<Storage, 'setItem'>, mode: 'demo' | 'real', set: FireSettings) {
  storage.setItem(STORE_FIRE_PREFIX + mode, JSON.stringify(set));
}
