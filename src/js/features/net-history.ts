// Évolution du patrimoine NET (Accueil et Analyse) : fonctions PURES, l'état est passé en paramètres.
//   net(jour) = comptes financiers (snapshots quotidiens, ma part) + immobilier (valeur, ma part) − crédits immobiliers − autres crédits
// Les comptes viennent des snapshots (patrimoine-wealth, storage.ts : un point par jour d'ouverture, reporté les jours sans point) ;
// l'immobilier et les crédits se recalculent à n'importe quelle date (immoCalc, creditTotals). Sans snapshot (démo, première
// utilisation), la partie comptes est une courbe estimée déterministe, signalée « estimé ».
// Dépend de wealthProperties (wealth.ts), creditTotals (credits.ts), accFlows (account-perf.ts), accShare (wealth.ts), à l'appel.

const NET_PERIODS = ['1M', '3M', '6M', '1A', 'YTD', 'Tout'] as const;
const NET_PERIOD_LABEL = { '1M': 'sur 1 mois', '3M': 'sur 3 mois', '6M': 'sur 6 mois', '1A': 'sur 1 an', YTD: 'depuis le 1er janvier', Tout: 'depuis le début' };
const NET_MAX_POINTS = 240;   // au-delà, les jours sont échantillonnés (le dernier jour est toujours gardé)

type NetPeriod = typeof NET_PERIODS[number];
interface WealthSnapshot {
  d: string;
  v: number;
}

type NetHistoryAccount = AccountWithCashFlows & Pick<WealthAccount, 'type' | 'share' | 'observer'>;

interface NetHistoryInput {
  snaps?: readonly (WealthSnapshot | null)[];
  live: number;
  properties?: readonly RealEstateProperty[];
  credits?: readonly CreditTerms[];
  accounts?: readonly NetHistoryAccount[];
  conv: ConvertFlowAmount;
  today: string;
  period?: string;
  estimate?: boolean;
}

// Période valide (une ancienne valeur « 1S » de l'ancien graphe devient « 1M »)
function netPeriodOf(p: unknown): NetPeriod { return NET_PERIODS.find(period => period === p) ?? '1M'; }

// Dates ISO en UTC (pas de décalage horaire)
function _nhDate(ymd: string) { const [y, m, d] = ymd.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); }
function _nhYmd(dt: Date) { return dt.toISOString().slice(0, 10); }
function netAddDays(ymd: string, n: number) { const dt = _nhDate(ymd); dt.setUTCDate(dt.getUTCDate() + n); return _nhYmd(dt); }
// Mois calendaires, jour borné à la fin du mois (31 mars − 1 mois → 28 ou 29 février)
function netAddMonths(ymd: string, n: number) {
  const [y, m, d] = ymd.split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1 + n, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(d, last));
  return _nhYmd(first);
}

// Premier jour de la période. firstDay : premier snapshot (période « Tout ») ; sans lui, « Tout » vaut un an.
function netPeriodStart(period: string, today: string, firstDay?: string | null) {
  const p = netPeriodOf(period);
  if (p === 'YTD') return today.slice(0, 4) + '-01-01';
  if (p === 'Tout') return firstDay && firstDay < today ? firstDay : netAddMonths(today, -12);
  return netAddMonths(today, -({ '1M': 1, '3M': 3, '6M': 6, '1A': 12 }[p]));
}

// Jours de start à end inclus, au plus max points (échantillonnés, end toujours présent). Au moins 2 jours.
function netDays(start: string, end: string, max = NET_MAX_POINTS) {
  if (start >= end) start = netAddDays(end, -1);
  const n = Math.round((_nhDate(end).getTime() - _nhDate(start).getTime()) / 86400000) + 1;
  const step = Math.max(1, Math.ceil((n - 1) / (max - 1)));
  const out = [];
  for (let i = 0; i < n; i += step) out.push(netAddDays(start, i));
  if (out[out.length - 1] !== end) out.push(end);
  return out;
}

// Comptes financiers aux jours demandés : dernier snapshot connu à cette date ; le dernier jour = valeur courante.
function netFinancialReal(snaps: readonly WealthSnapshot[], days: readonly string[], live: number) {
  let j = 0, last: number | null = null;
  const out = days.map(d => {
    while (j < snaps.length && snaps[j].d <= d) { last = snaps[j].v; j++; }
    return last;
  });
  const first = out.find(v => v != null) ?? live;
  for (let i = 0; i < out.length && out[i] == null; i++) out[i] = first;
  if (live > 0) out[out.length - 1] = live;
  // Les jours précédant le premier relevé ont tous reçu une valeur.
  return out as number[];
}

// Courbe estimée déterministe (même entrée → même courbe) : marche aléatoire à rebours qui finit sur la valeur courante
function netFinancialEstimate(days: readonly string[], live: number, seed: number) {
  let s = (seed >>> 0) || 1;
  const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const out = new Array<number>(days.length);
  out[days.length - 1] = live;
  for (let i = days.length - 2; i >= 0; i--) {
    const gap = Math.max(1, Math.round((_nhDate(days[i + 1]).getTime() - _nhDate(days[i]).getTime()) / 86400000));
    out[i] = out[i + 1] / (1 + 0.0003 * gap + (rnd() - 0.5) * 0.02 * Math.sqrt(gap));
  }
  return out;
}

// Immobilier et crédits à une date (ma part)
function netPropertyAt(properties: NetHistoryInput['properties'], credits: NetHistoryInput['credits'], d: string) {
  const list = wealthProperties(properties || [], d);
  const value = list.reduce((s, x) => s + x.c.myValue, 0);
  const debt = list.reduce((s, x) => s + x.c.myDebt, 0);
  const signed = (credits || []).filter(c => c && c.signDate && c.signDate <= d);
  const other = signed.length ? creditTotals(signed, d).myRemaining : 0;
  return { value, debt, other };
}

// Apports nets (apports − retraits, ma part, devise de l'appli) des comptes hors observateurs, par jour : { 'AAAA-MM-JJ': montant }
function netFlowsByDay(accounts: NetHistoryInput['accounts'], conv: ConvertFlowAmount) {
  const out: Record<string, number> = {};
  (accounts || []).filter(a => !a.observer).forEach(a => {
    const k = accShare(a);
    accFlows(a, conv).forEach(f => { out[f.date] = (out[f.date] || 0) + f.amt * k; });
  });
  return out;
}

// Série complète d'une période.
//   o : { snaps, live, properties, credits, accounts, conv, today, period, estimate }
//   estimate : true → partie comptes estimée (démo, ou moins de 2 snapshots)
// → { period, days, fin, prop, debt, net, real, start, cut, flows: [{ i, amt }], parts }
//   cut : la période demandée commence avant le premier snapshot, la courbe part donc de ce snapshot
function netSeries(o: NetHistoryInput) {
  const snaps = (o.snaps || []).filter((p): p is WealthSnapshot => !!p && !!p.d && Number.isFinite(+p.v)).sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : 0);
  const real = !o.estimate && snaps.length >= 2;
  const period = netPeriodOf(o.period);
  let start = netPeriodStart(period, o.today, real ? snaps[0].d : null), cut = false;
  if (real && snaps[0].d > start) { start = snaps[0].d; cut = period !== 'Tout'; }
  const days = netDays(start, o.today);
  const fin = real ? netFinancialReal(snaps, days, o.live) : netFinancialEstimate(days, o.live, Math.round(o.live || 0) + days.length);
  const at = days.map(d => netPropertyAt(o.properties, o.credits, d));
  const prop = at.map(x => x.value), debt = at.map(x => x.debt + x.other);
  const net = days.map((_, i) => fin[i] + prop[i] - debt[i]);
  // Apports de la période (après le premier jour), rattachés au point affiché suivant
  const byDay = netFlowsByDay(o.accounts, o.conv);
  const flows: { i: number; amt: number }[] = [];
  let apports = 0;
  Object.keys(byDay).sort().forEach(d => {
    if (d <= days[0] || d > o.today || Math.abs(byDay[d]) < 0.005) return;
    apports += byDay[d];
    const i = days.findIndex(x => x >= d);
    if (i > 0) flows.push({ i, amt: byDay[d] });
  });
  const L = days.length - 1;
  const change = net[L] - net[0];
  const parts = {
    change,
    apports,
    perf: (fin[L] - fin[0]) - apports,     // comptes : variation de valeur hors apports et retraits
    repaid: debt[0] - debt[L],             // capital de crédit remboursé (positif quand la dette baisse)
    property: prop[L] - prop[0],           // valeur de l'immobilier (revalorisation, achat)
    pct: Math.abs(net[0]) > 0.005 ? change / Math.abs(net[0]) * 100 : 0,
  };
  return { period, days, fin, prop, debt, net, real, start, cut, flows, parts };
}
