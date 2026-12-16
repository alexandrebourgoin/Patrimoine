// Écran Comptes : comptes regroupés par type ou par établissement, en liste ou en grille, groupes repliables + binding (cartes, vue, regroupement, glisser-déposer).
// Dépend, À L APPEL seulement, de S et des helpers de mon-patrimoine.ts ; enregistre son binding dans SCREEN_BIND (js/core/screens.ts, chargé avant).

// Sous-titre d'un compte dans la liste : le type est porté par la pastille (accTypeBadgeHTML) et n'est écrit que s'il est
// hors liste ; livret : taux, sinon nombre de valeurs ; puis l'établissement (omis quand il titre déjà le groupe).
function accListSub(a: AppAccount, hideBank: boolean) {
  const known = typeof ACCOUNT_TYPE_INFO !== 'undefined' && ACCOUNT_TYPE_INFO[a.type];
  const savings = typeof isSavingsAccount === 'function' && isSavingsAccount(a) && !(a.holdings || []).length;
  // Livret : son taux (saisi, sinon réglementé : Livret A et LDDS affichent la même chose)
  const rate = savings && typeof savingsRate === 'function' ? savingsRate(a).rate : (a.rate != null ? +a.rate : null);
  const what = savings ? (rate != null ? `${String(rate).replace('.', ',')} %` : a.type === 'Compte courant' ? 'Compte courant' : 'Livret')   // un compte courant n'est pas un « livret »
    : (n => `${n} valeur${n > 1 ? 's' : ''}`)((typeof openHoldings === 'function' ? openHoldings(a.holdings) : a.holdings).length);   // positions soldées non comptées
  return [known ? '' : (a.type || ''), what, hideBank ? '' : a.bank || ''].filter(Boolean).join(' · ');
}

// ── GROUPES ── les 4 catégories du choix du type à la création (ACCOUNT_TYPE_GROUPS, js/features/account-rules.ts) :
// Bourse et crypto, Assurance-vie et retraite, Comptes courants, Livrets. Couleur = celle de la catégorie (--tp-<tone>).
// Un type hors liste (données anciennes : SCPI, saisie libre…) est rangé d'après son nom. L'ordre des comptes est conservé dans chaque groupe.
const _ACC_GROUPS_FALLBACK = [{ label: 'Bourse et crypto', tone: 'bourse' }, { label: 'Assurance-vie et retraite', tone: 'retraite' }, { label: 'Comptes courants', tone: 'courant' }, { label: 'Livrets', tone: 'livret' }];
function accGroupList() {
  const src = typeof ACCOUNT_TYPE_GROUPS !== 'undefined' ? ACCOUNT_TYPE_GROUPS : _ACC_GROUPS_FALLBACK;
  return src.map(g => ({ k: g.tone, label: g.label, color: `var(--tp-${g.tone})` }));
}
function accGroup(a: AppAccount) {
  const tone = typeof accTypeTone === 'function' ? accTypeTone(a.type) : '';
  if (tone) return tone;
  const t = (a.type || '').toLowerCase();
  if (/courant/.test(t)) return 'courant';
  if (/\b(livret|ldds|lep|pel|cel)\b|à terme|épargne suisse/.test(t)) return 'livret';
  if (/assurance|pilier|retraite|\bper\b|épargne salariale/.test(t)) return 'retraite';
  return 'bourse';
}
// Total d'un groupe (ma part, hors observateurs) et part du financier
function _accGroupTotals<T extends { k: string; label: string }>(g: T, accs: AppAccount[], total: number) {
  const value = accs.filter(a => !a.observer).reduce((s, a) => s + (+a.value || 0) * accShare(a), 0);
  return { ...g, accs, value, pct: total > 0 ? value / total * 100 : 0 };
}
// Par établissement : la saisie est libre, donc casse, accents et espaces sont ignorés pour réunir les comptes
// (le nom affiché est la première saisie rencontrée). Du plus gros au plus petit ; « Sans établissement » en dernier.
const _ACC_BANK_COLORS = ['--tp-bourse', '--tp-livret', '--tp-retraite', '--tp-courant', '--bk-amber', '--bk-pink'];
const _accBankName = (a: AppAccount) => String(a.bank || '').trim().replace(/\s+/g, ' ');
const _accBankKey = (a: AppAccount) => 'bank:' + _accBankName(a).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
function _accBankGroups(accounts: AppAccount[], total: number) {
  const byKey = new Map<string, { k: string; label: string; none: boolean; accs: AppAccount[] }>();
  accounts.forEach(a => {
    const k = _accBankKey(a);
    if (!byKey.has(k)) byKey.set(k, { k, label: _accBankName(a) || 'Sans établissement', none: !_accBankName(a), accs: [] });
    byKey.get(k)!.accs.push(a);
  });
  return [...byKey.values()]
    .map(g => _accGroupTotals(g, g.accs, total))
    .sort((x, y) => Number(x.none) - Number(y.none) || y.value - x.value)
    .map((g, i) => ({ ...g, color: `var(${g.none ? '--text2' : _ACC_BANK_COLORS[i % _ACC_BANK_COLORS.length]})` }));
}
// Groupes non vides, dans l'ordre : comptes, total et part du financier. `by` : 'type' (défaut) ou 'bank'
function accGroups(accounts: AppAccount[], total: number, by: string) {
  if (by === 'bank') return _accBankGroups(accounts, total);
  return accGroupList()
    .map(g => _accGroupTotals(g, accounts.filter(a => accGroup(a) === g.k), total))
    .filter(g => g.accs.length);
}
const _accGroupBy = () => S.accountsGroupBy === 'bank' ? 'bank' : 'type';
const _accGroupClosed = (k: string) => (S.accGroupsClosed || []).includes(k);

// ── COMPTES ──
function _accCardHTML(a: AppAccount, w: number, gridView: boolean, anim: string, hideBank: boolean) {
    const pct=w>0?(a.value/w*100).toFixed(1):'0';
    const totPnl=a.holdings.reduce((s,h)=>s+(h.pnlRef??h.pnl??0),0);
    const totInv=a.holdings.reduce((s,h)=>s+toRefCcy((h.avgBuyPrice||0)*(h.quantity||0),h.currency||'EUR'),0);
    let allTimePct=totInv>0?(totPnl/totInv)*100:0;
    // Même performance que sur l'écran du compte (flux d'apports et de retraits) quand elle est calculable ; sinon P&L des positions
    const flowPct=accPerfPctNow(a);
    if(flowPct!=null) allTimePct=flowPct;
    if(flowPct==null&&typeof pnlAccountPct==='function'){ const p=pnlAccountPct(a); if(p!=null) allTimePct=p; }   // vue « devise du compte » : change compris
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
      <div class="t-sm" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin-top:2px">${esc(accListSub(a, hideBank))}</div>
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
          <div class="t-sm acc-sub">${esc(accListSub(a, hideBank))}</div>
        </div>
        <div class="col right gap4 tap" data-acc="${a.id}" style="cursor:pointer">
          <div style="font-size:14px;font-weight:800" class="t-num">${displayVal}</div>
          <div style="font-size:12px;font-weight:700">${line2}</div>
        </div>
        ${menu}
      </div>
    </div>`;
}
// Boutons de la barre du haut, à côté de liste / grille : regroupement, puis tout replier / tout déplier.
// Comme pour liste / grille, l'icône et l'info-bulle annoncent ce que le bouton va faire.
const _accSvg = (d: string) => `<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="${d}"/></svg>`;
const _SVG_BY_BANK = _accSvg('M4 10h3v7H4zm6.5 0h3v7h-3zM2 19h20v3H2zm15-9h3v7h-3zM12 1 2 6v2h20V6z');
const _SVG_BY_TYPE = _accSvg('M12 2 6.5 11h11zm5.5 11a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9zM3 13.5h8v8H3z');
const _SVG_FOLD = _accSvg('M7.41 18.59 8.83 20 12 16.83 15.17 20l1.41-1.41L12 14zm9.18-13.18L15.17 4 12 7.17 8.83 4 7.41 5.41 12 10z');
const _SVG_UNFOLD = _accSvg('M12 5.83 15.17 9l1.41-1.41L12 3 7.41 7.59 8.83 9zm0 12.34L8.83 15l-1.41 1.41L12 21l4.59-4.59L15.17 15z');
function _accToolsHTML(groups: ReturnType<typeof accGroups>) {
  if (!groups.length) return '';
  const btn = (id: string, label: string, data: string, icon: string) => `<div class="top-btn tap" id="${id}" role="button" title="${label}" aria-label="${label}" ${data}>${icon}</div>`;
  const toBank = _accGroupBy() === 'type';
  const groupBy = btn('js-acc-groupby', toBank ? 'Regrouper par établissement' : 'Regrouper par type', `data-groupby="${toBank ? 'bank' : 'type'}"`, toBank ? _SVG_BY_BANK : _SVG_BY_TYPE);
  if (groups.length < 2) return groupBy;
  // « Tout déplier » quand tous les groupes affichés sont repliés, sinon « Tout replier »
  const allClosed = groups.every(g => _accGroupClosed(g.k));
  return groupBy + btn('js-acc-toggle-all', allClosed ? 'Tout déplier' : 'Tout replier', `data-all="${allClosed ? 'open' : 'close'}"`, allClosed ? _SVG_UNFOLD : _SVG_FOLD);
}
// En-tête : total financier, barre des groupes et légende
function _accSummaryHTML(groups: ReturnType<typeof accGroups>, w: number) {
  if (!groups.length) return '';
  const n = S.accounts.filter(a => !a.observer).length;
  return `<div class="accg-sum px">
    <div class="t-label">Comptes financiers · ${n}</div>
    <div class="t-num accg-total">${masked(w)}</div>
    ${groups.length > 1 ? `<div class="accg-bar" aria-hidden="true">${groups.filter(g => g.value > 0).map(g => `<span style="flex:${g.value.toFixed(2)};background:${g.color}"></span>`).join('')}</div>
    <div class="accg-leg">${groups.map(g => `<span><i style="background:${g.color}"></i>${esc(g.label)} ${Math.round(g.pct)} %</span>`).join('')}</div>` : ''}
    ${typeof pnlToggleHTML === 'function' && S.accounts.some(a => pnlAccountHasForeign(a)) ? `<div class="pnl-toggle-row" style="padding:8px 0 0">${pnlToggleHTML()}</div>` : ''}
  </div>`;
}
function _accGroupHTML(g: ReturnType<typeof accGroups>[number], w: number, gridView: boolean, anim: string) {
  const closed = _accGroupClosed(g.k);
  const head = `<button type="button" class="accg-head" data-agroup="${esc(g.k)}" aria-expanded="${closed ? 'false' : 'true'}">
      <span class="accg-dot" style="background:${g.color}"></span>
      <span class="flex1"><b>${esc(g.label)}</b> <span class="t-sm">· ${g.accs.length} compte${g.accs.length > 1 ? 's' : ''}</span></span>
      <span class="col right"><b class="t-num">${masked(g.value)}</b><span class="t-sm">${(Math.round(g.pct * 10) / 10).toString().replace('.', ',')} % du financier</span></span>
      <svg class="accg-chev" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="${closed ? 'M9 6l6 6-6 6' : 'M6 9l6 6 6-6'}"/></svg>
    </button>`;
  const body = closed ? '' : `<div class="${gridView ? 'acc-grid' : 'accg-list'}" data-glist="${esc(g.k)}">${g.accs.map(a => _accCardHTML(a, w, gridView, anim, _accGroupBy() === 'bank')).join('')}</div>`;
  return `<section class="accg${gridView ? ' accg-grid' : ''}${anim}" style="--g:${g.color}">${head}${body}</section>`;
}
function renderComptes() {
  const w=totalWealth();
  const anim=_skipAccAnim?'':' anim';   // remis à faux en fin de fonction
  const gridView = S.accountsView==='grid' && S.accounts.length>0; // pas de grille pour l'état vide
  const groups = accGroups(S.accounts, w, _accGroupBy());
  const empty=!S.accounts.length?`<div style="text-align:center;padding:40px 20px;color:var(--text2)">
    <div style="font-size:40px;margin-bottom:12px">🏦</div>
    <div style="font-size:15px;font-weight:600;margin-bottom:6px">Aucun compte</div>
    <div style="font-size:13px">Ajoutez un compte pour commencer</div>
  </div>`:'';
  _skipAccAnim=false;
  return `${renderTopBar(`
    ${_accToolsHTML(groups)}
    <div class="top-btn tap" id="js-acc-view" title="${gridView?'Vue liste':'Vue grille'}">${gridView?_SVG_VIEW_LIST:_SVG_VIEW_GRID}</div>
    <div class="top-btn tap" id="js-acc-add" title="Ajouter un compte">
      <svg width="19" height="19" viewBox="0 0 24 24" fill="currentColor"><path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z"/></svg>
    </div>
  `, navLabel('comptes'))}
  ${_accSummaryHTML(groups, w)}
  <div class="col gap12 px" id="js-acc-list">${groups.map(g => _accGroupHTML(g, w, gridView, anim)).join('')}${empty}</div>`;
}


function _bindAccCards(el: HTMLElement) {
  el.querySelectorAll<HTMLDivElement>('[data-acc]').forEach(c=>c.addEventListener('click',e=>{
    if((e.target as HTMLElement).closest<HTMLDivElement>('[data-menu]')) return;
    if(S.accountId!==c.dataset.acc){S.search='';S.sort='value';S.sortDir=-1;}
    S.accountId=c.dataset.acc!; go('account');
  }));
  el.querySelectorAll<HTMLDivElement>('[data-menu]').forEach(btn=>btn.addEventListener('click',e=>{
    e.stopPropagation();
    openAccMenu(btn.dataset.menu!);
  }));
}


SCREEN_BIND.comptes = function (el, id) {
    _bindAccCards(el);
    // Le glisser-déposer suppose un empilement vertical (voir bindAccDrag) : pas de sens en grille
    // Un glissement par groupe : on réordonne dans son groupe (l'ordre de S.accounts est conservé ailleurs)
    if(S.accountsView!=='grid') el.querySelectorAll<HTMLDivElement>('[data-glist]').forEach(bindAccDrag);
    // Replier / déplier un groupe (mémorisé avec les réglages)
    el.querySelectorAll<HTMLButtonElement>('[data-agroup]').forEach(b=>b.addEventListener('click',()=>{
      const k=b.dataset.agroup!, cur=S.accGroupsClosed||[];
      S.accGroupsClosed=cur.includes(k)?cur.filter(x=>x!==k):[...cur,k];
      saveSettings(); _skipAccAnim=true; renderScreen('comptes');
    }));
    // Tout replier / tout déplier d'un coup (même mémorisation que le repli d'un groupe)
    const allBtn=el.querySelector<HTMLElement>('#js-acc-toggle-all');
    allBtn?.addEventListener('click',()=>{
      // Seuls les groupes affichés changent : les replis de l'autre regroupement sont conservés
      const shown=accGroups(S.accounts,0,_accGroupBy()).map(g=>g.k);
      const others=(S.accGroupsClosed||[]).filter(k=>!shown.includes(k));
      S.accGroupsClosed=allBtn.dataset.all==='close'?[...others,...shown]:others;
      saveSettings(); _skipAccAnim=true; renderScreen('comptes');
    });
    const byBtn=el.querySelector<HTMLElement>('#js-acc-groupby');
    byBtn?.addEventListener('click',()=>{
      S.accountsGroupBy=byBtn.dataset.groupby!;
      saveSettings(); renderScreen('comptes');
    });
    el.querySelector<HTMLDivElement>('#js-acc-add')?.addEventListener('click', () => openAccModal());
    el.querySelector<HTMLDivElement>('#js-acc-view')?.addEventListener('click', ()=>{
      S.accountsView = S.accountsView==='grid' ? 'list' : 'grid';
      saveSettings();
      renderScreen('comptes');
    });
    el.querySelector<HTMLElement>('#js-settings-btn')?.addEventListener('click', ()=>go('settings'));
    el.querySelector<HTMLElement>('#js-assistant-btn')?.addEventListener('click', ()=>go('assistant'));
};
