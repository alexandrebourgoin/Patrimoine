// Registre des feuilles modales. Chaque js/modals/*.js (et les fichiers qui ont leur propre modale)
// déclare sa feuille et sa fonction de fermeture :
//   registerModal('<id de la feuille>', closeXxx);
// Le bouton retour Android (popstate) et la touche Échap (mon-patrimoine.ts) n'ont ainsi plus de liste à
// maintenir : ajouter une modale = une ligne registerModal() dans son fichier, rien d'autre.
// Non enregistrés (ordre de priorité propre, gardés dans les handlers) : le sélecteur d'icône
// (empilé au-dessus d'une autre feuille) et le tiroir ☰. Chargé AVANT les modales.
const MODAL_REGISTRY: { sheetId: string; close: () => void }[] = [];

function registerModal(sheetId: string, close: () => void) { MODAL_REGISTRY.push({ sheetId, close }); }

function anyModalOpen() {
  return MODAL_REGISTRY.some(m => document.getElementById(m.sheetId)?.classList.contains('show'));
}
// Ferme TOUTES les feuilles enregistrées (comme avant : on appelle chaque fermeture, ouverte ou non).
function closeAllModals() { MODAL_REGISTRY.forEach(m => m.close()); }

// ── Clavier virtuel ──
// Sur mobile, le clavier réduit la zone VISIBLE (visualViewport) sans réduire la page : une fenêtre du bas restait derrière lui.
// On publie la hauteur visible (--vvh) et celle du clavier (--kb) sur <html>, avec la classe kb-open (voir mon-patrimoine.css),
// et le champ qui prend le focus dans une fenêtre est ramené dans la partie visible. Aucune donnée stockée.
const KB_MIN = 120;   // en dessous : barre d'outils du navigateur qui bouge, pas un clavier
function viewportKeyboard(win: Window) {
  const vv = win.visualViewport;
  if (!vv) return { open: false, kb: 0, vvh: win.innerHeight };
  const kb = Math.max(0, Math.round(win.innerHeight - vv.height - vv.offsetTop));
  return { open: kb >= KB_MIN, kb: kb >= KB_MIN ? kb : 0, vvh: Math.round(vv.height) };
}
function applyViewportKeyboard(win: Window, root: HTMLElement) {
  const k = viewportKeyboard(win);
  root.style.setProperty('--vvh', k.vvh + 'px');
  root.style.setProperty('--kb', k.kb + 'px');
  root.classList.toggle('kb-open', k.open);
  return k;
}
if (typeof window !== 'undefined' && window.visualViewport && typeof document !== 'undefined' && document.documentElement) {
  const upd = () => {
    const k = applyViewportKeyboard(window, document.documentElement);
    const el = document.activeElement;
    if (k.open && el && el.closest && el.closest('.add-modal-sheet,.modal-sheet,.confirm-sheet,.acc-action-sheet,.rename-sheet'))
      setTimeout(() => { try { el.scrollIntoView({ block: 'nearest' }); } catch (e) {} }, 50);
  };
  window.visualViewport.addEventListener('resize', upd);
  window.visualViewport.addEventListener('scroll', upd);
  upd();
}
