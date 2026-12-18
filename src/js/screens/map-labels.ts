// Synthèse, « Où est votre argent » : un nom de bloc n'est jamais coupé.
// Le nom reste s'il tient en entier (deux lignes au plus, sans couper un mot ni un mot composé comme « Compte-Titres ») ;
// sinon il est masqué et seul le pourcentage reste. Les noms complets et les montants sont dans la légende sous la carte.
// Mesure faite après chaque rendu de la Synthèse (l'écran se redessine souvent) et au redimensionnement.

const _mapLabelCanvas = document.createElement('canvas');
// Vrai si le nom tient dans son bloc : chaque mot (coupures aux espaces seulement) tient sur la largeur, et le texte sur 2 lignes
function mapLabelFits(text: string, width: number, lines: number, measure: (s: string) => number) {
  if (!(width > 0)) return false;
  const words = text.trim().split(/\s+/).filter(Boolean);
  let used = 1, line = 0;
  for (const w of words) {
    const ww = measure(w);
    if (ww > width) return false;
    const next = line ? line + measure(' ') + ww : ww;
    if (next <= width) line = next;
    else { used++; line = ww; if (used > lines) return false; }
  }
  return true;
}
function fitMapLabels(root: ParentNode = document) {
  const ctx = _mapLabelCanvas.getContext('2d');
  if (!ctx) return;
  root.querySelectorAll<HTMLElement>('.syn-tm-b').forEach(block => {
    const b = block.querySelector<HTMLElement>('b');
    if (!b) return;
    block.classList.remove('syn-tm-noname');
    if (getComputedStyle(b).display === 'none' || !block.clientWidth) return;   // bloc trop petit (CSS) ou écran caché
    const cs = getComputedStyle(block), width = block.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    const bs = getComputedStyle(b);
    ctx.font = `${bs.fontWeight} ${bs.fontSize} ${bs.fontFamily}`;
    const lines = bs.whiteSpace === 'nowrap' ? 1 : 2;
    if (!mapLabelFits(b.textContent || '', width, lines, s => ctx.measureText(s).width)) block.classList.add('syn-tm-noname');
  });
}
let _mapLabelQueued = false;
function _queueMapLabels() {
  if (_mapLabelQueued) return;
  _mapLabelQueued = true;
  requestAnimationFrame(() => { _mapLabelQueued = false; const s = document.getElementById('s-analysis'); if (s) fitMapLabels(s); });
}
(() => {
  const s = document.getElementById('s-analysis');
  if (!s || typeof MutationObserver === 'undefined') return;
  // Nouveau rendu (enfants remplacés) ou écran affiché (classe de l'écran) ; pas les classes des blocs, que fitMapLabels change
  new MutationObserver(_queueMapLabels).observe(s, { childList: true, subtree: true });
  new MutationObserver(_queueMapLabels).observe(s, { attributes: true, attributeFilter: ['class'] });
  window.addEventListener('resize', _queueMapLabels);
})();
