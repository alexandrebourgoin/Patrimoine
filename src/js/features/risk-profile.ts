// Profil investisseur → allocation cible conseillée, règles de base et pyramide du patrimoine.
// Fonctions pures (sans DOM ni S) : testées dans tests/features/risk-profile.test.js. Écrans : js/screens/profile.ts.
// Le profil est enregistré dans S.user.risk (sauvegardé avec les comptes) ; l'allocation cible dans S.targets.

// Réponses du questionnaire. horizon / reaction / loss : indice de l'option choisie (0 = la plus prudente).
interface RiskAnswers {
  birthYear: number;
  horizon: number;      // 0 : moins de 2 ans · 1 : 2 à 5 ans · 2 : 5 à 10 ans · 3 : plus de 10 ans
  reaction: number;     // −20 % en un mois → 0 : je vends tout · 1 : une partie · 2 : j'attends · 3 : j'en rachète
  loss: number;         // perte acceptée sur un an → 0 : aucune ou −5 % · 1 : −10 % · 2 : −20 % · 3 : plus de −30 %
  spending?: number;    // dépenses du mois (devise de l'appli), pour l'épargne de précaution ; facultatif
}
interface RiskProfileRecord extends RiskAnswers { id: RiskProfileId; at: string }
type RiskProfileId = 'prudent' | 'equilibre' | 'dynamique' | 'offensif';

// Part d'actifs risqués (actions, ETF, crypto) de chaque profil, et part de crypto qu'elle contient au plus
const RISK_PROFILES: readonly { id: RiskProfileId; label: string; risky: number; crypto: number; text: string }[] = [
  { id: 'prudent',   label: 'Prudent',   risky: 25, crypto: 0, text: "Vous privilégiez la sécurité : peu de baisses, un rendement modeste." },
  { id: 'equilibre', label: 'Équilibré', risky: 50, crypto: 3, text: "Vous acceptez des baisses passagères pour viser mieux que le livret." },
  { id: 'dynamique', label: 'Dynamique', risky: 70, crypto: 5, text: "Vous visez la croissance à long terme et vous supportez des baisses marquées." },
  { id: 'offensif',  label: 'Offensif',  risky: 85, crypto: 8, text: "Vous cherchez le rendement maximal et acceptez de fortes variations." },
];

// Questions à choix (le libellé sert à l'écran ; l'indice est la réponse enregistrée)
const RISK_QUESTIONS: readonly { key: 'horizon' | 'reaction' | 'loss'; title: string; options: readonly [string, string][] }[] = [
  { key: 'horizon', title: "Dans combien de temps pourriez-vous avoir besoin de cet argent ?", options: [
    ['Moins de 2 ans', 'Un projet proche : achat, travaux…'], ['2 à 5 ans', 'À moyen terme'], ['5 à 10 ans', 'Pas avant plusieurs années'], ['Plus de 10 ans', 'Retraite, transmission…']] },
  { key: 'reaction', title: 'Vos placements perdent 20 % en un mois. Que faites-vous ?', options: [
    ['Je vends tout', 'Je ne supporte pas de voir mon argent baisser'], ['Je vends une partie', 'Pour limiter la casse'], ["J'attends", 'Ça remontera, je ne touche à rien'], ["J'en rachète", "C'est une occasion d'acheter moins cher"]] },
  { key: 'loss', title: 'Sur une année, quelle baisse êtes-vous prêt à accepter ?', options: [
    ['5 % au plus', 'Je veux surtout ne pas perdre'], ['Jusqu\'à 10 %', 'Une petite baisse, pas plus'], ['Jusqu\'à 20 %', 'Si le potentiel est là'], ['Plus de 30 %', 'Je vise le long terme, les baisses ne me font pas peur']] },
];

const _round5 = (x: number) => Math.round(x / 5) * 5;

// Âge à la date « today » (AAAA-MM-JJ), à partir de l'année de naissance (à un an près, suffisant ici)
function riskAge(birthYear: number, today: string) { return Number(today.slice(0, 4)) - birthYear; }
// Plafond d'actifs risqués selon l'âge : règle « 110 − âge », arrondie à 5, jamais moins de 20 %
function riskAgeCap(age: number) { return Math.max(20, _round5(110 - age)); }
// Contrôle des réponses → message d'erreur ou ''
function riskAnswersError(a: Partial<RiskAnswers>, today: string) {
  const y = Number(today.slice(0, 4));
  if (!Number.isInteger(a.birthYear) || a.birthYear! < y - 110 || a.birthYear! > y - 15) return 'Indiquez votre année de naissance (4 chiffres)';
  for (const q of RISK_QUESTIONS) if (!Number.isInteger(a[q.key]) || a[q.key]! < 0 || a[q.key]! > 3) return 'Répondez à chaque question';
  if (a.spending != null && !(Number.isFinite(a.spending) && a.spending >= 0)) return 'Les dépenses du mois doivent être un montant positif';
  return '';
}

// Profil : score = horizon + réaction + perte acceptée (0 à 9) → 0-2 Prudent, 3-4 Équilibré, 5-7 Dynamique, 8-9 Offensif.
// Puis deux garde-fous : horizon < 2 ans → Prudent ; part risquée plafonnée par l'âge (on descend au profil qui tient sous le plafond).
// → { profile, scored (profil des réponses seules), cap, age, reason: 'age' | 'horizon' | '' }
function riskProfileResult(a: RiskAnswers, today: string) {
  const score = a.horizon + a.reaction + a.loss;
  const idx = score <= 2 ? 0 : score <= 4 ? 1 : score <= 7 ? 2 : 3;
  const scored = RISK_PROFILES[idx];
  const age = riskAge(a.birthYear, today), cap = riskAgeCap(age);
  let profile = scored, reason: '' | 'age' | 'horizon' = '';
  if (a.horizon === 0 && idx > 0) { profile = RISK_PROFILES[0]; reason = 'horizon'; }
  else if (scored.risky > cap) {
    profile = [...RISK_PROFILES].reverse().find(p => p.risky <= cap) || RISK_PROFILES[0];
    if (profile !== scored) reason = 'age';
  }
  return { profile, scored, cap, age, reason };
}
function riskProfileById(id: string | undefined) { return RISK_PROFILES.find(p => p.id === id) || null; }
// Profil enregistré que l'âge a fait baisser depuis (le plafond « 110 − âge » descend chaque année) : { from, to }, sinon null.
// Les réponses ne changent pas ; seul l'âge le peut, et toujours vers moins de risque (12/12, demande de Julien).
function riskProfileDrift(r: RiskProfileRecord | null | undefined, today: string) {
  const from = r && riskProfileById(r.id);
  if (!r || !from || !Number.isInteger(r.birthYear)) return null;
  const to = riskProfileResult(r, today).profile;
  return to.risky < from.risky ? { from, to } : null;
}

// Allocation cible conseillée d'un profil, aux clés de S.targets (Cash, Fonds euros, Obligation, ETF, Action, Crypto ; total 100).
// Défensif (100 − risqué) : 10 % de liquidités (5 % s'il reste peu), puis 60 % fonds euros / 40 % obligations.
// Risqué : la crypto du profil, puis 75 % ETF (diversifiés) et le reste en actions en direct.
function riskAllocation(id: RiskProfileId): Record<string, number> {
  const p = riskProfileById(id) || RISK_PROFILES[1];
  const def = 100 - p.risky, cash = def >= 30 ? 10 : 5, rest = def - cash;
  const fe = _round5(rest * 0.6), etf = _round5((p.risky - p.crypto) * 0.75);
  return { Cash: cash, 'Fonds euros': fe, Obligation: rest - fe, ETF: etf, Action: p.risky - p.crypto - etf, Crypto: p.crypto };
}
const RISK_KEYS = ['Cash', 'Fonds euros', 'Obligation', 'ETF', 'Action', 'Crypto'] as const;
// L'allocation cible enregistrée est-elle exactement celle conseillée pour ce profil ?
function riskIsSuggested(targets: Record<string, number | boolean> | undefined, id: RiskProfileId) {
  if (!targets || targets.immo) return false;
  const s = riskAllocation(id);
  return RISK_KEYS.every(k => (+(targets[k] || 0)) === s[k]) && !(+(targets.Immobilier || 0));
}
// Part d'actifs risqués d'une allocation cible (clés de S.targets)
function riskTargetRisky(targets: Record<string, number | boolean> | undefined) {
  const t = targets || {};
  return (+(t.Action || 0)) + (+(t.ETF || 0)) + (+(t.Crypto || 0));
}

// Part d'actifs risqués du patrimoine financier (byAsset d'analysisData, immobilier exclu) → % ou null si rien
function riskCurrentRisky(byAsset: Record<string, number>) {
  let base = 0, risky = 0;
  for (const [k, v] of Object.entries(byAsset)) {
    if (!(v > 0) || k === 'Immobilier') continue;
    base += v;
    if (k === 'Actions' || k === 'ETF / Fonds' || k === 'Crypto') risky += v;
  }
  return base > 0 ? risky / base * 100 : null;
}

// ── Pyramide du patrimoine ──
// Sécurité : liquidités (comptes courants, livrets, cash des comptes) · Stabilité : fonds euros, obligations, résidence principale
// et secondaire (nettes des crédits) · Croissance : actions, ETF, biens locatifs (nets), SCPI, autres · Spéculation : crypto.
// props : [{ kind, net }] des biens (ma part, crédits déduits). Un bien dont les crédits dépassent la valeur compte pour 0.
interface RiskPyramidLevel { key: string; label: string; desc: string; value: number; pct: number }
function riskPyramid(byAsset: Record<string, number>, props: readonly { kind?: string; net: number }[]) {
  const v = (k: string) => Math.max(0, byAsset[k] || 0);
  const propNet = props.reduce((s, p) => s + p.net, 0);
  const home = props.filter(p => p.kind !== 'rental').reduce((s, p) => s + Math.max(0, p.net), 0);
  const rental = props.filter(p => p.kind === 'rental').reduce((s, p) => s + Math.max(0, p.net), 0);
  const scpi = Math.max(0, (byAsset.Immobilier || 0) - propNet);   // byAsset.Immobilier = SCPI des comptes + biens nets
  const known = ['Cash', 'Fonds euros', 'Obligations', 'Actions', 'ETF / Fonds', 'Crypto', 'Immobilier'];
  const others = Object.entries(byAsset).filter(([k, x]) => !known.includes(k) && x > 0).reduce((s, [, x]) => s + x, 0);
  const levels: RiskPyramidLevel[] = [
    { key: 'spec', label: 'Spéculation', desc: 'Crypto', value: v('Crypto'), pct: 0 },
    { key: 'growth', label: 'Croissance', desc: 'Actions, ETF, immobilier locatif, SCPI', value: v('Actions') + v('ETF / Fonds') + rental + scpi + others, pct: 0 },
    { key: 'stable', label: 'Stabilité', desc: 'Fonds euros, obligations, résidence principale', value: v('Fonds euros') + v('Obligations') + home, pct: 0 },
    { key: 'safe', label: 'Sécurité', desc: 'Épargne de précaution : livrets, comptes courants', value: v('Cash'), pct: 0 },
  ];
  const tot = levels.reduce((s, l) => s + l.value, 0);
  levels.forEach(l => { l.pct = tot > 0 ? l.value / tot * 100 : 0; });
  return { levels, total: tot };
}

// ── Règles de base ── → [{ key, ok: true | false | null (pas assez d'infos), title, text }]
// liquid : liquidités disponibles tout de suite ; positions : [{ name, value, diversified }] (ma part, titres seulement)
function riskRules(o: { byAsset: Record<string, number>; liquid: number; spending?: number; horizon?: number; positions: readonly { name: string; value: number; diversified: boolean }[] }) {
  const out: { key: string; ok: boolean | null; title: string; text: string }[] = [];
  const fmt0 = (x: number) => new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 }).format(x);
  // 1. Épargne de précaution : 3 à 6 mois de dépenses
  if (o.spending && o.spending > 0) {
    const months = o.liquid / o.spending;
    const ok = months >= 3;
    out.push({ key: 'reserve', ok, title: `Épargne de précaution : ${months.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} mois de dépenses`,
      text: ok ? 'Vous avez de quoi faire face à un imprévu : 3 à 6 mois de dépenses disponibles tout de suite.'
        : `Gardez 3 à 6 mois de dépenses disponibles tout de suite (livrets, compte courant). Il en manque environ ${fmt0(o.spending * 3 - o.liquid)}.` });
  } else out.push({ key: 'reserve', ok: null, title: 'Épargne de précaution', text: 'Gardez 3 à 6 mois de dépenses disponibles tout de suite. Indiquez vos dépenses du mois dans votre profil pour le vérifier.' });
  // 2. Spéculatif ≤ 10 % du patrimoine
  const gross = Object.values(o.byAsset).reduce((s, x) => s + Math.max(0, x), 0);
  const spec = gross > 0 ? Math.max(0, o.byAsset.Crypto || 0) / gross * 100 : 0;
  out.push({ key: 'spec', ok: spec <= 10, title: `Spéculatif : ${spec.toFixed(0)} % du patrimoine`,
    text: spec <= 10 ? 'Les actifs très risqués (crypto) restent une petite part : une forte baisse ne mettrait pas votre patrimoine en danger.'
      : 'Au-delà de 5 à 10 %, une forte baisse de la crypto pèserait lourd sur votre patrimoine.' });
  // 3. Pas de ligne trop lourde : aucun titre non diversifié au-delà de 15 % des placements
  const inv = o.positions.reduce((s, p) => s + Math.max(0, p.value), 0);
  const top = o.positions.filter(p => !p.diversified).sort((a, b) => b.value - a.value)[0];
  const share = top && inv > 0 ? top.value / inv * 100 : 0;
  out.push({ key: 'concentration', ok: share <= 15,
    title: top ? `Ligne la plus lourde : ${top.name} (${share.toFixed(0)} %)` : 'Pas de ligne trop lourde',
    text: share <= 15 ? "Aucun titre isolé ne pèse plus de 15 % de vos placements (les ETF et fonds, déjà diversifiés, ne comptent pas)."
      : "Une seule entreprise au-delà de 15 % de vos placements : si elle chute, tout votre portefeuille le sent." });
  // 4. Argent utile sous 2 ans : pas d'actions
  const risky = riskCurrentRisky(o.byAsset);
  if (o.horizon === 0) out.push({ key: 'horizon', ok: risky == null || risky <= 25, title: "Argent utile d'ici 2 ans",
    text: risky != null && risky > 25 ? `${risky.toFixed(0)} % de vos placements sont risqués alors que vous en avez besoin bientôt : une baisse au mauvais moment serait subie.` : 'Vos placements restent prudents, cohérents avec un besoin proche.' });
  else out.push({ key: 'horizon', ok: true, title: 'Placer pour le long terme', text: "L'argent dont vous avez besoin dans moins de 2 ans reste à l'abri (livret, fonds euros), pas en actions." });
  return out;
}
