// Règles métier des ordres limites et des alertes de prix : fonctions PURES (aucun accès à S, au DOM ou au stockage).
// Les données nécessaires (comptes, favoris, séries) sont passées en paramètres : testable seul, réutilisable par l'assistant.
// Aucun ordre n'est passé par l'application : c'est un suivi manuel. L'utilisateur confirme l'exécution, ce qui ajoute le mouvement.

interface LimitOrder {
  accId: string | number;
  holdId?: string | number;   // position visée ; absent pour un titre pas encore détenu (sec)
  sec?: OrderSecurity;
  type: 'BUY' | 'SELL';
  qty: number;
  limit: number;
}

// Titre pas encore détenu visé par un ordre d'achat : la position est créée à l'exécution
interface OrderSecurity {
  ticker: string;
  name?: string;
  ccy?: string;
  type?: string;
  country?: string;
  sector?: string;
}

interface PriceAlert {
  ticker: string;
  dir: 'above' | 'below';
  price: number;
}

interface OrderHolding {
  id: string | number;
  type: string;
  ticker?: string;
  name?: string;
  currency?: string;
  currentPrice?: number | null;
  quantity?: number;
  transactions?: readonly ({ type: 'BUY' | 'SELL'; qty: number } | { type: 'DIV'; qty?: number })[];
}

interface OrderAccount {
  id: string | number;
  name?: string;
  observer?: boolean;
  holdings: readonly OrderHolding[];
}

interface WatchPrice {
  ticker: string;
  name?: string;
  currency?: string;
  price?: number | null;
}

interface ClosingPrices {
  series: readonly { d: string; c: number }[];
  currency?: string;
}

type OrderPriceHint =
  | { hit: false }
  | { hit: true; source: 'current'; price: number }
  | { hit: true; source: 'close'; price: number; day: string; currency?: string };

type OrderTarget = Pick<LimitOrder, 'accId' | 'holdId' | 'sec'>;
type OrderQuantity = Pick<LimitOrder, 'type' | 'qty'>;
type OrderEntry = Pick<LimitOrder, 'type' | 'qty' | 'limit'> & { hasTarget: boolean; held: number };

const OA_EPS = 1e-9;

// Quantité détenue d'une position : `quantity` si elle est tenue à jour, sinon rejouée depuis les mouvements
function oaHeldQty(h: Pick<OrderHolding, 'quantity' | 'transactions'>) {
  if (typeof h.quantity === 'number') return h.quantity;
  return (h.transactions || []).reduce((q, t) => t.type === 'BUY' ? q + t.qty : t.type === 'SELL' ? q - t.qty : q, 0);
}

// Compte et position visés par un ordre, ou null si l'un des deux a disparu.
// Titre pas encore détenu (order.sec) : la position du compte qui porte ce ticker si elle existe (achat saisi entre-temps),
// sinon une position « à créer » (oaIsNewHolding), sans mouvement, au dernier cours connu (watchlist).
function oaFindTarget<A extends OrderAccount>(accounts: readonly A[], order: OrderTarget, watchlist: readonly WatchPrice[] = []): { acc: A; h: A["holdings"][number] } | null {
  const acc = accounts.find(a => String(a.id) === String(order.accId));
  if (!acc) return null;
  if (order.holdId != null && order.holdId !== '') {
    const h = acc.holdings.find(x => String(x.id) === String(order.holdId));
    return h ? { acc, h } : null;
  }
  const sec = order.sec;
  if (!sec || !sec.ticker) return null;
  const held = acc.holdings.find(x => x.ticker === sec.ticker && x.type !== 'Cash');
  if (held) return { acc, h: held };
  const q = oaQuote(accounts, watchlist, sec.ticker);
  const h = { id: '', ticker: sec.ticker, name: sec.name || sec.ticker, type: sec.type || 'Action', country: sec.country || '', sector: sec.sector || '',
    currency: sec.ccy || (q && q.ccy) || 'EUR', currentPrice: q ? q.p : 0, quantity: 0, transactions: [], _new: true };
  return { acc, h: h as unknown as A["holdings"][number] };
}
// Position « à créer » renvoyée par oaFindTarget pour un titre pas encore détenu
function oaIsNewHolding(h: unknown) { return !!h && (h as { _new?: boolean })._new === true; }

// Comptes sur lesquels on peut passer un ordre : ni observateur, ni limités à du cash.
// anySecurity : achat d'un titre pas encore détenu, tout compte non observateur convient (le type du compte est vérifié à l'enregistrement)
function oaOrderableAccounts<A extends OrderAccount>(accounts: readonly A[], anySecurity = false): A[] {
  return accounts.filter(a => !a.observer && (anySecurity || a.holdings.some(h => h.type !== 'Cash')));
}

// Dernier cours connu d'un ticker : position d'un compte d'abord, sinon liste de suivi. → {p, ccy, name} | null
function oaQuote(accounts: readonly OrderAccount[], watchlist: readonly WatchPrice[], ticker: string) {
  for (const a of accounts) for (const h of a.holdings)
    if (h.ticker === ticker && h.currentPrice != null && h.currentPrice > 0) return { p: h.currentPrice, ccy: h.currency || 'EUR', name: h.name };
  const w = watchlist.find(x => x.ticker === ticker);
  return w && w.price != null && w.price > 0 ? { p: w.price, ccy: w.currency || 'EUR', name: w.name } : null;
}

// Une alerte est « déclenchée » tant que le dernier cours connu est du bon côté du prix (inclusif)
function oaAlertTriggered(alert: Pick<PriceAlert, 'dir' | 'price'>, quote: { p: number } | null | undefined) {
  if (!quote) return false;
  return alert.dir === 'above' ? quote.p >= alert.price : quote.p <= alert.price;
}

// Valeur de la pastille : ordres dont le compte et le titre existent + alertes déclenchées
function oaBadgeCount(accounts: readonly OrderAccount[], watchlist: readonly WatchPrice[], data: { orders: readonly OrderTarget[]; alerts: readonly PriceAlert[] }) {
  const orders = data.orders.filter(o => oaFindTarget(accounts, o, watchlist)).length;
  const alerts = data.alerts.filter(a => oaAlertTriggered(a, oaQuote(accounts, watchlist, a.ticker))).length;
  return orders + alerts;
}

// Le prix limite a-t-il pu être touché ? Indicatif : cours actuel, puis clôtures quotidiennes depuis la création de l'ordre.
// series : { series:[{d:'AAAA-MM-JJ', c}], currency } ou null ; sinceDay : jour de création (AAAA-MM-JJ) ou null.
// → { hit:false } | { hit:true, source:'current', price } | { hit:true, source:'close', price, day, currency }
function oaPriceHint(order: Pick<LimitOrder, 'type' | 'limit'>, currentPrice: number | null | undefined, series: ClosingPrices | null | undefined, sinceDay: string | null): OrderPriceHint {
  const ok = (p: number) => order.type === 'BUY' ? p <= order.limit : p >= order.limit;
  if (currentPrice != null && currentPrice > 0 && ok(currentPrice)) return { hit: true, source: 'current', price: currentPrice };
  if (series && sinceDay) {
    const pts = series.series.filter(p => p.d >= sinceDay && ok(p.c));
    if (pts.length) {
      const p = pts[pts.length - 1];
      return { hit: true, source: 'close', price: p.c, day: p.d, currency: series.currency };
    }
  }
  return { hit: false };
}

// Saisie d'un ordre → message d'erreur, ou null si valide. held : quantité détenue de la position.
function oaOrderError({ hasTarget, type, qty, limit, held }: OrderEntry): string | null {
  if (!hasTarget) return 'Compte et titre requis';
  if (!(qty > 0) || !(limit > 0)) return 'Quantité et prix limite requis';
  if (type === 'SELL' && qty > held + OA_EPS) return 'Vente impossible : vous ne détenez que ' + oaFmtQty(Math.max(held, 0)) + ' titre(s)';
  return null;
}
// Exécution d'un ordre au prix réel → message d'erreur, ou null si valide
function oaExecutionError(order: OrderQuantity, held: number, price: number): string | null {
  if (!(price > 0)) return "Prix d'exécution requis";
  if (order.type === 'SELL' && order.qty > held + OA_EPS) return 'Exécution impossible : vous ne détenez que ' + oaFmtQty(Math.max(held, 0)) + ' titre(s)';
  return null;
}
// Quantité détenue après exécution
function oaQtyAfter(order: OrderQuantity, held: number) { return order.type === 'BUY' ? held + order.qty : held - order.qty; }

// Même titre, même sens, même seuil : inutile de le créer deux fois
function oaIsDuplicateAlert(alerts: readonly PriceAlert[], { ticker, dir, price }: PriceAlert) {
  return alerts.some(a => a.ticker === ticker && a.dir === dir && a.price === price);
}

// Quantité sans bruit de flottant (6 décimales max)
// Variation (en %) que le cours actuel doit faire pour atteindre un prix : (cible / actuel − 1) × 100. null si incalculable.
function oaGapPct(current: number, target: number) {
  return current > 0 && target > 0 && Number.isFinite(current) && Number.isFinite(target) ? (target / current - 1) * 100 : null;
}
function oaFmtQty(q: number) { return (Math.round(q * 1e6) / 1e6).toString(); }

// Identifiant unique (horodatage + aléa) ; now / rnd injectables pour les tests
function oaNewId(prefix: string, now = Date.now(), rnd = Math.random()) {
  return prefix + now.toString(36) + rnd.toString(36).slice(2, 6);
}
