// Accueil cliquable : tuiles (comptes, immobilier, crédits) qui ouvrent leur module, et bloc « À surveiller ».
// Sources du bloc : HOME_WATCH (js/features/home-watch.ts), enregistrées par chaque module. Chargé avant js/screens/dashboard.js.
// Dépend, À L'APPEL seulement, de S, masked, esc, go, runShortcut.

// Tuiles sous la courbe : comptes financiers, immobilier net (valeur − crédits immobiliers), autres crédits s'il y en a.
// Chacune ouvre son module. wl = wealthNow()
function homeTilesHTML(wl: ReturnType<typeof wealthNow>) {
  const tile = (label: string, v: number, sub: string, target: string, neg?: boolean) => `<button class="home-tile tap" data-wgo="${target}"><span class="home-tile-k">${label}</span><span class="home-tile-v t-num">${neg && v > 0.005 ? '−' : ''}${masked(v)}</span>${sub ? `<span class="home-tile-s">${sub}</span>` : ''}</button>`;
  const nAcc = S.accounts.filter(a => !a.observer).length;
  const tiles = [tile('Comptes financiers', wl.financial, `${nAcc} compte${nAcc > 1 ? 's' : ''}`, 'comptes')];
  if (wl.count) tiles.push(tile('Immobilier net', wl.property - wl.debt, S.privacy ? '' : `${fmtCur(wl.property)} − ${fmtCur(wl.debt)} de crédits`, 'immo'));
  else tiles.push(tile('Immobilier', wl.property, 'Aucun bien', 'immo'));
  if (wl.credits) tiles.push(tile('Autres crédits', wl.otherDebt || 0, `${wl.credits} crédit${wl.credits > 1 ? 's' : ''}`, 'credits', true));
  return `<div class="home-tiles anim">${tiles.join('')}</div>`;
}
// Données de crédits ou de biens illisibles : lues comme une liste vide, donc le net serait faux sans le dire.
// Appelée APRÈS wealthNow() / analysisNow(), qui viennent de relire ces données.
function homeReadWarnings() {
  const out = [];
  if (typeof crReadError === 'function' && crReadError()) out.push({ text: 'Crédits illisibles : le patrimoine net ne déduit pas les autres crédits.', go: 'credits' });
  if (typeof _imError !== 'undefined' && _imError) out.push({ text: "Biens immobiliers illisibles : le patrimoine net ne compte ni l'immobilier ni ses crédits.", go: 'immo' });
  return out;
}
function homeReadWarningsHTML() {
  return homeReadWarnings().map(w => `<div class="wl-warn tap" data-wgo="${w.go}" role="button">⚠ ${esc(w.text)} <span class="wl-chev">›</span></div>`).join('');
}

// Bloc « À surveiller » : rien du tout tant qu'aucune source n'a d'élément
// text : texte brut (échappé ici). sub : HTML construit par la source (montant via masked(), qui rend <span class="prv"> en mode
// discret, + texte fixe) : inséré tel quel. Une source ne met jamais de saisie de l'utilisateur dans sub.
function homeWatchHTML() {
  const items = homeWatchItems(HOME_WATCH);
  if (!items.length) return '';
  const dot = { alert: 'var(--loss)', soon: '#F59E0B', info: 'var(--accent)' };
  return `<div class="watch-card anim" id="js-home-watch">
    <div class="watch-head"><div class="t-label" style="font-size:11px">À surveiller</div></div>
    ${items.map((x, i) => `<div class="hw-item tap" data-hw="${i}" role="button">
      <span class="hw-dot" style="background:${dot[x.level ?? 'info'] || dot.info}"></span>
      <div class="flex1" style="min-width:0"><div class="hw-text">${esc(x.text)}</div>${x.sub ? `<div class="t-sm">${x.sub}</div>` : ''}</div>
      <span class="wl-chev">›</span>
    </div>`).join('')}
  </div>`;
}

// Ouvre la cible d'un élément : un compte précis, ou un module (même transition que la barre du bas)
function homeOpen(target: string, accountId?: string | number) {
  if (target === 'account' && accountId) { S.accountId = accountId as string; go('account'); return; }
  runShortcut(target);
}
function bindHomeLinks(el: HTMLElement) {
  el.querySelectorAll<HTMLElement>('[data-wgo]').forEach(r => r.addEventListener('click', () => homeOpen(r.dataset.wgo!)));
  const items = homeWatchItems(HOME_WATCH);
  el.querySelectorAll<HTMLDivElement>('[data-hw]').forEach(r => r.addEventListener('click', () => {
    const x = items[+r.dataset.hw!]; if (x) homeOpen(x.go, x.accountId);
  }));
}
