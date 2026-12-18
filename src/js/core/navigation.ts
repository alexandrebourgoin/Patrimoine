// Navigation entre écrans : pile S.stack, go() / back(), renderScreen() (injecte le HTML puis bindEvents) et refreshMain().
// Dépend, À L APPEL seulement, de S, des render*() de js/screens/* et de saveData (storage.ts).

// ═══════════════════════════════════════════════
// NAVIGATION
// ═══════════════════════════════════════════════
const EASE='cubic-bezier(.4,0,.2,1)';
const NAV_SCREENS=['dashboard','comptes','recherche','analysis'];

// dir: 'back' | 'forward' | null (null = auto-detect from stack for hierarchical nav)
function go(target: string, dir: 'back' | 'forward' | null = null) {
  if(target===S.screen) return;
  const prevEl=document.getElementById('s-'+S.screen)!;
  const nextEl=document.getElementById('s-'+target)!;

  // Direction: explicit for tab nav, auto-detect from stack for back()
  const isBack = dir!=null ? dir==='back'
    : (S.stack.length>1 && S.stack[S.stack.length-2]===target);

  // Onglets et écran suivant : rendu neuf, en haut. Retour dans la hiérarchie : rendu à jour lui aussi (une position, un mouvement,
  // un titre modifié plus loin doivent se voir en revenant, 08/12), en gardant l'endroit où l'on était (défilement).
  if(dir!=null || !isBack) { renderScreen(target); nextEl.scrollTop=0; }
  else renderKeepScroll(target);

  // Bring both transitioning screens above inactive ones
  prevEl.style.zIndex='1';
  nextEl.style.zIndex='2';

  nextEl.style.transition='none';
  nextEl.style.transform=isBack?'translateX(-22%)':'translateX(100%)';
  nextEl.offsetHeight; // force reflow
  nextEl.style.transition=`transform .32s ${EASE}`;
  prevEl.style.transition=`transform .32s ${EASE}`;
  nextEl.style.transform='translateX(0)';
  prevEl.style.transform=isBack?'translateX(100%)':'translateX(-22%)';

  // Stack management
  if(dir!=null) S.stack=[target];        // tab nav: flat stack
  else if(isBack) S.stack.pop();          // back(): unwind
  else S.stack.push(target);              // forward: push

  S.screen=target;
  setTimeout(()=>{
    prevEl.style.zIndex='';
    prevEl.style.transition='';
    prevEl.style.transform='';
    nextEl.style.zIndex='';
    nextEl.style.transition='';
  }, 350);

  const showNav=navVisibleFor(target);
  document.getElementById('nav')!.classList.toggle('hidden',!showNav);
  document.querySelectorAll<HTMLElement>('.nav-btn').forEach(b=>b.classList.toggle('on',b.dataset.nav===navActiveFor(target)));
}

function back() {
  if (S.screen === 'account' && S.stack[S.stack.length - 2] !== 'comptes') {
    go('comptes', 'back');
    return;
  }
  if (S.stack.length > 1) {
    go(S.stack[S.stack.length - 2]);
  } else {
    // Fallback défensif : si le stack est corrompu, on sait quand même
    // où on doit revenir selon l'écran courant
    const fallbacks: Record<string, string> = {
      account: 'comptes', stock: 'account',
      watchstock: 'dashboard', settings: 'dashboard', assistant: 'dashboard', dca: 'dashboard', orders: 'dashboard', stale: 'dashboard', immo: 'dashboard', immodetail: 'immo', creditdetail: 'immo',
    };
    const fb = fallbacks[S.screen];
    if (fb) go(fb);
  }
}

// ═══════════════════════════════════════════════
// RENDERERS
// ═══════════════════════════════════════════════
function renderScreen(id: string) {
  const el=document.getElementById('s-'+id);
  const map: Record<string, () => string> = {dashboard:renderDash,comptes:renderComptes,recherche:renderRecherche,account:renderAccount,stock:renderStock,analysis:renderAnalysis,settings:renderSettings,watchstock:renderWatchStock,assistant:renderAssistant,dca:renderDca,orders:renderOrders,stale:renderStale,immo:renderImmo,immodetail:renderImmoDetail,creditdetail:renderCreditDetail,profile:renderProfile,basics:renderBasics};
  if(el && map[id]) { el.innerHTML=map[id](); bindEvents(id,el); }
}

// Re-rend un écran sans perdre son défilement
function renderKeepScroll(id: string) {
  const el=document.getElementById('s-'+id);
  if(!el) return;
  const y=el.scrollTop;
  renderScreen(id);
  el.scrollTop=y;
}
// Écrans de détail re-rendus par refreshMain quand ils sont affichés (après une saisie, une actualisation des cours…)
const DETAIL_SCREENS=['account','stock','watchstock','immo','immodetail','creditdetail','dca'];

// Refresh all top-level screens (dashboard, comptes, analysis)
// + recherche if it's currently visible (search results may change)
function refreshMain() {
  renderScreen('dashboard');
  renderScreen('comptes');
  if(!(typeof _syn!=='undefined'&&_syn.edit)) renderScreen('analysis');   // pas pendant la saisie de l'allocation cible (Synthèse) : elle serait remise à zéro
  if(S.screen==='recherche') renderScreen('recherche');
  if(S.screen==='orders') renderScreen('orders');   // alertes recalculées après chaque actualisation des cours
  if(S.screen==='stale')  renderScreen('stale');    // liste « Non synchro » recalculée après chaque actualisation
  if(DETAIL_SCREENS.includes(S.screen)) renderKeepScroll(S.screen);   // écran affiché (compte, position…) à jour sans en sortir
  renderNav();                                      // pastilles de la barre du bas
  saveData();
}
