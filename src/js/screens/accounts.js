// Écran Comptes : comptes regroupés (Bourse & crypto, Épargne, Liquidités), en liste ou en grille, groupes repliables + binding (cartes, vue, glisser-déposer).
// Dépend, À L APPEL seulement, de S et des helpers de mon-patrimoine.js ; enregistre son binding dans SCREEN_BIND (js/core/screens.js, chargé avant).

// Sous-titre d'un compte dans la liste : le type est porté par la pastille (accTypeBadgeHTML) et n'est écrit que s'il est
// hors liste ; livret : taux, sinon nombre de valeurs ; puis l'établissement.
function accListSub(a) {
  const known = typeof ACCOUNT_TYPE_INFO !== 'undefined' && ACCOUNT_TYPE_INFO[a.type];
  const savings = typeof isSavingsAccount === 'function' && isSavingsAccount(a) && !(a.holdings || []).length;
  // Livret : son taux (saisi, sinon réglementé : Livret A et LDDS affichent la même chose)
  const rate = savings && typeof savingsRate === 'function' ? savingsRate(a).rate : (a.rate != null ? +a.rate : null);
  const what = savings ? (rate != null ? `${String(rate).replace('.', ',')} %` : a.type === 'Compte courant' ? 'Compte courant' : 'Livret')   // un compte courant n'est pas un « livret »
    : (n => `${n} valeur${n > 1 ? 's' : ''}`)((typeof openHoldings === 'function' ? openHoldings(a.holdings) : a.holdings).length);   // positions soldées non comptées
  return [known ? '' : (a.type || ''), what, a.bank || ''].filter(Boolean).join(' · ');
}

// ── GROUPES ── les 4 catégories du choix du type à la création (ACCOUNT_TYPE_GROUPS, js/features/account-rules.js) :
// Bourse et crypto, Assurance-vie et retraite, Comptes courants, Livrets. Couleur = celle de la catégorie (--tp-<tone>).
// Un type hors liste (données anciennes : SCPI, saisie libre…) est rangé d'après son nom. L'ordre des comptes est conservé dans chaque groupe.
const _ACC_GROUPS_FALLBACK = [{ label: 'Bourse et crypto', tone: 'bourse' }, { label: 'Assurance-vie et retraite', tone: 'retraite' }, { label: 'Comptes courants', tone: 'courant' }, { label: 'Livrets', tone: 'livret' }];
function accGroupList() {
  const src = typeof ACCOUNT_TYPE_GROUPS !== 'undefined' ? ACCOUNT_TYPE_GROUPS : _ACC_GROUPS_FALLBACK;
  return src.map(g => ({ k: g.tone, label: g.label, color: `var(--tp-${g.tone})` }));
}
function accGroup(a) {
  const tone = typeof accTypeTone === 'function' ? accTypeTone(a.type) : '';
  if (tone) return tone;
  const t = (a.type || '').toLowerCase();
  if (/courant/.test(t)) return 'courant';
  if (/\b(livret|ldds|lep|pel|cel)\b|à terme|épargne suisse/.test(t)) return 'livret';
  if (/assurance|pilier|retraite|\bper\b|épargne salariale/.test(t)) return 'retraite';
  return 'bourse';
}
// Groupes non vides, dans l'ordre : comptes, total (ma part, hors observateurs) et part du financier
function accGroups(accounts, total) {
  return accGroupList().map(g => {
    const accs = accounts.filter(a => accGroup(a) === g.k);
    const value = accs.filter(a => !a.observer).reduce((s, a) => s + (+a.value || 0) * accShare(a), 0);
    return { ...g, accs, value, pct: total > 0 ? value / total * 100 : 0 };
  }).filter(g => g.accs.length);
}
const _accGroupClosed = k => (S.accGroupsClosed || []).includes(k);

// ── COMPTES ──
function _accCardHTML(a, w, gridView, anim) {
    const pct=w>0?(a.value/w*100).toFixed(1):'0';
    const totPnl=a.holdings.reduce((s,h)=>s+(h.pnlRef??h.pnl??0),0);
    const totInv=a.holdings.reduce((s,h)=>s+toRefCcy((h.avgBuyPrice||0)*(h.quantity||0),h.currency||'EUR'),0);
    let allTimePct=totInv>0?(totPnl/totInv)*100:0;
    // Même performance que sur l'écran du compte (flux d'apports et de retraits) quand elle est calculable ; sinon P&L des positions
    const flowPct=accPerfPctNow(a);
    if(flowPct!=null) allTimePct=flowPct;
    // 2e ligne : performance d'un compte de titres ; pour un livret, intérêts estimés par an (même affichage pour tous les livrets)
    const sv=typeof savingsView==='function'&&savingsView(a)&&typeof savingsSummary==='function'?savingsSummary(a,(v,c)=>toRefCcy(v,c)):null;
    const line2=sv?`<span class="t-sm" style="font-weight:600">${sv.yearly!=null&&sv.yearly>0?`≈ ${masked(sv.yearly)}/an`:'—'}</span>`
      :`<span class="${pctClass(allTimePct)}">${a.holdings.length?fmtPct(allTimePct):'—'}</span>`;
    const accCcy=a.currency||S.currency;
    const fxAcc=(FX_RATES[accCcy]||1)/(FX_RATES[S.currency]||1);
    const displayVal=accCcy===S.currency?masked(a.value):maskedNative(a.value*fxAcc,accCcy);
    const obsTag=a.observer?`<div class="obs-tag" style="margin-left:6px">Observateur</div>`:'';
    const menu=`<div class="acc-menu-btn tap" data-menu="${a.id}" title="Actions"${gridView?' style="margin-left:0"':''}>
          <svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 8c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zm0 2c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm0 6c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z"/></svg>
        </div>`;
    if(gridView) return `<div class="acc-card acc-card-grid tap${anim}" data-acc="${a.id}" style="${a.observer?'opacity:.72':''}">
      <div class="row" style="justify-content:space-between;align-items:flex-start">
        ${accTypeBadgeHTML(a.type,40)}
        ${menu}
      </div>
      <div style="font-size:14px;font-weight:700;margin-top:10px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(a.name)}</div>
      <div class="t-sm" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin-top:2px">${esc(accListSub(a))}</div>
      ${obsTag?`<div style="margin-top:6px">${obsTag}</div>`:''}
      <div style="font-size:15px;font-weight:800;margin-top:10px" class="t-num">${displayVal}</div>
      <div style="font-size:12px;font-weight:700;margin-top:2px">${line2}</div>
      ${!a.observer?`<div class="acc-bar" style="margin-top:12px"><div class="acc-bar-fill" style="width:${pct}%${accTypeTone(a.type)?`;background:var(--tp-${accTypeTone(a.type)})`:""}"></div></div>`:''}
    </div>`;
    // Liste : ligne compacte dans la carte de son groupe (vue B des maquettes)
    return `<div class="acc-card acc-row${anim}" data-acc="${a.id}" style="${a.observer?'opacity:.72':''}">
      <div class="row gap12" style="align-items:center">
        <div class="tap" data-acc="${a.id}" style="cursor:pointer;flex-shrink:0">${accTypeBadgeHTML(a.type,36)}</div>
        <div class="flex1 col gap4 tap" data-acc="${a.id}" style="min-width:0;cursor:pointer">
          <div class="row" style="flex-wrap:wrap;gap:4px;align-items:center">
            <div style="font-size:14px;font-weight:700">${esc(a.name)}</div>${obsTag}
          </div>
          <div class="t-sm acc-sub">${esc(accListSub(a))}</div>
        </div>
        <div class="col right gap4 tap" data-acc="${a.id}" style="cursor:pointer">
          <div style="font-size:14px;font-weight:800" class="t-num">${displayVal}</div>
          <div style="font-size:12px;font-weight:700">${line2}</div>
        </div>
        ${menu}
      </div>
    </div>`;
}
// En-tête : total financier, barre des groupes et légende
function _accSummaryHTML(groups, w) {
  if (!groups.length) return '';
  const n = S.accounts.filter(a => !a.observer).length;
  // Un seul bouton pour tout replier / tout déplier : « Tout déplier » quand tous les groupes affichés sont repliés, sinon « Tout replier »
  const allClosed = groups.every(g => _accGroupClosed(g.k));
  const toggle = groups.length > 1 ? `<button type="button" class="accg-all tap" id="js-acc-toggle-all" data-all="${allClosed ? 'open' : 'close'}">${allClosed ? 'Tout déplier' : 'Tout replier'}</button>` : '';
  return `<div class="accg-sum px">
    <div class="row" style="justify-content:space-between;align-items:center"><div class="t-label">Comptes financiers · ${n}</div>${toggle}</div>
    <div class="t-num accg-total">${masked(w)}</div>
    ${groups.length > 1 ? `<div class="accg-bar" aria-hidden="true">${groups.filter(g => g.value > 0).map(g => `<span style="flex:${g.value.toFixed(2)};background:${g.color}"></span>`).join('')}</div>
    <div class="accg-leg">${groups.map(g => `<span><i style="background:${g.color}"></i>${g.label} ${Math.round(g.pct)} %</span>`).join('')}</div>` : ''}
  </div>`;
}
function _accGroupHTML(g, w, gridView, anim) {
  const closed = _accGroupClosed(g.k);
  const head = `<button type="button" class="accg-head" data-agroup="${g.k}" aria-expanded="${closed ? 'false' : 'true'}">
      <span class="accg-dot" style="background:${g.color}"></span>
      <span class="flex1"><b>${g.label}</b> <span class="t-sm">· ${g.accs.length} compte${g.accs.length > 1 ? 's' : ''}</span></span>
      <span class="col right"><b class="t-num">${masked(g.value)}</b><span class="t-sm">${(Math.round(g.pct * 10) / 10).toString().replace('.', ',')} % du financier</span></span>
      <svg class="accg-chev" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="${closed ? 'M9 6l6 6-6 6' : 'M6 9l6 6 6-6'}"/></svg>
    </button>`;
  const body = closed ? '' : `<div class="${gridView ? 'acc-grid' : 'accg-list'}" data-glist="${g.k}">${g.accs.map(a => _accCardHTML(a, w, gridView, anim)).join('')}</div>`;
  return `<section class="accg${gridView ? ' accg-grid' : ''}${anim}" style="--g:${g.color}">${head}${body}</section>`;
}
function renderComptes() {
  const w=totalWealth();
  const anim=_skipAccAnim?'':' anim';   // remis à faux en fin de fonction
  const gridView = S.accountsView==='grid' && S.accounts.length>0; // pas de grille pour l'état vide
  const groups = accGroups(S.accounts, w);
  const empty=!S.accounts.length?`<div style="text-align:center;padding:40px 20px;color:var(--text2)">
    <div style="font-size:40px;margin-bottom:12px">🏦</div>
    <div style="font-size:15px;font-weight:600;margin-bottom:6px">Aucun compte</div>
    <div style="font-size:13px">Ajoutez un compte pour commencer</div>
  </div>`:'';
  _skipAccAnim=false;
  return `${renderTopBar(`
    <div class="top-btn tap" id="js-acc-view" title="${gridView?'Vue liste':'Vue grille'}">${gridView?_SVG_VIEW_LIST:_SVG_VIEW_GRID}</div>
    <div class="top-btn tap" id="js-acc-add" title="Ajouter un compte">
      <svg width="19" height="19" viewBox="0 0 24 24" fill="currentColor"><path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z"/></svg>
    </div>
  `, navLabel('comptes'))}
  ${_accSummaryHTML(groups, w)}
  <div class="col gap12 px" id="js-acc-list">${groups.map(g => _accGroupHTML(g, w, gridView, anim)).join('')}${empty}</div>`;
}


function _bindAccCards(el) {
  el.querySelectorAll('[data-acc]').forEach(c=>c.addEventListener('click',e=>{
    if(e.target.closest('[data-menu]')) return;
    if(S.accountId!==c.dataset.acc){S.search='';S.sort='value';S.sortDir=-1;}
    S.accountId=c.dataset.acc; go('account');
  }));
  el.querySelectorAll('[data-menu]').forEach(btn=>btn.addEventListener('click',e=>{
    e.stopPropagation();
    openAccMenu(btn.dataset.menu);
  }));
}


SCREEN_BIND.comptes = function (el, id) {
    _bindAccCards(el);
    // Le glisser-déposer suppose un empilement vertical (voir bindAccDrag) : pas de sens en grille
    // Un glissement par groupe : on réordonne dans son groupe (l'ordre de S.accounts est conservé ailleurs)
    if(S.accountsView!=='grid') el.querySelectorAll('[data-glist]').forEach(bindAccDrag);
    // Replier / déplier un groupe (mémorisé avec les réglages)
    el.querySelectorAll('[data-agroup]').forEach(b=>b.addEventListener('click',()=>{
      const k=b.dataset.agroup, cur=S.accGroupsClosed||[];
      S.accGroupsClosed=cur.includes(k)?cur.filter(x=>x!==k):[...cur,k];
      saveSettings(); _skipAccAnim=true; renderScreen('comptes');
    }));
    // Tout replier / tout déplier d'un coup (même mémorisation que le repli d'un groupe)
    const allBtn=el.querySelector('#js-acc-toggle-all');
    allBtn?.addEventListener('click',()=>{
      S.accGroupsClosed=allBtn.dataset.all==='close'?accGroups(S.accounts,0).map(g=>g.k):[];
      saveSettings(); _skipAccAnim=true; renderScreen('comptes');
    });
    el.querySelector('#js-acc-add')?.addEventListener('click', openAccModal);
    el.querySelector('#js-acc-view')?.addEventListener('click', ()=>{
      S.accountsView = S.accountsView==='grid' ? 'list' : 'grid';
      saveSettings();
      renderScreen('comptes');
    });
    el.querySelector('#js-settings-btn')?.addEventListener('click', ()=>go('settings'));
    el.querySelector('#js-assistant-btn')?.addEventListener('click', ()=>go('assistant'));
};
