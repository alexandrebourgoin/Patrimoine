// Comptes liés à un service (API) : registre des services, clés sur l'appareil, appels par le proxy des cours, synchro.
// Un service s'inscrit dans LINKED_SERVICES (ex. js/services/etoro.ts). Écran et fenêtres : js/screens/linked.js.
// Appels : proxy des cours (PROXY_URL, proxy-worker.js), route ?api=<service>&call=<appel>, seuls les appels déclarés
// dans le proxy passent. Synchro : par le rafraîchissement des cours (fetchLivePrices, js/services/prices.ts).
// Les clés ne sont JAMAIS dans les données de l'app : stockage à part (LINKED_KEYS_STORE), hors du préfixe « patrimoine- »,
// donc jamais sauvegardées, exportées ni restaurées. Elles ne quittent l'appareil que vers le proxy, qui les transmet sans les garder.
// Dépend, À L'APPEL seulement, de S, PROXY_URL.

const LINKED_KEYS_STORE = 'mp-api-keys';     // { [accountId]: { …clés du service } } — volontairement hors « patrimoine-* »
const LINKED_SYNC_EVERY_MS = 3600 * 1000;    // au démarrage : synchro si la dernière date de plus d'1 h
// Services disponibles. Chaque entrée :
//   label, sub (ligne d'aide), bank (établissement proposé), currency (devise du compte, imposée),
//   keyLabel, keyPlaceholder, help (HTML : où trouver la clé),
//   keysFrom(saisie) → objet de clés rangé sur l'appareil, keysReady(clés) → bool,
//   sync(acc, { keys, quiet }) → true si réussi (sinon acc.sync.error renseigné), errorText(status) (optionnel)
type LinkedKeys = Record<string, string>;
interface LinkedSyncOptions { keys?: LinkedKeys | null; quiet?: boolean }
interface LinkedService {
  label: string;
  sub: string;
  bank: string;
  currency: string;
  keyLabel: string;
  keyPlaceholder: string;
  help: string;
  keysFrom(input: string): LinkedKeys;
  keysReady(keys: LinkedKeys | null): boolean;
  sync(account: AppAccount, options?: LinkedSyncOptions): Promise<boolean>;
  errorText?(status: number): string;
}

const LINKED_SERVICES: Record<string, LinkedService> = {};
// Affichés « bientôt » dans le choix du service, sans action
const LINKED_SOON = [{ label: 'Adresse crypto', sub: 'Bitcoin, Ethereum…', wallet: true }];   // active si js/screens/wallet.js est présent

function linkedService(acc: AppAccount | undefined | null): LinkedService | null { return (acc && acc.sync && LINKED_SERVICES[acc.sync.provider]) || null; }

// ── Clés (sur l'appareil uniquement) ──
function linkedKeysAll(storage = localStorage): Record<string, LinkedKeys> {
  try { const o = JSON.parse(storage.getItem(LINKED_KEYS_STORE) || '{}'); return o && typeof o === 'object' ? o : {}; } catch (e) { return {}; }
}
function linkedKeys(accId: string, storage = localStorage) { return linkedKeysAll(storage)[accId] || null; }
function linkedKeysSave(accId: string, keys: LinkedKeys, storage = localStorage) {
  const all = linkedKeysAll(storage), clean: LinkedKeys = {};
  Object.entries(keys || {}).forEach(([k, v]) => { clean[k] = String(v || '').trim(); });
  all[accId] = clean;
  storage.setItem(LINKED_KEYS_STORE, JSON.stringify(all));   // hors sauvegarde : clés d'API (secrets), jamais exportées
}
function linkedKeysDelete(accId: string, storage = localStorage) {
  const all = linkedKeysAll(storage); delete all[accId];
  storage.setItem(LINKED_KEYS_STORE, JSON.stringify(all));   // hors sauvegarde : clés d'API (secrets), jamais exportées
}
// Efface les clés de tous les comptes qui ne sont pas dans keepIds (réinitialisation, restauration d'une sauvegarde)
function linkedKeysPrune(keepIds: readonly string[], storage = localStorage) {
  const keep = new Set(keepIds || []), all = linkedKeysAll(storage);
  let n = 0;
  Object.keys(all).forEach(id => { if (!keep.has(id)) { delete all[id]; n++; } });
  if (n) storage.setItem(LINKED_KEYS_STORE, JSON.stringify(all));   // hors sauvegarde : clés d'API (secrets), jamais exportées
  return n;
}
// Clé affichée masquée : seulement les 4 derniers caractères (un secret ne s'affiche jamais en partie haute)
function linkedMask(k: string) { k = String(k || ''); return k.length > 10 ? '••••' + k.slice(-4) : (k ? '••••' : ''); }

// ── Lecture seule ──
// Un compte lié est écrasé à chaque synchro (positions, mouvements, liquidités) : toute saisie serait perdue.
// Les points d'entrée d'écriture (fiches, import CSV…) appellent linkedGuard(acc) et s'arrêtent s'il renvoie true.
function accReadOnly(acc: AppAccount | undefined | null) { return !!(acc && acc.sync); }
function linkedGuard(acc: AppAccount | undefined | null) {
  if (!accReadOnly(acc)) return false;
  const svc = linkedService(acc);
  if (typeof toast === 'function') toast(`Compte géré par ${svc ? svc.label : 'un service'} (lecture seule)`);
  return true;
}

// ── Réseau ──
// Message clair pour chaque échec (affiché sur le compte et dans « À surveiller »)
function linkedErrorText(id: string, status: number, retryAfter?: string | null) {
  const s = LINKED_SERVICES[id], name = s?.label || id;
  const own = s?.errorText?.(status);
  if (own) return own;
  if (status === 401) return `Clé refusée par ${name} : vérifiez la clé`;
  if (status === 403) return `Accès refusé par ${name} : la clé doit avoir le droit de lecture`;
  if (status === 429) return `Trop de requêtes vers ${name} : réessayez dans ${retryAfter || 60} s`;
  // 0 : réseau coupé, ou proxy des cours pas encore redéployé avec ce service (le pré-vol CORS des clés échoue)
  if (status === 0) return `${name} injoignable : vérifiez votre connexion, ou le proxy des cours n'a pas encore ce service`;
  if (status === 400 || status === 404) return `Le proxy des cours ne connaît pas encore ${name} (à redéployer)`;
  return `Erreur ${name} (${status})`;
}
// GET <PROXY_URL>?api=<id>&call=<appel>[&params] avec les en-têtes du service
async function linkedGet<T>(id: string, call: string, params: string, headers: HeadersInit): Promise<T> {
  let r;
  try {
    r = await fetch(`${PROXY_URL}?api=${encodeURIComponent(id)}&call=${encodeURIComponent(call)}${params ? '&' + params : ''}`, { headers });
  } catch (e) { const err = new Error(linkedErrorText(id, 0)); throw Object.assign(err, { status: 0 }); }
  if (!r.ok) { const err = new Error(linkedErrorText(id, r.status, r.headers.get('Retry-After'))); throw Object.assign(err, { status: r.status }); }
  return r.json();
}

// ── Synchro ──
// Comptes liés à synchroniser au démarrage (dernière synchro de plus d'1 h, ou jamais)
function linkedDue(accounts: readonly AppAccount[], now = Date.now()) {
  return (accounts || []).filter(a => linkedService(a) && (!a.sync!.lastSync || now - a.sync!.lastSync > LINKED_SYNC_EVERY_MS));
}
// Appelé par fetchLivePrices() : synchronise tous les comptes liés → { synced, failed } (nombre de comptes)
async function linkedSyncAll() {
  const out = { synced: 0, failed: 0 };
  if (S.isDemo) return out;
  for (const acc of S.accounts.filter(linkedService)) {
    if (await linkedService(acc)!.sync(acc, { quiet: true })) out.synced++; else out.failed++;
  }
  return out;
}
