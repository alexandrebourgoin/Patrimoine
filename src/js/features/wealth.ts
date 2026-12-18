// Patrimoine : agrégats de l'Accueil et de l'Analyse, fonctions PURES (comptes, biens et date sont passés en paramètres).
//   Patrimoine net  = comptes financiers (hors observateurs) + immobilier brut − crédits immobiliers restants − autres crédits
//   (toujours MA PART : quote-part des comptes, des biens et de chaque dette)
//   Patrimoine brut = comptes financiers + immobilier brut
// UNE seule règle décide quels biens comptent (wealthProperties) : l'Accueil et l'Analyse affichent donc toujours le même total.
// Les snapshots de l'historique (totalWealth, storage.ts) et les performances de compte restent FINANCIERS : l'immobilier n'y entre pas.
// Dépend de immoCalc (realestate-calc.ts, chargé avant). wealthNow() est le seul accès à l'état (S, biens, date), utilisé À L APPEL.

interface WealthHolding {
  type: string;
  name?: string;
  value?: number | null;
  valueRef?: number | null;
  country?: string;
  sector?: string;
  currency?: string;
}

interface WealthAccount {
  type?: string;
  value?: number;
  share?: number;
  holdings?: readonly WealthHolding[];
  observer?: boolean;
  currency?: string;
}

type WealthAllocation = Record<string, number>;


// Vue « Foyer » (js/features/household.ts) : comptes joints, biens et crédits partagés comptés à 100 %, pour l'AFFICHAGE seulement.
// withFullShares(fn) l'active le temps d'un calcul SYNCHRONE puis la retire : les snapshots de l'historique, les performances
// et tout calcul fait hors de fn restent à MA part.
let _wealthFull = false;
function withFullShares<T>(fn: () => T): T {
  const prev = _wealthFull; _wealthFull = true;
  try { return fn(); } finally { _wealthFull = prev; }
}

// Part détenue d'un compte (0 à 1) : acc.share en % (compte joint à 50 %…), 100 % par défaut. Les montants du compte restent à 100 %.
// Un type qui ne peut pas être détenu à plusieurs (PEA, livrets…) compte toujours à 100 % (accJointAllowed : account-rules.ts)
function accShare(acc: Pick<WealthAccount, 'type' | 'share'>) {
  if (_wealthFull) return 1;
  if (typeof accJointAllowed === 'function' && !accJointAllowed(acc.type)) return 1;
  const s = Number(acc.share); return s > 0 && s <= 100 ? s / 100 : 1;
}

// Biens pris en compte : date d'achat renseignée et passée, prix > 0, valeurs calculables. → [{ p, c }]
function wealthProperties(properties: readonly RealEstateProperty[], today: string) {
  return properties.filter(p => p.buyDate && p.buyDate <= today && p.price > 0)
    .map(p => ({ p, c: immoCalc(p, today) }))
    .filter(({ c }) => Number.isFinite(c.value) && Number.isFinite(c.debt));
}

function financialWealth(accounts: readonly WealthAccount[]) {
  return accounts.filter(a => !a.observer).reduce((s, a) => s + (Number(a.value) || 0) * accShare(a), 0);
}

// credits : autres crédits (consommation, auto…) ; seule la part de dette supportée est déduite (creditTotals, credits.ts)
function wealthBreakdown(accounts: readonly WealthAccount[], properties: readonly RealEstateProperty[], today: string, credits: readonly CreditTerms[] = []) {
  // Toujours MA PART : comptes × part détenue, biens × part de propriété, crédits × part de dette (E04, E05)
  const financial = financialWealth(accounts);
  const list = wealthProperties(properties, today);
  const property = list.reduce((s, x) => s + (_wealthFull ? x.c.value : x.c.myValue), 0);
  const debt = list.reduce((s, x) => s + (_wealthFull ? x.c.debt : x.c.myDebt), 0);
  const otherDebt = credits.length ? creditTotals(credits, today)[_wealthFull ? 'remaining' : 'myRemaining'] : 0;
  return { financial, property, debt, otherDebt, count: list.length, credits: credits.length, gross: financial + property, net: financial + property - debt - otherDebt };
}

// Grande classe d'un compte, d'après son type (les supports en fonds euros sont ensuite isolés : isFondsEuros) : Liquidités (livrets, compte courant, compte à terme), Bourse (comptes-titres, PEA,
// assurance-vie, PER, épargne salariale, Pilier 3a), Crypto, Immobilier (SCPI…), Autres. La valeur du compte ENTIER (positions +
// liquidités) va dans sa classe : le cash d'un PEA reste dans la Bourse.
function accPocket(acc: Pick<WealthAccount, 'type'>) {
  const t = (acc.type || '').toLowerCase();
  if (/\b(livret|ldds|lep|pel|cel)\b|courant|à terme|épargne suisse/.test(t)) return 'Liquidités';
  if (/crypto/.test(t)) return 'Crypto';
  if (/scpi|immo/.test(t)) return 'Immobilier';
  if (/métaux|metaux/.test(t)) return 'Autres';
  // 2e pilier suisse et libre passage : avoir de retraite bloqué, ni liquidité ni placement en Bourse (js/features/lpp.ts)
  if (/\blpp\b|2e pilier|libre passage/.test(t)) return 'Prévoyance';
  if (/pea|titres|assurance|retraite|\bper\b|épargne salariale|pee|perco|pilier/.test(t)) return 'Bourse';
  return 'Autres';
}

// Fonds en euros (assurance-vie, PER) : capital garanti, à part de la Bourse. Repéré par le nom, le secteur ou le type du support.
const _FONDS_EUROS_RE = /fonds\s*(en\s*)?euros?/i;
function isFondsEuros(h: Pick<WealthHolding, 'type' | 'name' | 'sector'> | null | undefined) {
  return !!h && (h.type === 'Fonds euros' || _FONDS_EUROS_RE.test(h.name || '') || _FONDS_EUROS_RE.test(h.sector || ''));
}

const ASSET_LABEL: Readonly<Record<string, string>> = { Action: 'Actions', ETF: 'ETF / Fonds', Obligation: 'Obligations', Cash: 'Cash', Crypto: 'Crypto' };
// Pays / secteur affichables : vide, tiret, « Inconnu » ou « Autre » → « Non renseigné » (une crypto n'a ni pays ni secteur)
function allocationLabel(value: string | undefined): string {
  return !value || /^\s*(—|-|inconnu|autre)?\s*$/i.test(String(value)) ? 'Non renseigné' : value;
}
const _wAdd = (o: WealthAllocation, k: string, v: number) => { o[k] = (o[k] || 0) + v; };

// Toutes les répartitions du patrimoine, en devise appli. cashOf(compte) = liquidités non investies du compte.
//   byPocket / byAsset / byAccType : incluent la valeur nette de l'immobilier saisi (une seule fois) ; tot = patrimoine net
//   byRaw / totRaw : titres et liquidités SEULEMENT, par type brut (Action, ETF, Obligation, Cash…) : base des objectifs d'allocation
//   byGeo / bySec : titres seulement
//   byCcy : titres (devise du titre) et liquidités (devise du compte), sans l'immobilier : exposition aux devises
function analysisData<A extends WealthAccount>(
  accounts: readonly A[], properties: readonly RealEstateProperty[], today: string,
  cashOf: (account: A) => number, credits: readonly CreditTerms[] = [], appCcy = 'EUR',
) {
  const accs = accounts.filter(a => !a.observer);
  const byPocket: WealthAllocation = {}, byAsset: WealthAllocation = {}, byAccType: WealthAllocation = {};
  const byRaw: WealthAllocation = {}, byGeo: WealthAllocation = {}, bySec: WealthAllocation = {}, byCcy: WealthAllocation = {};
  accs.forEach(a => {
    const pk = accPocket(a), k = accShare(a);   // toutes les répartitions comptent MA PART du compte
    // Les supports en fonds euros forment leur propre grande classe ; le reste du compte garde sa classe
    const fe = (a.holdings || []).filter(isFondsEuros).reduce((s, h) => s + (h.valueRef ?? h.value ?? 0), 0) * k;
    _wAdd(byPocket, pk, (a.value || 0) * k - fe);
    if (fe) _wAdd(byPocket, 'Fonds euros', fe);
    _wAdd(byAccType, a.type || 'Autre', (a.value || 0) * k);
    const cash = cashOf(a) * k, cashKey = pk === 'Prévoyance' ? 'Prévoyance' : 'Cash';   // l'avoir LPP n'est pas du cash disponible
    if (cash) { _wAdd(byAsset, cashKey, cash); _wAdd(byRaw, cashKey, cash); _wAdd(byCcy, a.currency || appCcy, cash); }
    (a.holdings || []).forEach(h => {
      const hv = Number(h.valueRef ?? h.value) * k;
      const crypto = h.type === 'Crypto' || pk === 'Crypto';
      _wAdd(byAsset, pk === 'Immobilier' ? 'Immobilier' : crypto ? 'Crypto' : isFondsEuros(h) ? 'Fonds euros' : (ASSET_LABEL[h.type] || h.type || 'Autres'), hv);
      _wAdd(byRaw, h.type, hv);
      _wAdd(byGeo, crypto ? 'Crypto (sans pays)' : allocationLabel(h.country), hv);
      _wAdd(bySec, crypto ? 'Crypto' : allocationLabel(h.sector), hv);
      _wAdd(byCcy, h.currency || a.currency || appCcy, hv);
    });
  });
  const wealth = wealthBreakdown(accounts, properties, today, credits);
  const immoNet = wealth.property - wealth.debt;
  if (wealth.count) {
    _wAdd(byPocket, 'Immobilier', immoNet); _wAdd(byAsset, 'Immobilier', immoNet); _wAdd(byAccType, 'Immobilier', immoNet);
  }
  const totRaw = Object.values(byRaw).reduce((s, v) => s + v, 0);
  return { accs, wealth, propertyCount: wealth.count, tot: wealth.net, totRaw, byPocket, byAsset, byAccType, byRaw, byGeo, bySec, byCcy };
}

// Seul accès à l'état : comptes de S, biens du mode courant (imRead), jour d'aujourd'hui
function wealthNow() { return wealthBreakdown(S.accounts, imRead(), _dayKey(Date.now()), crRead()); }
function analysisNow() { return analysisData(S.accounts, imRead(), _dayKey(Date.now()), a => accCash(a), crRead(), S.currency); }
