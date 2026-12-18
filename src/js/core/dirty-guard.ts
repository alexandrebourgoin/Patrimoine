// ══════════════════════════════════════════════════════════════
// SAISIE EN COURS : confirmation avant de fermer une fenêtre modifiée
// Demande de Julien (05/12/2026) : dès qu'une information a été changée dans une fenêtre de saisie (montant, devise, date,
// type…), toucher le fond (au-dessus de la fenêtre), la croix ✕, le bouton retour Android ou Échap ne ferme plus sans
// demander « Abandonner la saisie ? ». Valider l'enregistrement, lui, ferme sans question.
// Générique : aucune fenêtre n'a à le déclarer. Une fenêtre est « modifiée » dès qu'un champ reçoit une saisie de
// l'utilisateur (événements input / change) ou qu'un bouton de choix y est touché (type, apport / retrait…) ; elle redevient
// « intacte » à chaque ouverture. Aucune donnée stockée.
// ══════════════════════════════════════════════════════════════

const DG_SHEETS = '.add-modal-sheet,.modal-sheet,.rename-sheet';
// Lecture seule, sélecteurs et simulateurs (er-sheet : remboursement anticipé, une dizaine de champs mais rien à enregistrer)
const DG_IGNORE = new Set(['changelog-modal-sheet', 'tp-sheet', 'backup-remind-sheet', 'confirm-sheet', 'er-sheet']);
// Boutons de choix qui modifient la saisie sans événement input (type d'opération, apport / retrait…)
const DG_CHOICE = '.type-btn,[data-cftype],[data-dfreq],[data-dmode]';
// Ce qui FERME une fenêtre sans enregistrer : son fond, sa croix
const DG_BACKDROP = '.add-modal-bg,.modal-bg';
const DG_CLOSE = '[id$="-close"],.oa-x,#oa-exec-cancel,#csv-cancel-btn';   // + boutons « Retour » / « Annuler » qui ferment une fenêtre (16/12/2026)
let _dgPass = false;   // fermeture confirmée : on laisse passer

const _dgOpen = () => [...document.querySelectorAll<HTMLElement & { _dgWatched?: boolean }>(DG_SHEETS)].filter(s => s.classList.contains('show') && !DG_IGNORE.has(s.id));
// Fenêtre de saisie ouverte et modifiée (la plus haute s'il y en a plusieurs), ou null
function dgDirtySheet() {
  const open = _dgOpen().filter(s => s.dataset.dgDirty === '1');
  return open.length ? open[open.length - 1] : null;
}
function dgMark(target: EventTarget | null) {
  const el = target as Element | null;
  const s = el && el.closest && el.closest<HTMLElement>(DG_SHEETS);
  if (s && !DG_IGNORE.has(s.id) && s.classList.contains('show')) s.dataset.dgDirty = '1';
}
function dgClean(sheet: HTMLElement | null) { if (sheet) delete sheet.dataset.dgDirty; }

// Demande confirmation puis exécute proceed. Renvoie true si une confirmation est en cours (l'appelant ne ferme pas).
// La fenêtre se masque pendant la question (une seule fenêtre à la fois) et revient si on choisit de continuer.
function dirtyGuard(proceed: () => void) {
  // Retour / Échap pendant une confirmation : on ferme seulement la confirmation (= « continuer la saisie »)
  if (document.getElementById('confirm-sheet')?.classList.contains('show')) { if (typeof closeConfirm === 'function') closeConfirm(); return true; }
  const sheet = dgDirtySheet();
  if (!sheet || typeof openConfirm !== 'function') return false;
  // Fonds visibles (sauf celui de la confirmation) : ils passeraient devant elle
  const bgs = [...document.querySelectorAll<HTMLElement>(DG_BACKDROP)].filter(b => b.classList.contains('show') && b.id !== 'confirm-bg');
  const hide = (on: boolean) => [sheet, ...bgs].forEach(e => { e.style.visibility = on ? 'hidden' : ''; });
  // Bouton « Annuler » de la confirmation : ici il veut dire « continuer la saisie »
  const cancelBtn = document.getElementById('confirm-cancel'), cancelTxt = cancelBtn ? cancelBtn.textContent : null;
  const restore = () => { if (cancelBtn) cancelBtn.textContent = cancelTxt; };
  hide(true);
  if (cancelBtn) cancelBtn.textContent = 'Continuer la saisie';
  openConfirm('Vous avez commencé une saisie dans cette fenêtre. Abandonner sans enregistrer ?', () => {
    restore(); hide(false); dgClean(sheet); proceed();
  }, 'Abandonner', () => { restore(); hide(false); });
  return true;
}

if (typeof document !== 'undefined' && document.addEventListener) {
  document.addEventListener('input', e => dgMark(e.target), true);
  document.addEventListener('change', e => { if (e.isTrusted !== false) dgMark(e.target); }, true);
  document.addEventListener('click', e => {
    const t = e.target as HTMLElement | null;
    if (!t || !t.closest) return;
    if (t.closest(DG_CHOICE)) { dgMark(t); return; }
    if (t.closest('#tp-sheet [data-type]')) { const o = _dgOpen(); if (o.length) o[o.length - 1].dataset.dgDirty = '1'; return; }   // type choisi dans le sélecteur
    if (_dgPass || document.getElementById('confirm-sheet')?.classList.contains('show')) return;   // la confirmation elle-même
    const closer = t.closest<HTMLElement>(DG_BACKDROP) || (t.closest(DG_SHEETS) && t.closest<HTMLElement>(DG_CLOSE));
    if (!closer) return;
    const sheet = dgDirtySheet();
    if (!sheet) return;
    // la croix d'une autre fenêtre (intacte) ne déclenche rien
    if (!closer.matches(DG_BACKDROP) && closer.closest(DG_SHEETS) !== sheet) return;
    e.preventDefault(); e.stopImmediatePropagation();
    dirtyGuard(() => { _dgPass = true; try { closer.click(); } finally { _dgPass = false; } });
  }, true);
  // Chaque ouverture repart d'une fenêtre intacte
  const watch = () => document.querySelectorAll<HTMLElement & { _dgWatched?: boolean }>(DG_SHEETS).forEach(s => {
    if (s._dgWatched || typeof MutationObserver === 'undefined') return;
    s._dgWatched = true;
    let was = s.classList.contains('show');
    new MutationObserver(() => { const now = s.classList.contains('show'); if (now !== was) { was = now; dgClean(s); } }).observe(s, { attributes: true, attributeFilter: ['class'] });
  });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watch); else watch();
  if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('load', watch);   // fenêtres ajoutées par les scripts
}
