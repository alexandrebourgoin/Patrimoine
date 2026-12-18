// Synthèse personnalisable : après chaque rendu, les sections sont remises dans l'ordre choisi et les sections
// masquées cachées ; un bouton en bas ouvre l'édition (comme « Personnaliser la barre du bas »).
// Règles pures : js/features/synthesis-layout.ts. Ce fichier se branche autour de SCREEN_BIND.analysis (chargé
// après js/screens/analysis.ts) : il ne modifie pas le gabarit de la Synthèse, donc les sections ajoutées par
// d'autres fonctionnalités sont prises en charge d'office.

// Nom affiché dans l'édition, par clé de section
const SYN_SECTION_NAMES: Record<string, string> = {
  patrimoine: 'Patrimoine net', repartition: 'Où est votre argent', perf: 'Performance des placements',
  dividendes: 'Dividendes reçus', exposition: 'Exposition', profil: 'Profil investisseur', cible: 'Allocation cible',
  fire: 'Indépendance financière', projection: 'Projection et objectifs',
};
const _SYN_SECTION_IDS: Record<string, string> = {
  'syn-gp': 'perf', 'syn-div': 'dividendes', 'syn-expo-fold': 'exposition', 'syn-prof-fold': 'profil', 'syn-profile': 'profil',
  'syn-tgt-fold': 'cible', 'syn-fire': 'fire', 'syn-proj': 'projection',
};
const _SYN_SECTION_TITLES: [RegExp, string][] = [
  [/^patrimoine net/, 'patrimoine'], [/^o[uù] est (ton|votre) argent/, 'repartition'], [/^exposition/, 'exposition'],
  [/^(mon|votre) profil/, 'profil'], [/^allocation cible|^objectifs d.allocation/, 'cible'], [/^dividendes/, 'dividendes'],
  [/^ind[ée]pendance financi[èe]re/, 'fire'], [/^projection/, 'projection'], [/^performance/, 'perf'],
];
const _synTitle = (e: Element) => ((e.querySelector('.syn-label, summary b, .wl-label, b') || {} as Element).textContent || '').trim();

// Clé d'une section de premier niveau (null : la barre du haut, le bouton d'édition)
function synSectionKey(e: Element): string | null {
  if (e.classList.contains('analysis-top') || e.id === 'syn-layout') return null;
  if (e.id && _SYN_SECTION_IDS[e.id]) return _SYN_SECTION_IDS[e.id];
  if (e.classList.contains('wl-card')) return 'patrimoine';
  const t = _synTitle(e).toLowerCase();
  const hit = _SYN_SECTION_TITLES.find(([re]) => re.test(t));
  return hit ? hit[1] : e.id ? 'id:' + e.id : t ? 't:' + t.slice(0, 40) : null;
}

// hors sauvegarde : édition ouverte ou non (session)
let _synLayoutEdit = false;

function _synLayoutEditorHTML(present: { key: string; name: string }[], layout: SynLayout) {
  const keys = present.map(p => p.key), order = synLayoutOrder(keys, layout);
  const name = (k: string) => esc((present.find(p => p.key === k) || { name: k }).name);
  const shown = order.filter(k => !layout.hidden.includes(k)), hidden = order.filter(k => layout.hidden.includes(k));
  return `<div class="syn-card" id="syn-layout">
    <div class="syn-label">Personnaliser la Synthèse</div>
    <div class="t-sm" style="margin-bottom:4px">Choisissez l'ordre des sections et masquez celles qui ne vous servent pas.</div>
    <div class="dr-sec" style="padding-left:0">Affichées</div>
    ${shown.map((k, i) => `<div class="dr-row" style="cursor:default;padding:8px 0"><span class="dr-lbl">${name(k)}</span>
      <div class="dr-btn${i === 0 ? ' off' : ''}" data-synl-move="${esc(k)}" data-dir="-1" aria-label="Monter">↑</div>
      <div class="dr-btn${i === shown.length - 1 ? ' off' : ''}" data-synl-move="${esc(k)}" data-dir="1" aria-label="Descendre">↓</div>
      <div class="dr-btn${shown.length <= 1 ? ' off' : ''}" data-synl-toggle="${esc(k)}" aria-label="Masquer">✕</div></div>`).join('')}
    ${hidden.length ? `<div class="dr-sec" style="padding-left:0">Masquées</div>
    ${hidden.map(k => `<div class="dr-row" style="cursor:default;padding:8px 0"><span class="dr-lbl">${name(k)}</span>
      <div class="dr-btn" data-synl-toggle="${esc(k)}" aria-label="Afficher">+</div></div>`).join('')}` : ''}
    <div class="row" style="justify-content:space-between;margin-top:10px">
      <button class="syn-link" id="syn-layout-reset">Ordre par défaut</button>
      <button class="syn-link" id="syn-layout-done">Terminé</button>
    </div>
  </div>`;
}

// Remet les sections dans l'ordre choisi, cache les masquées, ajoute le bouton (ou l'édition) en bas
function synApplyLayout(el: HTMLElement) {
  const root = el.querySelector('.analysis-top')?.parentElement;
  if (!root) return;
  const secs = [...root.children].map(e => ({ el: e as HTMLElement, key: synSectionKey(e) })).filter(s => s.key) as { el: HTMLElement; key: string }[];
  if (!secs.length) return;   // Synthèse vide (aucun actif)
  const layout = synLayoutRead(localStorage);
  const keys = [...new Set(secs.map(s => s.key))];
  synLayoutOrder(keys, layout).forEach(k => secs.filter(s => s.key === k).forEach(s => {
    root.appendChild(s.el);
    s.el.style.display = layout.hidden.includes(k) ? 'none' : '';
  }));
  const present = keys.map(k => ({ key: k, name: SYN_SECTION_NAMES[k] || _synTitle(secs.find(s => s.key === k)!.el) || k }));
  const n = layout.hidden.filter(k => keys.includes(k)).length;
  const box = document.createElement('div');
  box.innerHTML = _synLayoutEdit ? _synLayoutEditorHTML(present, layout)
    : `<div id="syn-layout" style="text-align:center;padding:4px 0 16px"><button class="syn-link" id="syn-layout-btn">Personnaliser la Synthèse${n ? ` (${n} masquée${n > 1 ? 's' : ''})` : ''}</button></div>`;
  const node = box.firstElementChild!;
  root.appendChild(node);
  const save = (l: SynLayout | null) => {
    try { synLayoutWrite(localStorage, l); } catch (e) { if (typeof toast === 'function') toast('Enregistrement impossible : stockage plein ?'); return; }
    typeof renderKeepScroll === 'function' ? renderKeepScroll('analysis') : renderScreen('analysis');
  };
  node.querySelector('#syn-layout-btn')?.addEventListener('click', () => { _synLayoutEdit = true; save(layout); });
  node.querySelector('#syn-layout-done')?.addEventListener('click', () => { _synLayoutEdit = false; save(synLayoutRead(localStorage)); });
  node.querySelector('#syn-layout-reset')?.addEventListener('click', () => save(null));
  node.querySelectorAll<HTMLElement>('[data-synl-move]').forEach(b => b.addEventListener('click', () => {
    if (!b.classList.contains('off')) save(synLayoutMove(keys, synLayoutRead(localStorage), b.dataset.synlMove!, +b.dataset.dir!));
  }));
  node.querySelectorAll<HTMLElement>('[data-synl-toggle]').forEach(b => b.addEventListener('click', () => {
    if (!b.classList.contains('off')) save(synLayoutToggle(keys, synLayoutRead(localStorage), b.dataset.synlToggle!));
  }));
}

// Branchement autour du binding de la Synthèse : l'ordre est appliqué avant les écouteurs (les nœuds déplacés les gardent)
(function () {
  const base = SCREEN_BIND.analysis;
  SCREEN_BIND.analysis = function (el, id) {
    try { synApplyLayout(el); } catch (e) { console.warn('Synthèse personnalisée', e); }
    return base ? base.call(this, el, id) : undefined;
  };
})();
