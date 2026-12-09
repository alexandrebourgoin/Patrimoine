// Boîte de confirmation générique : openConfirm(message, callback, libelléDuBouton = 'Supprimer', siAnnulé).
// siAnnulé (facultatif) : appelé si l on ferme sans valider — permet de rouvrir la fenêtre masquée (une seule fenêtre à la fois).
// Dépend, À L APPEL seulement, de S et des helpers de mon-patrimoine.js. Les écouteurs du DOM sont attachés à l évaluation (le DOM existe : scripts en fin de body).

// ═══════════════════════════════════════════════
// CONFIRM DIALOG
// ═══════════════════════════════════════════════
let _confirmCb: (() => void) | null = null, _confirmCancel: (() => void) | null = null;
function openConfirm(msg: string,cb: () => void,okLabel='Supprimer',onCancel?: () => void){
  _confirmCb=cb; _confirmCancel=typeof onCancel==='function'?onCancel:null;
  document.getElementById('confirm-msg').textContent=msg;
  document.getElementById('confirm-ok').textContent=okLabel;
  document.getElementById('confirm-bg').classList.add('show');
  document.getElementById('confirm-sheet').classList.add('show');
}
function closeConfirm(){
  document.getElementById('confirm-bg').classList.remove('show');
  document.getElementById('confirm-sheet').classList.remove('show');
  _confirmCb=null;
  const c=_confirmCancel; _confirmCancel=null; if(c) c();
}
document.getElementById('confirm-cancel').addEventListener('click',closeConfirm);
document.getElementById('confirm-bg').addEventListener('click',closeConfirm);
document.getElementById('confirm-ok').addEventListener('click',()=>{ haptic(10); _confirmCancel=null; if(_confirmCb)_confirmCb(); closeConfirm(); });

// Fermée par le bouton retour Android et la touche Échap (voir js/core/modals.ts).
registerModal('confirm-sheet', closeConfirm);
