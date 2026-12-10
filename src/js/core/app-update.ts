// Mise à jour de l application : « Rechercher une mise à jour » (forceAppUpdate) + enregistrement du service worker.
// Le service worker sert les fichiers de l app depuis le cache de SA version (cache-first, voir sw.js) : une nouvelle
// version n apparaît que quand le nouveau service worker s installe. Il précharge TOUS les fichiers en contournant le
// cache HTTP, puis prend la main (skipWaiting + clients.claim).
//
// Deux causes de « mise à jour qui ne recharge pas correctement », corrigées ici :
//  1. La page ouverte continuait d exécuter l ancien code après l installation du nouveau SW : rien n écoutait
//     controllerchange. → on recharge une fois quand le nouveau SW prend la main (différé si une fenêtre est ouverte).
//  2. « Rechercher une mise à jour » désinscrivait le SW et vidait ses caches avant de recharger : la page se
//     rechargeait alors depuis le cache HTTP du navigateur (GitHub Pages : jusqu à 10 min), d où un mélange de
//     fichiers anciens et nouveaux. → on demande au SW de se mettre à jour (reg.update), il précharge la nouvelle
//     version d un bloc, et on recharge quand il prend la main.
// Le navigateur ne revérifie sw.js qu à la navigation : on le relance aussi au retour sur l app (PWA restée ouverte).
//  3. Rechargement COMPLET garanti après une mise à jour (Julien, 01/12 : menu du bas perdu de temps en temps après une
//     mise à jour) : la page ne doit jamais continuer avec le code d une version alors que le service worker en sert une
//     autre. → recharge dès qu une fenêtre ouverte se ferme (plus seulement au prochain passage en arrière-plan), et
//     contrôle au démarrage, au retour sur l app et au retour depuis le cache de navigation (pageshow) : si le cache de
//     la version de la page n existe plus alors qu un autre existe, la page est périmée → rechargement (une fois).
//  4. Message « Mise à jour en cours… » (puis « Mise à jour effectuée ») : un redémarrage qui arrive tout seul au lancement
//     déroutait. L écran de message apparaît dès que la nouvelle version commence à s installer (sauf fenêtre de saisie
//     ouverte), reste jusqu au rechargement, et le rechargement affiche brièvement « effectuée » (repère dans
//     window.name, comme la garde anti-boucle : propre à l onglet, rien dans les données ni dans le stockage).
// localStorage (comptes, réglages, DCA, immobilier…) n est jamais touché.

let _updating = false;
let _swReg: ServiceWorkerRegistration | null = null;
let _reloadPending: boolean | "done" = false;
// Au premier lancement il n y a pas encore de SW : sa prise de contrôle ne doit pas recharger la page.
const _swHadController = typeof navigator !== 'undefined' && !!navigator.serviceWorker?.controller;

// ── Message de mise à jour (#update-overlay, styles dans mon-patrimoine.css) ──
// Jetons « préfixe:valeur » séparés par | dans window.name (conservé au rechargement de l onglet) : garde anti-boucle et
// repère de mise à jour y cohabitent. v absent = lecture ; v vide = suppression du jeton.
function _nameTok(p: string, v?: string | null) {
  try {
    const all = String(window.name || '').split('|').filter(Boolean);
    if (v === undefined) { const t = all.find(x => x.startsWith(p + ':')); return t ? t.slice(p.length + 1) : null; }
    const rest = all.filter(x => !x.startsWith(p + ':'));
    if (v) rest.push(p + ':' + v);
    window.name = rest.join('|');
  } catch (e) { return null; }
}
const _UPD_KEY = 'updated-from';
let _updTimer: number | undefined;
function _updHide() {
  clearTimeout(_updTimer); _updTimer = undefined;
  try {
    const el = document.getElementById('update-overlay');
    if (!el) return;
    el.classList.add('out');
    setTimeout(() => el.remove(), 250);
  } catch (e) {}
}
// done = false : « en cours » (roue) ; true : « effectuée » (coche). Sans effet si le DOM n est pas disponible.
function _updShow(done: boolean, sub: string) {
  try {
    let el = document.getElementById('update-overlay');
    if (!el) {
      el = document.createElement('div');
      el.id = 'update-overlay';
      el.setAttribute('role', 'status');
      el.setAttribute('aria-live', 'polite');
      (document.body || document.documentElement).appendChild(el);
    }
    el.classList.remove('out');
    el.innerHTML = '<div class="upd-box"><div class="upd-ico' + (done ? ' ok' : '') + '">' + (done ? '✓' : '<span class="upd-spin"></span>') + '</div>'
      + '<div class="upd-title">' + (done ? 'Mise à jour effectuée' : 'Mise à jour en cours…') + '</div>'
      + '<div class="upd-sub">' + (sub || '') + '</div></div>';
    clearTimeout(_updTimer);
    _updTimer = setTimeout(_updHide, done ? 1600 : 20000);   // garde-fou : jamais d écran bloqué si l installation traîne
  } catch (e) {}
}
// Repère laissé juste avant un rechargement dû à une mise à jour : la page suivante annonce « effectuée »
function _updMark() { _nameTok(_UPD_KEY, typeof APP_VERSION === 'string' ? APP_VERSION : '?'); }

// Une fenêtre de saisie ouverte (modale, tiroir) : on ne recharge pas sous les doigts de l utilisateur.
function _appBusy() {
  return !!document.querySelector('.add-modal.show, [id$="-sheet"].show, .drawer.show, #drawer.show');
}
let _reloadWait: number | undefined;
function _reloadForNewVersion() {
  if (_reloadPending === 'done') return;
  if (_appBusy() && !_updating) {                                     // rechargé dès la fermeture de la fenêtre
    _reloadPending = true;
    if (!_reloadWait) _reloadWait = setInterval(() => { if (!_appBusy()) { clearInterval(_reloadWait); _reloadWait = undefined; _reloadForNewVersion(); } }, 1000);
    return;
  }
  if (_reloadWait) { clearInterval(_reloadWait); _reloadWait = undefined; }
  _reloadPending = 'done';
  _updMark();
  _updShow(false, 'L’application va redémarrer');
  location.reload();
}

// Page périmée : le service worker a déjà remplacé le cache de la version de la page.
// Garde anti-boucle si le cache reste introuvable après le rechargement (ex. version et cache non alignés) : notée dans
// window.name (jeton stale-reload), conservé par l onglet au rechargement (l état de l historique est réécrit par
// back-handler.js au démarrage) — aucun stockage, rien à sauvegarder.
// APP_VERSION est défini par version.ts, chargé APRÈS ce fichier : lu à l appel.
function _appCache() {
  return document.documentElement?.dataset?.appCache || (typeof APP_VERSION === 'string' ? 'patrimoine-v' + APP_VERSION.split('.')[2] : null);
}
function _staleGuard(v?: string | null) {
  return _nameTok('stale-reload', v);
}
async function _checkStalePage() {
  const _APP_CACHE = _appCache();
  if (!_APP_CACHE || _reloadPending === 'done' || typeof caches === 'undefined' || !navigator.serviceWorker?.controller) return false;
  let keys;
  try { keys = await caches.keys(); } catch (e) { return false; }
  const mine = keys.filter(k => /^patrimoine-v\d+(?:-[a-f0-9]{16})?$/.test(k));
  if (!mine.length || mine.includes(_APP_CACHE)) { if (_staleGuard()) _staleGuard(null); return false; }
  if (_staleGuard() === _APP_CACHE) return false;   // déjà rechargée pour cette version : on ne boucle pas
  _staleGuard(_APP_CACHE);
  _reloadForNewVersion();
  return true;
}

async function forceAppUpdate() {
  if (_updating) return;
  _updating = true;
  toast('Recherche de mise à jour…');
  let remote = null;
  let remoteCache = null;
  try {
    const probe = window.PATRIMOINE_DEV ? './version.ts' : './mon-patrimoine.js';
    const r = await fetch(probe + '?_=' + Date.now(), { cache: 'no-store' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const marker = await r.text();
    remoteCache = marker.match(/APP_CACHE\s*=\s*'([^']+)'/)?.[1];
    remote = marker.match(/APP_VERSION\s*=\s*(['"])([^'"]+)\1/)?.[2];
  } catch (e) {
    // Hors ligne : on ne touche surtout pas au cache, il sert au fonctionnement sans réseau
    toast('Hors ligne : impossible de vérifier la mise à jour');
    _updating = false;
    return;
  }
  // Même version que celle en ligne : rien à faire, on ne recharge pas pour rien
  if (remote === APP_VERSION && (!remoteCache || remoteCache === _appCache())) {
    toast(`Déjà à jour (version ${APP_VERSION}) ✓`);
    _updating = false;
    return;
  }
  toast(remote === APP_VERSION ? 'Installation de la mise à jour…' : remote ? `Mise à jour ${APP_VERSION} → ${remote}…` : 'Version en ligne illisible — rechargement…');
  const reg = _swReg || await navigator.serviceWorker?.getRegistration?.().catch(() => null);
  if (!reg) { setTimeout(() => location.reload(), 700); return; }   // pas de SW : simple rechargement
  try {
    await reg.update();                       // installe le nouveau SW ; controllerchange recharge la page
  } catch (e) {
    toast('Mise à jour impossible pour le moment, réessayez');
    _updating = false;
    return;
  }
  // SW déjà à jour (navigateur en avance sur la page) ou installation lente : rechargement de secours
  setTimeout(() => { if (_reloadPending !== 'done') _reloadForNewVersion(); }, 8000);
}

// ═══════════════════════════════════════════════
// SERVICE WORKER (PWA)
// ═══════════════════════════════════════════════
if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator && !window.PATRIMOINE_DEV) {
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (_swHadController || _updating) _reloadForNewVersion();
  });
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js')
      .then(reg => {
        _swReg = reg; console.log('[SW] Registered, scope:', reg.scope);
        // Nouvelle version qui s installe alors qu une ancienne est en service : on prévient avant le redémarrage
        reg.addEventListener?.('updatefound', () => {
          const w = reg.installing;
          if (!w || !navigator.serviceWorker.controller || _appBusy()) return;
          _updShow(false, 'L’application va redémarrer');
          w.addEventListener('statechange', () => { if (w.state === 'redundant') _updHide(); });   // installation échouée : on reste sur l ancienne
        });
      })
      .catch(err => console.warn('[SW] Registration failed:', err));
    _checkStalePage();
  });
  // Retour depuis le cache de navigation (page figée puis restaurée) : elle a pu manquer la prise de contrôle
  window.addEventListener('pageshow', e => { if (e && e.persisted) _checkStalePage(); });
  document.addEventListener('visibilitychange', () => {
    if (_reloadPending === true && !_appBusy()) { _reloadForNewVersion(); return; }
    if (!document.hidden) {
      _checkStalePage();
      _swReg?.update?.().catch(() => {});   // PWA restée ouverte : y a-t-il une nouvelle version ?
    }
  });
}

// Après un rechargement dû à une mise à jour : « Mise à jour effectuée » un instant (affiché tout de suite, avant le
// premier rendu ; APP_VERSION, défini par version.ts chargé après ce fichier, est lu au tour suivant).
try {
  const _from = _nameTok(_UPD_KEY);
  if (_from != null) {
    _nameTok(_UPD_KEY, '');
    _updShow(true, '');
    setTimeout(() => {
      if (typeof APP_VERSION === 'string' && _from !== APP_VERSION) {
        const sub = document.querySelector('#update-overlay .upd-sub');
        if (sub) sub.textContent = _from && _from !== '?' ? 'Version ' + _from + ' → ' + APP_VERSION : 'Version ' + APP_VERSION;
      } else _updHide();   // même version : rien à annoncer
    }, 0);
  }
} catch (e) {}
