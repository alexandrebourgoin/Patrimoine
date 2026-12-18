// Écran « Guide » : accueil (recherche, rubriques, lexique), article, lexique. Contenu : js/data/guide.ts.
// Le bouton « ? » des barres du haut (helpBtnHTML, js/core/shell.ts) et la ligne « Guide de l'application » du menu appellent openGuide() :
// l'article de l'écran affiché s'ouvre directement (l'accueil du guide si l'écran n'a pas d'article).

// hors sauvegarde : rubrique affichée, recherche en cours et écran d'où l'on vient (remis à zéro au rechargement)
const _gd: { view: 'home' | 'article' | 'glossary'; id: string | null; q: string; from: string | null } = { view: 'home', id: null, q: '', from: null };

// Dessine l'écran du guide. Il n'est pas dans la table de renderScreen (js/core/navigation.ts) : go('guide') l'affiche
// tel qu'il a été dessiné ici, et le retour vers le guide le retrouve dans le même état.
function renderGuideScreen() {
  const el = document.getElementById('s-guide');
  if (!el) return;
  el.innerHTML = renderGuide();
  bindEvents('guide', el);
  el.scrollTop = 0;
}
function openGuide(screen?: string) {
  const from = screen || S.screen;
  if (from === 'guide') return;
  const a = guideArticleFor(from);
  _gd.from = from; _gd.q = '';
  _gd.view = a ? 'article' : 'home'; _gd.id = a ? a.id : null;
  renderGuideScreen();
  go('guide');
}

function _gdBar(label: string) {
  return `<div class="back-bar"><div class="back tap" id="js-back"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z"/></svg> ${label}</div>${burgerBtnHTML()}</div>`;
}
function _gdTile(a: GuideArticle) {
  return `<button type="button" class="gd-tile" data-gd="${a.id}"><b>${esc(a.title)}</b><span>${esc(a.sub)}</span></button>`;
}
function _gdResultsHTML(q: string) {
  const r = guideSearch(q);
  if (!r.articles.length && !r.terms.length) return `<div class="t-sm" style="padding:8px 0">Rien trouvé pour « ${esc(q)} ». Essayez un autre mot, ou parcourez les rubriques.</div>`;
  return `${r.articles.map(a => `<button type="button" class="gd-row" data-gd="${a.id}"><b>${esc(a.title)}</b><span class="t-sm">${esc(a.sub)}</span></button>`).join('')}
    ${r.terms.map(([t, d]) => `<div class="gd-term"><b>${esc(t)}</b><span class="t-sm">${esc(d)}</span></div>`).join('')}`;
}

function _gdHomeHTML() {
  const ctx = _gd.from ? guideArticleFor(_gd.from) : null;
  return `${_gdBar('Retour')}
    <div class="module-sub" style="padding-top:4px"><b style="font-size:20px;color:var(--text)">Guide</b><br>Tout comprendre de l'appli, simplement.</div>
    <div class="px">
      <label class="gd-search"><span class="sr-only">Rechercher dans le guide</span>
        <input type="search" id="gd-q" class="form-input" placeholder="Rechercher : PRU, apport, crédit…" value="${esc(_gd.q)}" autocomplete="off"></label>
      <div id="gd-results" class="gd-results"${_gd.q.trim() ? '' : ' hidden'}>${_gd.q.trim() ? _gdResultsHTML(_gd.q) : ''}</div>
      ${ctx ? `<button type="button" class="gd-ctx" data-gd="${ctx.id}"><span class="t-sm">Vous étiez sur</span><b>${esc(ctx.title)}</b><span class="gd-ctx-go">Lire l'aide ›</span></button>` : ''}
      <div class="gd-tiles">${guideArticles().map(_gdTile).join('')}</div>
      <button type="button" class="gd-row gd-gloss" id="gd-gloss"><b>Lexique</b><span class="t-sm">PRU, ETF, apport, volatilité… ${GUIDE_GLOSSARY.length} mots expliqués</span></button>
    </div><div style="height:24px"></div>`;
}

function _gdArticleHTML(a: GuideArticle) {
  const sec = (s: GuideSection) => `<section class="gd-sec">
      ${s.title ? `<h3>${esc(s.title)}</h3>` : ''}
      ${s.text ? `<p>${s.text}</p>` : ''}
      ${s.steps ? `<ol>${s.steps.map(x => `<li>${x}</li>`).join('')}</ol>` : ''}
      ${s.tips ? `<div class="gd-tips"><b>Bon à savoir</b><ul>${s.tips.map(x => `<li>${x}</li>`).join('')}</ul></div>` : ''}
    </section>`;
  const rel = a.related.map(id => id === 'glossary' ? `<button type="button" class="gd-chip" id="gd-gloss">Lexique</button>`
    : (x => x ? `<button type="button" class="gd-chip" data-gd="${x.id}">${esc(x.title)}</button>` : '')(guideArticles().find(g => g.id === id))).join('');
  const back = _gd.from && _gd.from !== 'guide' ? 'Retour' : 'Guide';
  return `${_gdBar(back)}
    <article class="px gd-art">
      <h2>${esc(a.title)}</h2>
      <p class="gd-sum">${a.summary}</p>
      ${a.sections.map(sec).join('')}
      <div class="gd-rel">${rel}${a.open && a.open !== _gd.from ? `<button type="button" class="gd-chip" data-gd-open="${a.open}">Ouvrir l'écran ›</button>` : ''}</div>
      <button type="button" class="syn-link" id="gd-home" style="margin-top:12px;min-height:44px">‹ Tout le guide</button>
    </article><div style="height:24px"></div>`;
}

function _gdGlossaryHTML() {
  return `${_gdBar('Guide')}
    <div class="module-sub" style="padding-top:4px"><b style="font-size:20px;color:var(--text)">Lexique</b><br>Les mots du patrimoine, expliqués simplement.</div>
    <div class="px">${GUIDE_GLOSSARY.map(([t, d]) => `<div class="gd-term"><b>${esc(t)}</b><span class="t-sm">${esc(d)}</span></div>`).join('')}</div><div style="height:24px"></div>`;
}

function renderGuide() {
  if (_gd.view === 'glossary') return _gdGlossaryHTML();
  const a = _gd.view === 'article' && guideArticles().find(x => x.id === _gd.id);
  return a ? _gdArticleHTML(a) : _gdHomeHTML();
}

SCREEN_BIND.guide = function (el) {
  const show = (view: typeof _gd.view, id: string | null = null) => { _gd.view = view; _gd.id = id; renderGuideScreen(); };
  // « Retour » : dans le guide, revient à l'accueil du guide ; depuis l'accueil (ou l'article ouvert par « ? »), revient à l'écran d'avant
  el.querySelector<HTMLElement>('#js-back')?.addEventListener('click', () => {
    if (_gd.view === 'glossary' || (_gd.view === 'article' && !_gd.from)) show('home');
    else back();
  });
  el.addEventListener('click', e => {
    const t = e.target as Element;
    const art = t.closest<HTMLElement>('[data-gd]');
    if (art) { _gd.from = null; return show('article', art.dataset.gd!); }
    const scr = t.closest<HTMLElement>('[data-gd-open]');
    if (scr) return go(scr.dataset.gdOpen!);
    if (t.closest('#gd-gloss')) { _gd.from = null; return show('glossary'); }
    if (t.closest('#gd-home')) { _gd.from = null; return show('home'); }
  });
  // Recherche : seuls les résultats sont redessinés (le champ garde le focus et le clavier reste ouvert)
  const q = el.querySelector<HTMLInputElement>('#gd-q'), res = el.querySelector<HTMLElement>('#gd-results');
  q?.addEventListener('input', () => {
    _gd.q = q.value;
    if (!res) return;
    const has = !!q.value.trim();
    res.hidden = !has;
    res.innerHTML = has ? _gdResultsHTML(q.value) : '';
  });
};
