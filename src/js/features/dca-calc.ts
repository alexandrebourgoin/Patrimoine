// DCA : calculs et validations, fonctions PURES (DCA, comptes, date du jour et tables de titres sont passés en paramètres ;
// aucun accès à S, au DOM, au stockage ni à l'horloge). Chargé avant dca.ts (stockage + écrans) et dca-isin.ts (ISIN en ligne).
//
// Données (v2, plusieurs DCA en parallèle) : { v:2, programs:[…], goals:[…], projection? }
// DCA (« programme ») : { id, name, freq:'week'|'2weeks'|'month'|'quarter', day, from:'AAAA-MM-JJ', until?, pauses?:[{from,to?}],
//   mode:'amt'|'pct', budget? (mode %), lines:[{ ticker, name, accId, amount, pct?, type?, currency?, country?, sector?,
//   yahooSymbol?, isin?, resolved? }], done:{ 'AAAA-MM-JJ': { status:'done'|'skipped', amount?, at, buys? } },
//   trackFrom? (échéances suivies à partir de cette date), legacy?:{ count, amount } (reprise de l'ancien plan unique) }
// day : jour du mois (1-31, ramené à la fin des mois courts) pour 'month' et 'quarter' ; jour de la semaine (1 = lundi … 7 = dimanche)
// pour 'week' et '2weeks'. amount : montant par échéance, dans la devise de l'appli.
// v1 (un seul plan, historique de stratégies { from, budget, day, lines:[{ticker, weight %}] }) est migré par dcaMigrate.

// ═══════════════════════════════════════════════
// DATES (jours locaux, au format AAAA-MM-JJ)
// ═══════════════════════════════════════════════
type DcaFrequency = keyof typeof DCA_FREQS;
interface DcaSecurity extends DcaIsinLine {
  type?: string;
  country?: string;
  sector?: string;
  price?: number | null;
}
interface DcaLine extends DcaSecurity {
  accId: string;
  amount: number;
  pct?: number;
}
interface DcaBuy {
  accId: string;
  ticker: string;
  qty: number;
  price: number;
  currency: string;
  fee?: number;   // frais de l'achat, dans la devise du titre (15/12/2026)
}
interface DcaResult {
  status: 'done' | 'skipped';
  amount?: number;   // frais compris
  at: number;
  date?: string;   // date d'exécution quand elle diffère de l'échéance (15/12/2026)
  buys?: DcaBuy[];
}
// Frais par achat d'un programme : tarification du compte (par défaut, rien d'enregistré), montant fixe ou % du montant acheté
interface DcaFees { mode: 'account' | 'fixed' | 'pct'; value?: number }
interface DcaProgram {
  id: string;
  name: string;
  freq: DcaFrequency;
  day: number;
  from: string;
  until?: string;
  pauses?: { from: string; to?: string }[];
  mode?: 'amt' | 'pct';
  budget?: number;
  lines: DcaLine[];
  done?: Record<string, DcaResult>;
  trackFrom?: string;
  legacy?: { count: number; amount: number };
  fees?: DcaFees;
}
interface DcaGoal {
  id: string;
  name: string;
  target: number;
  date: string;
  start?: number;
  rate?: number;
}
interface DcaProjection { rl: number; rr: number }
interface DcaState {
  v: 2;
  programs: DcaProgram[];
  goals: DcaGoal[];
  projection?: DcaProjection;
}
interface DcaLegacyPlan {
  from: string;
  day: number;
  budget: number;
  lines: (DcaIsinLine & { weight: number })[];
}
interface DcaLegacyState {
  v?: 1;
  plans?: DcaLegacyPlan[];
  goals?: DcaGoal[];
  projection?: DcaProjection;
}

function dcaYmd(d: Date) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
function dcaParseYmd(s: string) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }
// Vrai seulement pour une date réelle (le 31 février est refusé)
function dcaValidYmd(s: string) { return /^\d{4}-\d{2}-\d{2}$/.test(s || '') && dcaYmd(dcaParseYmd(s)) === s; }

// ═══════════════════════════════════════════════
// FRÉQUENCES ET ÉCHÉANCES
// ═══════════════════════════════════════════════
const DCA_FREQS = {
  week:    { label: 'Chaque semaine',      short: 'Semaine',    perMonth: 52 / 12 },
  '2weeks':{ label: 'Toutes les 2 semaines', short: '2 semaines', perMonth: 26 / 12 },
  month:   { label: 'Chaque mois',         short: 'Mois',       perMonth: 1 },
  quarter: { label: 'Chaque trimestre',    short: 'Trimestre',  perMonth: 1 / 3 },
};
const DCA_WEEKDAYS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];
const _dcaWeekly = (f: DcaFrequency) => f === 'week' || f === '2weeks';
function _dcaAddDays(ymd: string, n: number) { const d = dcaParseYmd(ymd); d.setDate(d.getDate() + n); return dcaYmd(d); }
// Date de l'échéance du mois (y, m) : jour ramené à la fin des mois courts
function _dcaMonthDay(y: number, m: number, day: number) { return dcaYmd(new Date(y, m, Math.min(day, new Date(y, m + 1, 0).getDate()))); }
// Libellé de la fréquence : « Chaque mois · le 5 », « Chaque lundi », « Toutes les 2 semaines · mardi »
function dcaFreqLabel(p: DcaProgram) {
  if (p.freq === 'week') return `Chaque ${DCA_WEEKDAYS[p.day - 1]}`;
  if (p.freq === '2weeks') return `Toutes les 2 semaines · ${DCA_WEEKDAYS[p.day - 1]}`;
  return `${DCA_FREQS[p.freq].label} · le ${p.day}`;
}
// En pause à cette date ?
function dcaPausedAt(p: DcaProgram, ymd: string) { return (p.pauses || []).some(x => x.from <= ymd && (!x.to || ymd < x.to)); }
// Échéances du DCA entre `fromYmd` et `untilYmd` (inclus) : à partir de sa date de début, jusqu'à sa date de fin, hors pauses.
// Mensuel / trimestriel : le jour du mois à partir du mois de début (tous les 3 mois pour le trimestre) ;
// hebdomadaire : le jour de la semaine, à partir du premier qui suit la date de début (tous les 14 jours pour « 2 semaines »).
function dcaDueDates(p: DcaProgram, fromYmd: string, untilYmd: string) {
  const out: string[] = [];
  if (!p || !dcaValidYmd(p.from)) return out;
  const end = p.until && p.until < untilYmd ? p.until : untilYmd;
  if (end < p.from) return out;
  const keep = (d: string) => { if (d >= p.from && d >= fromYmd && d <= end && !dcaPausedAt(p, d)) out.push(d); };
  if (_dcaWeekly(p.freq)) {
    const step = p.freq === 'week' ? 7 : 14;
    const start = dcaParseYmd(p.from), wd = (start.getDay() + 6) % 7 + 1;   // 1 = lundi
    let d = _dcaAddDays(p.from, (p.day - wd + 7) % 7);
    if (d < fromYmd) d = _dcaAddDays(d, Math.floor((dcaParseYmd(fromYmd).getTime() - dcaParseYmd(d).getTime()) / 864e5 / step) * step);
    for (let i = 0; d <= end && i < 2000; i++, d = _dcaAddDays(d, step)) keep(d);
    return out;
  }
  const step = p.freq === 'quarter' ? 3 : 1, f = dcaParseYmd(p.from);
  for (let y = f.getFullYear(), m = f.getMonth(), i = 0; i < 2000; i++, m += step) {
    const d = _dcaMonthDay(y, m, p.day);
    if (d > end) break;
    keep(d);
  }
  return out;
}
// Montant d'une échéance (somme des lignes)
function dcaProgramAmount(p: DcaProgram) { return Math.round((p.lines || []).reduce((s, l) => s + (+l.amount || 0), 0) * 100) / 100; }
// État à une date : 'ended' (date de fin passée), 'paused', 'active'
function dcaStatus(p: DcaProgram, today: string) {
  if (p.until && p.until < today) return 'ended';
  return dcaPausedAt(p, today) ? 'paused' : 'active';
}
// Équivalent mensuel d'un DCA actif ; total des DCA actifs
function dcaMonthly(p: DcaProgram) { return dcaProgramAmount(p) * DCA_FREQS[p.freq].perMonth; }
function dcaMonthlyTotal(programs: readonly DcaProgram[], today: string) {
  return Math.round(programs.filter(p => dcaStatus(p, today) === 'active').reduce((s, p) => s + dcaMonthly(p), 0) * 100) / 100;
}
// Échéances passées (ou du jour) encore à valider : ni faites ni sautées, suivies depuis trackFrom
function dcaPending(p: DcaProgram, today: string) {
  const done = p.done || {};
  return dcaDueDates(p, p.trackFrom || p.from, today).filter(d => !done[d]);
}
// Prochaine échéance après aujourd'hui (null si aucune dans les 400 jours : arrêté, en pause sans fin…)
function dcaNext(p: DcaProgram, today: string) { return dcaDueDates(p, _dcaAddDays(today, 1), _dcaAddDays(today, 400))[0] || null; }
// Investi via ce DCA : échéances faites + reprise de l'ancien plan ; nombre d'échéances faites et sautées
function dcaTotals(p: DcaProgram) {
  const v = Object.values(p.done || {});
  const done = v.filter(x => x.status === 'done');
  return {
    invested: Math.round((done.reduce((s, x) => s + (+(x.amount ?? 0) || 0), 0) + (p.legacy ? p.legacy.amount : 0)) * 100) / 100,
    done: done.length + (p.legacy ? p.legacy.count : 0),
    skipped: v.filter(x => x.status === 'skipped').length,
  };
}
// Quantité proposée pour « C'est fait » : arrondie à l'entier (actions, ETF, fonds), fractionnée à 8 décimales (crypto)
function dcaSuggestQty(amount: number, price: number, crypto: boolean) {
  if (!(amount > 0) || !(price > 0)) return 0;
  const q = amount / price;
  return crypto ? Math.floor(q * 1e8) / 1e8 : Math.round(q);
}

// ═══════════════════════════════════════════════
// RÉPARTITION : pourcentages ↔ montants
// Tous les montants sont calculés en CENTIMES entiers : 3 × 33,33 € sur 100 € (99,99 €) reste un plan valide,
// et la conversion dans un sens puis dans l'autre ne perd jamais un centime.
// ═══════════════════════════════════════════════
function _dcaCheckNumbers(values: readonly number[]) {
  if (!Array.isArray(values) || !values.length || values.some(v => !Number.isFinite(v) || v < 0)) throw new TypeError('Répartition invalide');
}
function _dcaBudgetCents(budget: number) {
  if (!Number.isFinite(budget) || budget <= 0) throw new RangeError('Budget hors limites');
  const cents = Math.round(budget * 100);
  if (!Number.isSafeInteger(cents) || cents <= 0) throw new RangeError('Budget hors limites');
  return cents;
}
// Ramène des valeurs positives à des poids dont la somme vaut exactement 100 (l'arrondi est absorbé par la plus grande part)
function _dcaNormalized(values: readonly number[]) {
  const total = values.reduce((s, v) => s + v, 0);
  if (!Number.isFinite(total) || total <= 0) throw new RangeError('Répartition vide ou hors limites');
  const weights = values.map(v => v / total * 100);
  weights[values.indexOf(Math.max(...values))] += 100 - weights.reduce((s, v) => s + v, 0);
  return weights;
}
// Poids saisis en % : le total doit faire 100 % à un centième près
function dcaNormalizeWeights(weights: readonly number[]) {
  _dcaCheckNumbers(weights);
  if (Math.abs(weights.reduce((s, v) => s + v, 0) - 100) > 0.01 + 1e-10) throw new RangeError('Le total doit faire 100 %');
  return _dcaNormalized(weights);
}
// % → montants (au centime)
function dcaWeightsToAmounts(weights: readonly number[], budget: number) {
  const cents = _dcaBudgetCents(budget);
  _dcaCheckNumbers(weights);
  return weights.map(w => Math.round(cents * w / 100) / 100);
}
// Montants → % : le total doit égaler le budget à un centime près
function dcaAmountsToWeights(amounts: readonly number[], budget: number) {
  const cents = _dcaBudgetCents(budget);
  _dcaCheckNumbers(amounts);
  const inCents = amounts.map(a => Math.round(a * 100));
  if (inCents.some(v => !Number.isSafeInteger(v))) throw new RangeError('Montant hors limites');
  const total = inCents.reduce((s, v) => s + v, 0);
  if (!Number.isSafeInteger(total) || Math.abs(total - cents) > 1) throw new RangeError('Le total des montants doit égaler le budget mensuel');
  return _dcaNormalized(inCents);
}

// ═══════════════════════════════════════════════
// TITRES : tickers et ISIN
// ═══════════════════════════════════════════════
function dcaIsIsin(s: unknown): s is string { return /^[A-Z]{2}[A-Z0-9]{9}[0-9]$/.test(String(s || '')); }

// Remplace la ligne `index` par le titre résolu. Lève RangeError si ce titre figure déjà dans le plan (jamais de doublon).
function dcaResolveLine<T extends DcaIsinLine>(lines: readonly T[], index: number, info: DcaIsinQuote): T[] {
  if (!Array.isArray(lines) || !Number.isInteger(index) || !lines[index]) throw new TypeError('Ligne introuvable');
  const ticker = typeof info?.ticker === 'string' ? info.ticker.trim().toUpperCase() : '';
  if (!ticker) throw new TypeError('Ticker résolu invalide');
  if (lines.some((l, i) => i !== index && String(l.ticker || '').trim().toUpperCase() === ticker)) throw new RangeError('Un titre apparaît deux fois après résolution');
  return lines.map((l, i) => i !== index ? { ...l } : {
    ...l, ticker, name: info.name || ticker, resolved: true,
    ...(info.yahooSymbol ? { yahooSymbol: info.yahooSymbol } : {}),
    ...(info.currency ? { currency: info.currency } : {}),
  });
}

// ═══════════════════════════════════════════════
// MIGRATION v1 → v2
// ═══════════════════════════════════════════════
// L'ancien plan unique (historique de stratégies mensuelles) devient UN DCA mensuel « Mon DCA » : lignes de la stratégie
// en vigueur (montant = budget × poids), compte à choisir ; les échéances passées ne deviennent pas « à faire » (trackFrom = today)
// et leur cumul théorique est repris (legacy). Les objectifs et hypothèses de projection sont conservés tels quels.
function dcaMigrate(d: DcaState | DcaLegacyState, today: string): DcaState {
  if (!d || d.v === 2) return d;
  const plans = Array.isArray(d.plans) ? [...d.plans].sort((a, b) => a.from < b.from ? -1 : 1) : [];
  const out: DcaState = { v: 2, programs: [], goals: Array.isArray(d.goals) ? d.goals : [] };
  if (d.projection) out.projection = d.projection;
  if (!plans.length) return out;
  let cur = plans[0], count = 0, amount = 0;
  for (const p of plans) if (p.from <= today) cur = p;
  // Cumul théorique de l'ancien module : une échéance par mois au jour du plan en vigueur, jusqu'à aujourd'hui
  let m = dcaParseYmd(plans[0].from); m = new Date(m.getFullYear(), m.getMonth(), 1);
  for (let i = 0; i < 1200 && dcaYmd(m) <= today; i++, m = new Date(m.getFullYear(), m.getMonth() + 1, 1)) {
    for (let k = 0; k < plans.length; k++) {
      const c = _dcaMonthDay(m.getFullYear(), m.getMonth(), plans[k].day), next = plans[k + 1];
      if (c >= plans[k].from && (!next || c < next.from)) { if (c <= today) { count++; amount += plans[k].budget; } break; }
    }
  }
  const amounts = dcaWeightsToAmounts(cur.lines.map(l => l.weight), cur.budget);
  out.programs.push({
    id: 'dca_migre', name: 'Mon DCA', freq: 'month', day: cur.day, from: plans[0].from, mode: 'amt', budget: cur.budget,
    lines: cur.lines.map((l, i) => ({
      ticker: l.ticker, name: l.name || l.ticker, accId: '', amount: amounts[i], pct: l.weight,
      ...(l.isin ? { isin: l.isin, resolved: !!l.resolved } : {}), ...(l.yahooSymbol ? { yahooSymbol: l.yahooSymbol } : {}),
      ...(l.currency ? { currency: l.currency } : {}),
    })),
    done: {}, trackFrom: _dcaAddDays(today, 1), legacy: { count, amount: Math.round(amount * 100) / 100 },
  });
  return out;
}

// ═══════════════════════════════════════════════
// FORMULAIRES : validation
// ═══════════════════════════════════════════════
// DCA saisi → message d'erreur ou null. accounts : comptes existants (chaque ligne doit en viser un).
function dcaProgramError(p: Omit<DcaProgram, 'id'>, accounts: readonly { id: string }[]) {
  if (!String(p.name || '').trim()) return "Donnez un nom à l'investissement programmé";
  if (!DCA_FREQS[p.freq]) return 'Choisissez une fréquence';
  if (_dcaWeekly(p.freq) ? !(Number.isInteger(p.day) && p.day >= 1 && p.day <= 7) : !(Number.isInteger(p.day) && p.day >= 1 && p.day <= 31))
    return _dcaWeekly(p.freq) ? 'Choisissez le jour de la semaine' : 'Jour du mois entre 1 et 31';
  if (!dcaValidYmd(p.from)) return 'Indiquez une date de début valide';
  if (!Array.isArray(p.lines) || !p.lines.length) return 'Ajoutez au moins un titre';
  if (p.lines.some(l => !l.ticker)) return 'Choisissez le titre de chaque ligne';
  const keys = p.lines.map(l => l.ticker + '|' + l.accId);
  if (new Set(keys).size !== keys.length) return 'Un titre apparaît deux fois sur le même compte';
  if (p.lines.some(l => !l.accId || !(accounts || []).some(a => a.id === l.accId))) return 'Choisissez le compte de chaque ligne';
  if (p.lines.some(l => !(l.amount > 0))) return 'Indiquez un montant pour chaque ligne';
  return null;
}
function dcaGoalError(g: DcaGoal) {
  if (!g.name) return "Donnez un nom à l'objectif";
  if (!(g.target > 0)) return 'Indiquez un montant cible';
  if (!dcaValidYmd(g.date)) return 'Indiquez une date cible valide';
  return null;
}

// ═══════════════════════════════════════════════
// DONNÉES ENREGISTRÉES : validation
// ═══════════════════════════════════════════════
// Données DCA lues du stockage (APRÈS migration) → message d'erreur (première anomalie) ou null. null / absent = aucune donnée.
// Une donnée mal formée ne doit JAMAIS être remplacée en silence par du vide (elle serait écrasée à la prochaine sauvegarde).
function dcaDataError(d: Partial<DcaState> | null | undefined) {
  if (d === null || d === undefined) return null;
  if (typeof d !== 'object' || Array.isArray(d)) return 'format inattendu';
  const programs = d.programs === undefined ? [] : d.programs, goals = d.goals === undefined ? [] : d.goals;
  if (!Array.isArray(programs)) return 'liste des investissements programmés attendue';
  if (!Array.isArray(goals)) return 'liste des objectifs attendue';
  for (const [i, p] of programs.entries()) {
    const at = `Investissement programmé n°${i + 1}`;
    if (!p || typeof p !== 'object') return `${at} invalide`;
    if (typeof p.id !== 'string' || !p.id) return `${at} : identifiant invalide`;
    if (!DCA_FREQS[p.freq]) return `${at} : fréquence invalide`;
    if (!Number.isInteger(p.day) || p.day < 1 || p.day > (_dcaWeekly(p.freq) ? 7 : 31)) return `${at} : jour invalide`;
    if (!dcaValidYmd(p.from)) return `${at} : date de début invalide`;
    if (p.until !== undefined && !dcaValidYmd(p.until)) return `${at} : date de fin invalide`;
    if (!Array.isArray(p.lines) || !p.lines.length) return `${at} : aucun titre`;
    if (p.lines.some(l => !l || typeof l.ticker !== 'string' || !l.ticker || !Number.isFinite(l.amount) || l.amount < 0)) return `${at} : ligne invalide`;
    if (p.pauses !== undefined && (!Array.isArray(p.pauses) || p.pauses.some(x => !x || !dcaValidYmd(x.from) || (x.to !== undefined && !dcaValidYmd(x.to))))) return `${at} : pause invalide`;
    if (p.done !== undefined && (p.done === null || typeof p.done !== 'object' || Array.isArray(p.done))) return `${at} : échéances invalides`;
  }
  for (const [i, g] of goals.entries()) {
    const at = `objectif n°${i + 1}`;
    if (!g || typeof g !== 'object') return `${at} invalide`;
    if (typeof g.id !== 'string' || !g.id || typeof g.name !== 'string') return `${at} : identifiant ou nom invalide`;
    if (!Number.isFinite(g.target) || g.target <= 0) return `${at} : montant cible invalide`;
    if (!dcaValidYmd(g.date)) return `${at} : date cible invalide`;
  }
  if (d.projection !== undefined && (d.projection === null || typeof d.projection !== 'object')) return 'hypothèses de projection invalides';
  return null;
}
// Ancien format (v1) : validé avant migration (même exigence : jamais de migration silencieuse de données abîmées)
function dcaV1DataError(d: DcaLegacyState) {
  const plans = d.plans === undefined ? [] : d.plans;
  if (!Array.isArray(plans)) return 'liste des plans attendue';
  for (const [i, p] of plans.entries()) {
    const at = `plan n°${i + 1}`;
    if (!p || typeof p !== 'object') return `${at} invalide`;
    if (!dcaValidYmd(p.from)) return `${at} : date d'effet invalide`;
    if (!Number.isFinite(p.budget) || p.budget <= 0) return `${at} : budget invalide`;
    if (!Number.isInteger(p.day) || p.day < 1 || p.day > 31) return `${at} : jour invalide`;
    if (!Array.isArray(p.lines) || !p.lines.length) return `${at} : répartition absente`;
    if (p.lines.some(l => !l || typeof l.ticker !== 'string' || !l.ticker || !Number.isFinite(l.weight) || l.weight < 0)) return `${at} : ligne de répartition invalide`;
  }
  return null;
}

// ═══════════════════════════════════════════════
// PROJECTIONS
// ═══════════════════════════════════════════════
// Capital futur : capital + versements mensuels en fin de mois, sur `months` mois.
// convention 'effective' : rate = rendement annuel effectif (1 + r)^(1/12) − 1 par mois (projection du patrimoine)
// convention 'nominal'   : rate = taux nominal annuel / 12 par mois (objectifs : comportement d'origine conservé)
// Renvoie aussi growth (capitalisation du capital) et annuity (facteur des versements).
function dcaCapitalProjection(capital: number, monthly: number, rate: number, months: number, convention = 'effective') {
  if (![capital, monthly, rate, months].every(Number.isFinite) || !Number.isInteger(months) || months < 0) throw new TypeError('Paramètres de projection invalides');
  if (!['effective', 'nominal'].includes(convention)) throw new TypeError('Convention de taux invalide');
  if ((convention === 'effective' && rate <= -100) || (convention === 'nominal' && rate <= -1200)) throw new RangeError('Rendement hors limites');
  const logMonthly = convention === 'nominal' ? Math.log1p(rate / 1200) : Math.log1p(rate / 100) / 12;
  const i = Math.expm1(logMonthly), logGrowth = months * logMonthly;
  const growth = Math.exp(logGrowth), annuity = i === 0 ? months : Math.expm1(logGrowth) / i;
  const value = capital * growth + monthly * annuity;
  if (![value, growth, annuity].every(Number.isFinite)) throw new RangeError('Projection hors limites');
  return { value, growth, annuity };
}

// Objectif : mois restants, capital projeté, versement mensuel nécessaire, avancement. today : 'AAAA-MM-JJ'.
function dcaGoalCalc(g: DcaGoal, budget: number, today: string) {
  const now = dcaParseYmd(today), end = dcaParseYmd(g.date);
  let n = (end.getFullYear() - now.getFullYear()) * 12 + (end.getMonth() - now.getMonth());
  if (end.getDate() < now.getDate()) n--;
  n = Math.max(0, n);
  const start = g.start || 0;
  const { value: proj, growth, annuity } = dcaCapitalProjection(start, budget, g.rate || 0, n, 'nominal');
  const need = n > 0 ? Math.max(0, (g.target - start * growth) / annuity) : null;
  return { n, proj, need, pct: Math.min(100, start / g.target * 100), ok: proj >= g.target };
}

const DCA_RETURN_MIN = -50, DCA_RETURN_MAX = 50;
// Hypothèses de rendement (%/an) : liquidités (rl) et autres actifs (rr) ; valeurs invalides → défauts 2 % et 7 %
function dcaProjectionSettings(settings?: Partial<DcaProjection> | null) {
  const valid = (v: number | undefined): v is number => v !== undefined && Number.isFinite(v) && v >= DCA_RETURN_MIN && v <= DCA_RETURN_MAX;
  return { rl: valid(settings?.rl) ? settings!.rl! : 2, rr: valid(settings?.rr) ? settings!.rr! : 7 };
}
// Patrimoine FINANCIER actuel (comptes non observateurs) réparti en liquidités (cash non investi + positions Cash) et autres actifs.
// L'immobilier n'entre pas : il n'est pas investi par le DCA. cashOf(compte) = liquidités non investies du compte.
function dcaProjectionBase<T extends WealthAccount>(accounts: readonly T[], cashOf: (account: T) => number) {
  let total = 0, liquid = 0;
  for (const a of accounts.filter(x => !x.observer)) {
    // Ma part d'un compte joint, comme le reste de la Synthèse (accShare, js/features/wealth.ts)
    const k = typeof accShare === 'function' ? accShare(a) : 1;
    total += (a.value || 0) * k;
    let cash = cashOf(a);
    for (const h of a.holdings || []) if (h.type === 'Cash') cash += (h.valueRef ?? h.value)!;
    liquid += cash * k;
  }
  const risk = total - liquid;
  if (![total, liquid, risk].every(Number.isFinite)) throw new TypeError('Valorisation financière invalide');
  return { total, liquid, risk };
}
// Capital à 1, 3, 5, 10, 15 et 20 ans : prudent / central / optimiste = rendement des autres actifs −3 / 0 / +3 points.
// Le versement mensuel est supposé investi dans les autres actifs ; les liquidités progressent à leur propre taux.
function dcaProjectionRows(base: ReturnType<typeof dcaProjectionBase>, monthly: number, settings: DcaProjection) {
  if (!Number.isFinite(monthly) || monthly < 0) throw new TypeError('Budget projeté invalide');
  return [1, 3, 5, 10, 15, 20].map(years => {
    const months = years * 12;
    const cash = dcaCapitalProjection(base.liquid, 0, settings.rl, months).value;
    const scenario = (delta: number) => cash + dcaCapitalProjection(base.risk, monthly, Math.max(DCA_RETURN_MIN, settings.rr + delta), months).value;
    return { years, contributions: monthly * months, prudent: scenario(-3), central: scenario(0), optimistic: scenario(3) };
  });
}
