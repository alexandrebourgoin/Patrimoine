// Pilier 3a : plafond annuel, lacunes depuis 2025 et rachats rétroactifs — règles pures (aucun accès à S ni au DOM).
//
// Plafond : par PERSONNE et par année civile, tous comptes 3a confondus (salarié affilié à une caisse de pension :
// table PILLAR3A_MAX, une valeur par année). Depuis 2026, une lacune née à partir de 2025 se rattrape pendant 10 ans
// (art. 7a OPP 3) :
//   - lacune d'une année = plafond DE CETTE ANNÉE-LÀ − versé cette année-là ;
//   - seulement une année où le plafond de l'année a déjà été entièrement versé ;
//   - au plus la « petite cotisation » de l'année DU RACHAT (7 258 CHF en 2026, 7 373 en 2027), toutes lacunes confondues ;
//   - une lacune ne se comble que par UN rachat : rachetée en partie, le reste est perdu (signalé) ;
//   - il faut avoir eu un revenu soumis à l'AVS l'année de la lacune et celle du rachat (non vérifiable ici : rappelé à l'écran).
// Les versements d'une année au-delà du plafond sont lus comme des rachats, imputés aux lacunes les plus anciennes ;
// ce qui dépasse encore est signalé (non déductible).
// Seuls les versements (DEP) comptent : un retrait (achat du logement, retraite) ne rouvre pas de droit à verser.

const PILLAR3A_TYPE = 'Pilier 3a';
// Plafond « petit » (salarié affilié au 2e pilier), CHF, par année (OFAS ; ge.ch « Déduction des cotisations au 3e
// pilier A », relevé le 12/12/2026). Une année absente reprend le montant connu le plus proche, signalé à l'écran.
// À compléter chaque automne quand l'OFAS publie l'année suivante.
const PILLAR3A_MAX: Record<number, number> = { 2021: 6883, 2022: 6883, 2023: 7056, 2024: 7056, 2025: 7258, 2026: 7258, 2027: 7373 };
const PILLAR3A_GAPS_FROM = 2025;   // première année dont une lacune peut être rattrapée
const PILLAR3A_GAP_YEARS = 10;     // délai pour rattraper une lacune

interface Pillar3aFlow { date: string; type: string; amount: number | string; ccy?: string }
interface Pillar3aAccount { type?: string; currency?: string; observer?: boolean; cashflows?: readonly Pillar3aFlow[] }

function isPillar3aAccount(acc: { type?: string } | null | undefined) { return !!acc && acc.type === PILLAR3A_TYPE; }

function pillar3aMax(year: number) {
  if (PILLAR3A_MAX[year] != null) return { amount: PILLAR3A_MAX[year], known: true };
  const known = Object.keys(PILLAR3A_MAX).map(Number).sort((a, b) => a - b);
  const prev = known.filter(y => y < year).pop() ?? known[0];   // avant la table : la plus ancienne valeur
  return { amount: PILLAR3A_MAX[prev], known: false };
}

// Versements par année civile (CHF), comptes 3a de la personne (hors comptes observés). conv(montant, devise) → CHF.
function pillar3aPaidByYear(accounts: readonly Pillar3aAccount[], conv: (v: number, ccy: string) => number = v => v) {
  const out: Record<number, number> = {};
  (accounts || []).filter(a => a && !a.observer && isPillar3aAccount(a)).forEach(a => (a.cashflows || []).forEach(c => {
    if (!c || c.type !== 'DEP' || !/^\d{4}-/.test(c.date || '')) return;
    const y = +c.date.slice(0, 4), v = conv(+c.amount || 0, c.ccy || a.currency || 'CHF');
    if (v > 0) out[y] = (out[y] || 0) + v;
  }));
  return out;
}

const _p3r = (v: number) => Math.round(v * 100) / 100;

// Tableau des années (de 2025, ou du premier versement s'il est plus ancien, à l'année en cours) et synthèse de l'année.
function pillar3aStatus(accounts: readonly Pillar3aAccount[], today: string, conv?: (v: number, ccy: string) => number) {
  const year = +today.slice(0, 4);
  const paid = pillar3aPaidByYear(accounts, conv);
  const first = Math.min(PILLAR3A_GAPS_FROM, ...Object.keys(paid).map(Number).filter(y => y <= year));
  const rows: { year: number; max: number; known: boolean; paid: number; ordinary: number; buyIn: number; over: number; gap: number }[] = [];
  // Lacunes rachetées en partie : le reste ne peut plus être rattrapé (un seul rachat par année de lacune)
  const lost: { year: number; amount: number; in: number }[] = [];
  for (let y = first; y <= year; y++) {
    const { amount: max, known } = pillar3aMax(y);
    const p = paid[y] || 0, ordinary = Math.min(p, max);
    let extra = Math.max(0, p - max), buyIn = 0;
    if (ordinary >= max && extra > 0) {
      // Rachat : plafonné à la petite cotisation de l'année, imputé aux lacunes ouvertes les plus anciennes
      let room = Math.min(extra, max);
      // (premiers rachats en 2026 : seules les années passées depuis 2025 sont dans rows à ce stade)
      rows.filter(r => r.year >= PILLAR3A_GAPS_FROM && r.year >= y - PILLAR3A_GAP_YEARS && r.gap > 0).forEach(r => {
        if (room <= 0) return;
        const take = Math.min(r.gap, room);
        if (take < r.gap) lost.push({ year: r.year, amount: _p3r(r.gap - take), in: y });
        r.gap = 0; room -= take; buyIn += take;
      });
      extra -= buyIn;
    }
    rows.push({ year: y, max, known, paid: _p3r(p), ordinary: _p3r(ordinary), buyIn: _p3r(buyIn), over: _p3r(extra), gap: _p3r(max - ordinary) });
  }
  const cur = rows[rows.length - 1];
  // Lacunes encore rattrapables : années passées depuis 2025, de moins de 10 ans
  const gaps = rows.filter(r => r.year < year && r.year >= PILLAR3A_GAPS_FROM && r.year >= year - PILLAR3A_GAP_YEARS && r.gap > 0)
    .map(r => ({ year: r.year, amount: r.gap, until: r.year + PILLAR3A_GAP_YEARS }));
  const openGaps = _p3r(gaps.reduce((s, g) => s + g.amount, 0));
  const remaining = cur.gap;                               // reste à verser cette année pour atteindre le plafond
  const buyInRoom = _p3r(Math.max(0, Math.min(cur.max - cur.buyIn, openGaps)));   // rachat encore possible cette année
  return { year, rows, current: cur, remaining, gaps, openGaps, buyInRoom, buyInNow: remaining <= 0 && buyInRoom > 0, lost };
}
