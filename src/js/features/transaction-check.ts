// Contrôle chronologique des mouvements d'un titre : aucune vente ne doit dépasser la quantité détenue À SA DATE,
// que ce soit à l'ajout, à la modification ou à la suppression d'un mouvement (supprimer un achat peut rendre une vente
// ultérieure impossible). Fonctions pures : elles reçoivent la liste des mouvements et renvoient un message d'erreur ou null.
// L'ordre rejoué est celui de recalcHolding (PU.sortTx : à date égale, achats avant ventes, ordre de saisie conservé).
// Un historique DÉJÀ incohérent (anciennes données) ne bloque pas les autres modifications : seule une NOUVELLE vente
// excessive est refusée.
// Dépend de PU (utils.js) et, à l'appel seulement, de fmtDate (mon-patrimoine.js).

interface HoldingTransaction {
  date: string;
  type: 'BUY' | 'SELL' | 'DIV';
  qty: number;
}

interface Oversell {
  date: string;
  qty: number;
  held: number;
}

interface PortfolioUtils {
  oversells(transactions: readonly HoldingTransaction[]): Oversell[];
}

declare const PU: PortfolioUtils;
declare function fmtDate(date: string): string;

const _txQty = (q: number) => (Math.round(q * 1e6) / 1e6).toString();
const _txKey = (v: Oversell) => v.date + '|' + v.qty;

// Première vente excessive introduite par le changement (absente de l'historique avant), ou null
function txNewOversell(before: readonly HoldingTransaction[], after: readonly HoldingTransaction[]): Oversell | null {
  const known = new Set(PU.oversells(before).map(_txKey));
  return PU.oversells(after).find(v => !known.has(_txKey(v))) || null;
}
function _txError(before: readonly HoldingTransaction[], after: readonly HoldingTransaction[], prefix: string): string | null {
  const v = txNewOversell(before, after);
  return v ? `${prefix} : la vente du ${fmtDate(v.date)} (${_txQty(v.qty)}) dépasserait les ${_txQty(v.held)} titre(s) détenus à cette date` : null;
}

function txCheckAdd(list: readonly HoldingTransaction[], tx: HoldingTransaction) { return _txError(list, [...list, tx], 'Vente impossible'); }
function txCheckEdit(list: readonly HoldingTransaction[], idx: number, tx: HoldingTransaction) { return _txError(list, list.map((t, i) => (i === idx ? tx : t)), 'Modification impossible'); }
function txCheckDelete(list: readonly HoldingTransaction[], idx: number) { return _txError(list, list.filter((_, i) => i !== idx), 'Suppression impossible'); }
