// Sauvegarde complète des données : export, restauration, date de la dernière sauvegarde et rappel.
//
// Principe « toujours à jour » : la sauvegarde contient TOUTES les clés localStorage « patrimoine-* », sauf la liste
// d'exclusion ci-dessous (caches recalculables et données techniques). Un nouveau module qui range ses données sous
// ce préfixe est donc sauvegardé et restauré sans rien changer ici. tests/features/backup.test.js vérifie que chaque
// clé « patrimoine-… » du code est soit sauvegardée, soit exclue ici avec une raison.
//
// Réglages : les secrets et les réglages propres à l'appareil (clés d'API, code de verrouillage) ne sortent jamais
// dans le fichier ; à la restauration, ceux de l'appareil sont conservés.
// Fonctions pures sur un objet « storage » (localStorage ou faux stockage des tests). L'interface est en bas du fichier.

const BACKUP_APP = 'mon-patrimoine';
const BACKUP_FORMAT = 2;
const BACKUP_PREFIX = 'patrimoine-';
const BACKUP_META_KEY = 'patrimoine-backup-meta';        // { lastBackupAt } : jamais exporté
const BACKUP_REMIND_DAYS = 10;
const BACKUP_EXCLUDE = {
  'patrimoine-prices':  'cache des cours, rechargé en ligne',
  'patrimoine-history': 'cache des historiques de cours, rechargé en ligne',
  'patrimoine-bglog':   'journal de débogage',
  'patrimoine-version': 'dernière version vue (fenêtre Nouveautés)',
  [BACKUP_META_KEY]:    'date de la dernière sauvegarde de CET appareil',
};
const SETTINGS_PRIVATE_FIELDS = ['priceApiKey', 'fmpApiKey', 'lockEnabled', 'lockHash', 'lockSalt', 'lockBio', 'lockBioId', 'lockDelay', 'lockFails', 'lockUntil'];
const _BK_SETTINGS = 'patrimoine-settings';

type BackupTarget = keyof typeof BACKUP_TARGETS;
interface BackupDocument {
  app: string;
  format: number;
  exportedAt?: string;
  data: Record<string, string>;
  accounts?: unknown;
}

interface Window {
  showSaveFilePicker?: (options: {
    suggestedName: string; id: string; types: { description: string; accept: Record<string, string[]> }[];
  }) => Promise<{ createWritable(): Promise<{ write(blob: Blob): Promise<void>; close(): Promise<void> }> }>;
}

function _bkKeys(storage: Storage) {
  const out = [];
  for (let i = 0; i < storage.length; i++) {
    const k = storage.key(i);
    if (k && k.startsWith(BACKUP_PREFIX) && !(k in BACKUP_EXCLUDE)) out.push(k);
  }
  return out.sort();
}
function _bkJson<T = Record<string, unknown>>(raw: string | null | undefined): T | null { try { return JSON.parse(raw!); } catch (e) { return null; } }

// Réglages sans les champs privés. Illisibles : non exportés (null).
function _bkPublicSettings(raw: string) {
  const s = _bkJson(raw);
  if (!s || typeof s !== 'object') return null;
  SETTINGS_PRIVATE_FIELDS.forEach(f => { delete s[f]; });
  return JSON.stringify(s);
}

function buildBackup(storage: Storage, now = Date.now(), appVersion = '') {
  const data: Record<string, string> = {};
  _bkKeys(storage).forEach(k => {
    const raw = storage.getItem(k);
    if (raw === null) return;
    if (k === _BK_SETTINGS) { const pub = _bkPublicSettings(raw); if (pub !== null) data[k] = pub; return; }
    data[k] = raw;                                   // contenu brut : rien n'est réinterprété ni perdu
  });
  return { app: BACKUP_APP, format: BACKUP_FORMAT, appVersion, exportedAt: new Date(now).toISOString(), data };
}

// Présente les comptes du fichier par mode avant la confirmation.
function readBackupFile(text: string) {
  const b = _bkJson<BackupDocument>(text);
  if (!b || typeof b !== 'object') throw new Error('Fichier illisible : ce n\'est pas une sauvegarde JSON');
  if (b.app !== BACKUP_APP || typeof b.data !== 'object' || b.data === null) {
    if (Array.isArray(b.accounts)) throw new Error('Ancien format d\'export (avant la version 1.11.114) : restauration non prise en charge');
    throw new Error('Ce fichier n\'est pas une sauvegarde de Mon patrimoine');
  }
  if (b.format > BACKUP_FORMAT) throw new Error('Sauvegarde faite par une version plus récente de l\'application : mettez-la à jour');
  if (!Number.isInteger(b.format) || b.format < 1 || Array.isArray(b.data)) throw new Error('Format de sauvegarde invalide');
  const { data, counts } = validateBackupData(b.data);
  return { backup: { ...b, data }, counts };
}

function validateBackupData(rawData: Record<string, string>) {
  const keys = Object.keys(rawData);
  if (!keys.length) throw new Error('Sauvegarde vide');
  for (const k of keys) {
    if (!k.startsWith(BACKUP_PREFIX) || typeof rawData[k] !== 'string') throw new Error('Sauvegarde corrompue (' + k + ')');
  }
  const isRecord = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value);
  const recordList = (value: unknown): value is Record<string, unknown>[] => Array.isArray(value) && value.every(isRecord);
  const data = { ...rawData };
  const counts = { real: 0, demo: 0 };
  // Quand un mode est actif, sa valeur remplace son ancienne copie.
  for (const key of ['patrimoine-accounts-real', 'patrimoine-accounts-demo', 'patrimoine-data', 'patrimoine-accounts', _BK_SETTINGS]) {
    if (!(key in data)) continue;
    const value = _bkJson(data[key]);
    const invalid: () => never = () => { throw new Error('Bloc de sauvegarde illisible (' + key + ')'); };
    const slot = key === 'patrimoine-accounts-real' || key === 'patrimoine-accounts-demo';
    const legacy = key === 'patrimoine-data';
    const bareAccounts = (slot || key === 'patrimoine-accounts') && Array.isArray(value);
    if (!isRecord(value) && !bareAccounts) invalid();
    if (key === _BK_SETTINGS) continue;
    if (value && 'isDemo' in value && typeof value.isDemo !== 'boolean') invalid();
    // L'ancien bloc mixte pouvait ne contenir que les préférences.
    const emptyRecord = isRecord(value) && !('accounts' in value) && (legacy || !Object.keys(value).length);
    const accounts = bareAccounts ? value : emptyRecord ? [] : value!.accounts;
    if (!recordList(accounts)) invalid();
    // Le démarrage et le changement de mode lisent un objet avec « accounts ».
    if (bareAccounts) data[key] = JSON.stringify({ accounts, isDemo: key === 'patrimoine-accounts-demo' });
    for (const a of accounts) {
      if (a.holdings !== undefined && !recordList(a.holdings)) invalid();
      if (a.cashflows !== undefined && !recordList(a.cashflows)) invalid();
      for (const h of a.holdings || []) {
        if (h.transactions !== undefined && !recordList(h.transactions)) invalid();
      }
    }
    if (legacy && (emptyRecord || 'patrimoine-accounts' in data)) continue;
    // Sans indicateur, le démarrage historique utilise le mode démo.
    const demo = slot ? key === 'patrimoine-accounts-demo' : !bareAccounts && value!.isDemo !== false;
    counts[demo ? 'demo' : 'real'] = accounts.length;
  }
  return { data, counts };
}

function parseBackup(text: string) {
  return readBackupFile(text).backup;
}

// Après une restauration : les clés des comptes liés (js/services/linked.ts, hors sauvegarde) ne sont gardées que pour
// les comptes restaurés (ids des trois emplacements : actif, démo, réel). Les autres seraient des clés orphelines.
function _bkPruneLinkedKeys(storage: Storage) {
  if (typeof linkedKeysPrune !== 'function') return;
  const ids: string[] = [];
  ['patrimoine-accounts', 'patrimoine-accounts-demo', 'patrimoine-accounts-real'].forEach(k => {
    const o = _bkJson<{ id: string }[] | { accounts?: { id: string }[] }>(storage.getItem(k));
    (Array.isArray(o) ? o : (o && o.accounts) || []).forEach(a => { if (a && a.id) ids.push(a.id); });
  });
  try { linkedKeysPrune(ids, storage); } catch (e) {}
}

// Remplace les données de l'appareil par celles de la sauvegarde. Les clés exclues (caches…) et les réglages privés
// de l'appareil sont conservés. Renvoie le nombre de clés restaurées.
function restoreBackup(storage: Storage, backup: { data: Record<string, string> }) {
  backup = { data: validateBackupData(backup.data).data };
  // Même un fichier sans préférences doit passer par la conservation des champs privés.
  if (!(_BK_SETTINGS in backup.data) && storage.getItem(_BK_SETTINGS) !== null) backup.data[_BK_SETTINGS] = '{}';
  const current = _bkJson(storage.getItem(_BK_SETTINGS)) || {};
  const previous = new Map(_bkKeys(storage).map(key => [key, storage.getItem(key)]));
  const next = new Map(Object.entries(backup.data).filter(([key]) => !(key in BACKUP_EXCLUDE)));
  if (next.has(_BK_SETTINGS)) {
    const settings = _bkJson(next.get(_BK_SETTINGS)) || {};
    SETTINGS_PRIVATE_FIELDS.forEach(f => { if (f in current) settings[f] = current[f]; else delete settings[f]; });
    next.set(_BK_SETTINGS, JSON.stringify(settings));
  }

  // setItem est atomique pour une clé. Mémoriser chaque changement réussi pour
  // pouvoir revenir en arrière si une écriture ultérieure dépasse le quota.
  const changed = [];
  try {
    for (const [key, value] of next) {
      if (previous.get(key) === value) continue;
      storage.setItem(key, value);
      changed.push(key);
    }
    for (const key of previous.keys()) {
      if (next.has(key)) continue;
      storage.removeItem(key);
      changed.push(key);
    }
  } catch (error) {
    for (const key of changed.reverse()) {
      if (previous.has(key)) storage.setItem(key, previous.get(key)!);
      else storage.removeItem(key);
    }
    throw error;
  }
  _bkPruneLinkedKeys(storage);
  return Object.keys(backup.data).length;
}

function lastBackupAt(storage: Storage) {
  const t = (_bkJson(storage.getItem(BACKUP_META_KEY)) || {}).lastBackupAt;
  return typeof t === 'number' && Number.isFinite(t) && t > 0 ? t : null;
}
function markBackup(storage: Storage, now = Date.now()) {
  try { storage.setItem(BACKUP_META_KEY, JSON.stringify({ lastBackupAt: now })); } catch (e) {}
}
// Rappel : jamais sauvegardé, ou dernière sauvegarde de plus de 10 jours (une date future compte comme inconnue).
function backupDue(storage: Storage, now = Date.now()) {
  const t = lastBackupAt(storage);
  return t === null || t > now || now - t > BACKUP_REMIND_DAYS * 86400000;
}
function backupAgeLabel(storage: Storage, now = Date.now()) {
  const t = lastBackupAt(storage);
  if (t === null || t > now) return 'Jamais sauvegardé sur cet appareil';
  const d = Math.floor((now - t) / 86400000);
  return 'Dernière sauvegarde : ' + (d === 0 ? 'aujourd\'hui' : d === 1 ? 'hier' : 'il y a ' + d + ' jours');
}

// ═══════════════════════════════════════════════
// INTERFACE (dépend, à l'appel seulement, de S, toast, APP_VERSION, openConfirm, registerModal, renderScreen)
// ═══════════════════════════════════════════════

// Destinations proposées pour le fichier de sauvegarde, selon ce que permet l'appareil (env : window / navigator,
// injectable pour les tests). Une fenêtre les liste ; chaque choix est un toucher (les navigateurs l'exigent).
//  - share  : menu de partage du téléphone (OneDrive, Gmail, Drive, Fichiers…). Chrome n'accepte de partager que
//             certains types de fichiers (pas .json) : le fichier part en .txt (même contenu, restaurable tel quel).
//  - folder : « Enregistrer sous » (Chrome / Edge sur ordinateur) : n'importe quel dossier, OneDrive synchronisé compris ;
//             le navigateur rouvre le dernier dossier choisi.
//  - download : téléchargement dans le dossier Téléchargements de l'appareil (toujours possible).
const BACKUP_TARGETS = {
  share:    { label: 'Envoyer ou partager', sub: 'OneDrive, Gmail, Drive, Fichiers…' },
  folder:   { label: 'Choisir un dossier', sub: 'OneDrive ou tout dossier de l\'ordinateur' },
  download: { label: 'Télécharger', sub: 'Dossier Téléchargements de l\'appareil' },
};
function backupFileName(now: number, ext = 'json') { return `patrimoine-sauvegarde-${new Date(now).toLocaleDateString('sv-SE')}.${ext}`; }
function backupTargets(env: { window: Pick<Window, 'showSaveFilePicker'>; navigator: Partial<Pick<Navigator, 'share' | 'canShare'>> } = { window: typeof window !== 'undefined' ? window : {}, navigator: typeof navigator !== 'undefined' ? navigator : {} }) {
  const out: BackupTarget[] = [];
  try {
    const probe = typeof File === 'function' ? new File(['{}'], 'test.txt', { type: 'text/plain' }) : null;
    if (probe && typeof env.navigator.share === 'function' && env.navigator.canShare?.({ files: [probe] })) out.push('share');
  } catch (e) {}
  if (typeof env.window.showSaveFilePicker === 'function') out.push('folder');
  out.push('download');
  return out;
}

// Enregistre le fichier vers la destination choisie. Renvoie true si c'est fait, false si l'utilisateur a annulé.
async function saveBackupFile(json: string, now: number, target: BackupTarget) {
  if (target === 'share') {
    const file = new File([json], backupFileName(now, 'txt'), { type: 'text/plain' });
    try { await navigator.share({ files: [file], title: 'Sauvegarde Mon patrimoine' }); return true; }
    catch (e) { if ((e as Error | null)?.name === 'AbortError') return false; throw e; }
  }
  const blob = new Blob([json], { type: 'application/json' });
  if (target === 'folder') {
    try {
      const h = await window.showSaveFilePicker!({
        suggestedName: backupFileName(now), id: 'patrimoine-sauvegarde',
        types: [{ description: 'Sauvegarde Mon patrimoine', accept: { 'application/json': ['.json'] } }],
      });
      const w = await h.createWritable();
      await w.write(blob); await w.close();
      return true;
    } catch (e) { if ((e as Error | null)?.name === 'AbortError') return false; throw e; }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = backupFileName(now);
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return true;
}

// Fenêtre « Sauvegarder mes données » : une ligne par destination possible sur cet appareil.
function backupSheetHTML(targets: readonly BackupTarget[]) {
  return targets.map(t => `<button type="button" class="bk-target" data-target="${t}">
    <span class="bk-name">${BACKUP_TARGETS[t].label}</span><span class="bk-sub">${BACKUP_TARGETS[t].sub}</span></button>`).join('');
}
function runBackup() {
  document.getElementById('bk-list')!.innerHTML = backupSheetHTML(backupTargets());
  document.getElementById('bk-age')!.textContent = S.accountsSavePending
    ? 'Sauvegarde de secours : le fichier inclura les modifications des comptes encore en mémoire.'
    : backupAgeLabel(localStorage);
  document.getElementById('bk-bg')!.classList.add('show');
  document.getElementById('bk-sheet')!.classList.add('show');
}
function closeBackupSheet() {
  document.getElementById('bk-bg')!.classList.remove('show');
  document.getElementById('bk-sheet')!.classList.remove('show');
}
async function backupTo(target: BackupTarget) {
  const now = Date.now();
  let json;
  try {
    const backup = buildBackup(localStorage, now, APP_VERSION);
    if (S.accountsSavePending) backup.data[STORE_ACCOUNTS] = JSON.stringify(activeAccountsRecord());
    json = JSON.stringify(backup, null, 2);
  } catch (e) { toast('Préparation de la sauvegarde impossible : ' + ((e as Error | null)?.message || e)); return false; }
  let ok;
  try { ok = await saveBackupFile(json, now, target); }
  catch (e) { toast('Enregistrement impossible : ' + ((e as Error | null)?.message || e) + '. Essayez « Télécharger ».'); return false; }
  if (!ok) { toast('Sauvegarde annulée'); return false; }
  closeBackupSheet();
  markBackup(localStorage, Date.now());
  toast(target === 'share' ? 'Sauvegarde envoyée ✓' : 'Sauvegarde enregistrée ✓');
  if (S.screen === 'settings') renderScreen('settings');
  return true;
}

// Restauration depuis un fichier choisi par l'utilisateur (input #backup-file de mon-patrimoine.html).
function restoreBackupFromFile(file?: File | null) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    let b, counts;
    try { ({ backup: b, counts } = readBackupFile(String(reader.result))); }
    catch (e) { toast((e as Error).message); return; }
    const when = b.exportedAt ? new Date(b.exportedAt).toLocaleDateString('fr-FR') : 'date inconnue';
    const n = (count: number) => `${count} compte${count > 1 ? 's' : ''}`;
    openConfirm(`Remplacer toutes les données de cet appareil par la sauvegarde du ${when} ? Mode réel : ${n(counts.real)}. Mode démo : ${n(counts.demo)}. Faites d'abord une sauvegarde si vous voulez garder les données actuelles.`, () => {
      try { restoreBackup(localStorage, b); }
      catch (e) { toast('Restauration impossible : ' + ((e as Error | null)?.message || e)); return; }
      toast('Sauvegarde restaurée ✓ — rechargement…');
      setTimeout(() => location.reload(), 700);
    }, 'Restaurer');
  };
  reader.onerror = () => toast('Fichier illisible');
  reader.readAsText(file);
}

// Menu ☰ : date de la dernière sauvegarde, toujours visible (en rouge au-delà de 10 jours) ; un toucher sauvegarde.
function drawerBackupRow() {
  const due = !S.isDemo && backupDue(localStorage);
  return `<div class="dr-row" id="js-drawer-backup"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z"/></svg>
    <span class="dr-lbl">Sauvegarder mes données<span class="dr-sub${due ? ' due' : ''}">${backupAgeLabel(localStorage)}</span></span></div>`;
}

// Rappel à l'ouverture (mode réel uniquement) : proposé tant que la dernière sauvegarde a plus de 10 jours.
function openBackupReminder() {
  const t = lastBackupAt(localStorage);
  document.getElementById('backup-remind-msg')!.textContent = t === null
    ? 'Vous n\'avez encore jamais sauvegardé vos données sur cet appareil. Enregistrez une copie (OneDrive, Drive, Fichiers…) pour ne rien perdre.'
    : `Votre dernière sauvegarde date de ${Math.floor((Date.now() - t) / 86400000)} jours. Enregistrez une nouvelle copie pour ne rien perdre.`;
  document.getElementById('backup-remind-bg')!.classList.add('show');
  document.getElementById('backup-remind-sheet')!.classList.add('show');
}
function closeBackupReminder() {
  document.getElementById('backup-remind-bg')!.classList.remove('show');
  document.getElementById('backup-remind-sheet')!.classList.remove('show');
}
function maybeRemindBackup(tries = 0) {
  if (S.isDemo || !backupDue(localStorage)) return;
  const busy = document.documentElement.classList.contains('locked') || document.querySelector('.show[id$="-sheet"], #drawer.show');
  if (busy) { if (tries < 40) setTimeout(() => maybeRemindBackup(tries + 1), 1500); return; }   // après la fenêtre en cours
  openBackupReminder();
}
document.getElementById('backup-remind-later')?.addEventListener('click', closeBackupReminder);
document.getElementById('backup-remind-bg')?.addEventListener('click', closeBackupReminder);
document.getElementById('backup-remind-ok')?.addEventListener('click', () => { closeBackupReminder(); runBackup(); });
document.getElementById('bk-list')?.addEventListener('click', e => { const b = (e.target as Element).closest<HTMLElement>('[data-target]'); if (b) backupTo(b.dataset.target as BackupTarget); });
document.getElementById('bk-bg')?.addEventListener('click', closeBackupSheet);
document.getElementById('bk-close')?.addEventListener('click', closeBackupSheet);
document.getElementById('backup-file')?.addEventListener('change', e => { restoreBackupFromFile((e.target as HTMLInputElement).files?.[0]); (e.target as HTMLInputElement).value = ''; });
registerModal('backup-remind-sheet', closeBackupReminder);
registerModal('bk-sheet', closeBackupSheet);
