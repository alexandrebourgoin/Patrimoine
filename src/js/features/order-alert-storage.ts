// Stockage des ordres limites et des alertes de prix : une clé localStorage par mode (démo / réel), comme le DCA.
//   patrimoine-orders-alerts-demo | patrimoine-orders-alerts-real  →  { orders: [...], alerts: [...] }
// Module sans dépendance (le « localStorage » est injecté) : testable seul.
// Règle de sécurité : des données illisibles ou invalides font LEVER une erreur à la lecture ET à l'écriture.
// On ne remplace jamais silencieusement par une liste vide (ce serait perdre les ordres de l'utilisateur).
// Anciennes clés (avant la séparation démo / réel) : patrimoine-orders et patrimoine-alerts, jamais supprimées ;
// leur reprise dans un mode est explicite (importLegacy).

interface StoredLimitOrder extends LimitOrder {
  id: string;
  createdAt?: number;
  updatedAt?: number;
}

interface StoredPriceAlert extends PriceAlert {
  ccy?: string;
  id: string;
  name?: string;
  createdAt?: number;
}

interface StoredOrdersAndAlerts {
  orders: StoredLimitOrder[];
  alerts: StoredPriceAlert[];
}

type StoredItemValidator<T> = (value: unknown) => value is T;

const STORE_ORDERS_ALERTS_PREFIX = 'patrimoine-orders-alerts-';
const STORE_ORDERS_LEGACY = 'patrimoine-orders';
const STORE_ALERTS_LEGACY = 'patrimoine-alerts';

const _oaRecord = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object';
const _oaPositive = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0;
const _oaId = (v: unknown): v is string => typeof v === 'string' && v !== '';
const _oaOptTime = (v: unknown) => v === undefined || (typeof v === 'number' && Number.isFinite(v));

// Un ordre : { id, accId, holdId, type:'BUY'|'SELL', qty>0, limit>0, createdAt?, updatedAt? }
// ou, pour un titre pas encore détenu, sec: { ticker, name?, ccy?, type?, country?, sector? } à la place de holdId (achat seulement)
function oaValidOrder(o: unknown): o is StoredLimitOrder {
  const sec = _oaRecord(o) ? o.sec : undefined;
  const secOk = _oaRecord(sec) && typeof sec.ticker === 'string' && sec.ticker.trim() !== '' && (o as Record<string, unknown>).type === 'BUY';
  return _oaRecord(o)
    && _oaId(o.id) && (_oaId(o.accId) || typeof o.accId === 'number') && (_oaId(o.holdId) || typeof o.holdId === 'number' || secOk)
    && (o.type === 'BUY' || o.type === 'SELL') && _oaPositive(o.qty) && _oaPositive(o.limit)
    && _oaOptTime(o.createdAt) && _oaOptTime(o.updatedAt);
}
// Une alerte : { id, ticker, name?, dir:'above'|'below', price>0, createdAt? }
function oaValidAlert(a: unknown): a is StoredPriceAlert {
  return _oaRecord(a)
    && _oaId(a.id) && _oaId(a.ticker) && (a.dir === 'above' || a.dir === 'below') && _oaPositive(a.price)
    && (a.name === undefined || typeof a.name === 'string') && _oaOptTime(a.createdAt);
}

function _oaCheckList<T extends { id: string }>(list: unknown, valid: StoredItemValidator<T>, label: string): T[] {
  if (!Array.isArray(list)) throw new Error(`${label} : liste attendue`);
  const seen = new Set<string>();
  list.forEach((x: unknown, i) => {
    if (!valid(x)) throw new Error(`${label} n°${i + 1} invalide`);
    if (seen.has(x.id)) throw new Error(`${label} : identifiant en double (${x.id})`);
    seen.add(x.id);
  });
  return list;
}
function _oaParse(raw: string, label: string): unknown {
  try { return JSON.parse(raw); } catch (e) { throw new Error(`${label} : JSON invalide`); }
}

function createOrderAlertStore(storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>, mode: 'demo' | 'real') {
  if (mode !== 'demo' && mode !== 'real') throw new Error('Mode inconnu : ' + mode);
  const key = STORE_ORDERS_ALERTS_PREFIX + mode;

  function read(): StoredOrdersAndAlerts {
    const raw = storage.getItem(key);
    if (raw === null || raw === undefined) return { orders: [], alerts: [] };
    const d = _oaParse(raw, 'Ordres et alertes');
    if (!_oaRecord(d)) throw new Error('Ordres et alertes : format inattendu');
    return {
      orders: _oaCheckList(d.orders, oaValidOrder, 'Ordre').map(o => ({ ...o })),
      alerts: _oaCheckList(d.alerts, oaValidAlert, 'Alerte').map(a => ({ ...a })),
    };
  }
  // Les deux listes sont toujours écrites ensemble : on relit d'abord (lève si corrompu) pour garder l'autre liste.
  function write(orders: readonly StoredLimitOrder[], alerts: readonly StoredPriceAlert[]) {
    _oaCheckList(orders, oaValidOrder, 'Ordre');
    _oaCheckList(alerts, oaValidAlert, 'Alerte');
    storage.setItem(key, JSON.stringify({ orders, alerts }));
  }
  function saveOrders(orders: readonly StoredLimitOrder[]) { write(orders, read().alerts); }
  function saveAlerts(alerts: readonly StoredPriceAlert[]) { write(read().orders, alerts); }

  function readLegacy(): StoredOrdersAndAlerts {
    const part = <T extends { id: string }>(k: string, valid: StoredItemValidator<T>, label: string): T[] => {
      const raw = storage.getItem(k);
      return raw === null || raw === undefined ? [] : _oaCheckList(_oaParse(raw, label), valid, label);
    };
    return { orders: part(STORE_ORDERS_LEGACY, oaValidOrder, 'Anciens ordres'), alerts: part(STORE_ALERTS_LEGACY, oaValidAlert, 'Anciennes alertes') };
  }
  // Copie les anciennes données dans CE mode. Refuse sans confirmation explicite et si le mode contient déjà des données.
  // Les anciennes clés ne sont jamais modifiées.
  function importLegacy({ confirmMode }: { confirmMode?: boolean } = {}) {
    if (confirmMode !== true) throw new Error('Confirmation du mode requise');
    const cur = read();
    if (cur.orders.length || cur.alerts.length) throw new Error('Ce mode contient déjà des ordres ou des alertes');
    const l = readLegacy();
    write(l.orders, l.alerts);
    return { orders: l.orders.length, alerts: l.alerts.length };
  }
  function clear() { storage.removeItem(key); }

  return { key, read, saveOrders, saveAlerts, readLegacy, importLegacy, clear };
}
