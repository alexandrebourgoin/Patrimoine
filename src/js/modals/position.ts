// Modales de position : ajout d un titre (autocomplete ticker/ISIN) et modification d un titre.
// Dépend, À L APPEL seulement, de S et des helpers de mon-patrimoine.js. Les écouteurs du DOM sont attachés à l évaluation (le DOM existe : scripts en fin de body).

// Grise dans une liste déroulante les types d'actifs interdits sur le compte (règles : js/features/account-rules.ts).
// keepValue = true : ne touche pas à la valeur courante (titre déjà présent, qui peut ne plus être conforme).
function _applyAssetTypeRules(selectEl: HTMLSelectElement,acc: AppAccount | undefined,keepValue = false){
  const r=assetTypeOptions(acc?.type ?? '',[...selectEl.options].map(o=>o.value),selectEl.value,keepValue);
  [...selectEl.options].forEach(o=>{ o.disabled=r.disabled.includes(o.value); });
  selectEl.value=r.value;
}

// ═══════════════════════════════════════════════
// ADD POSITION MODAL
// ═══════════════════════════════════════════════
let _posAccId: string | null=null;
let _posYahooSymbol: string | null=null;   // symbole Yahoo complet (avec suffixe) si résolu via ISIN, sinon null
// Cotation choisie dans la recherche en ligne (js/features/symbols.ts) : { ticker, cand } ; mémorisée pour toute l'app
// à l'enregistrement de la position (symbolSet), avec le cours et l'heure de cotation reçus
let _posPick: { ticker: string; cand: SymbolCandidate } | null=null;
function openPosModal(accId: string){
  if(S.accounts.find(a=>a.id===accId)?.sync){ toast('Compte synchronisé (lecture seule) : les positions viennent de la source'); return; }
  _posAccId=accId;
  _posYahooSymbol=null; _posPick=null;
  ['pos-ticker','pos-name','pos-qty','pos-pru','pos-country'].forEach(id=>(document.getElementById(id) as HTMLInputElement).value='');
  document.getElementById('pos-type').value='Action';
  _applyAssetTypeRules(document.getElementById('pos-type'),S.accounts.find(a=>a.id===accId));
  document.getElementById('pos-currency').value='EUR';
  document.getElementById('pos-sector').value='Technologie';
  document.getElementById('pos-date').value=PU.dayKey(Date.now());
  document.getElementById('pos-ac-list').classList.add('hidden');
  document.getElementById('pos-ac-list').classList.remove('ac-wide');
  const acl=document.getElementById('pos-ac-list'); if(acl.style) acl.style.maxHeight='';
  if(typeof mvMount==='function') mvMount(_posMvBox(),_posMvCtx);   // frais et devise de règlement du premier achat (js/features/fees.ts)
  document.getElementById('pos-modal-bg').classList.add('show');
  document.getElementById('pos-modal-sheet').classList.add('show');
  setTimeout(()=>document.getElementById('pos-ticker').focus(),330);
}
// Bloc frais et règlement, juste avant le bouton « Ajouter la position » ; le titre n'existe pas encore : décrit par les champs
function _posMvBox(){
  let box=document.getElementById('pos-mv');
  if(!box){ const btn=document.getElementById('pos-submit')!; box=document.createElement('div'); box.id='pos-mv'; btn.parentElement!.insertBefore(box,btn); }
  return box;
}
function _posMvCtx(): MvContext | null {
  const acc=S.accounts.find(a=>a.id===_posAccId); if(!acc) return null;
  const v=(id: string)=>(document.getElementById(id) as HTMLInputElement|null)?.value||'';
  const h={id:'',ticker:v('pos-ticker').trim().toUpperCase(),name:'',type:v('pos-type')||'Action',currency:v('pos-currency')||'EUR',quantity:0,transactions:[]} as unknown as AppHolding;
  return {acc,h,type:'BUY',qty:parseFloat(v('pos-qty'))||0,price:parseFloat(v('pos-pru'))||0};
}
{ const sh=document.getElementById('pos-modal-sheet'), upd=(e: Event)=>{ if(typeof mvRefresh==='function'&&!(e.target as HTMLElement|null)?.closest?.('#pos-mv')) mvRefresh(document.getElementById('pos-mv')); };
  sh?.addEventListener('input',upd); sh?.addEventListener('change',upd); }
function closePosModal(){
  document.getElementById('pos-modal-bg').classList.remove('show');
  document.getElementById('pos-modal-sheet').classList.remove('show');
  document.getElementById('pos-ac-list').classList.add('hidden');
}

// ── Autocomplete for ticker ──
(function initPosAutocomplete(){
  const tickerInp=document.getElementById('pos-ticker');
  const acList=document.getElementById('pos-ac-list');
  function fillFromDB(ticker: string){
    const db=SECURITIES_DB[ticker];
    if(!db) return false;
    document.getElementById('pos-name').value=db.name;
    document.getElementById('pos-type').value=db.type;
    document.getElementById('pos-currency').value=db.currency;
    document.getElementById('pos-country').value=db.country;
    document.getElementById('pos-sector').value=db.sector;
    acList.classList.add('hidden');
    return true;
  }
  function fillFromIsinEntry(entry: { ticker: string; name: string }){
    tickerInp.value=entry.ticker;
    if(!fillFromDB(entry.ticker)) document.getElementById('pos-name').value=entry.name;
    toast(`ISIN résolu : ${entry.ticker} ✓`);
  }
  // Titre hors base : résolution en ligne (nom, devise, type) via le proxy
  async function resolveAndFill(tk: string){
    if(!tk || SECURITIES_DB[tk]) return;
    const info = await resolveTickerOnline(tk);
    if(!info){ toast(`« ${tk} » introuvable en ligne`); return; }
    const nameEl=document.getElementById('pos-name');
    if(!nameEl.value.trim()) nameEl.value=info.name;
    setSelectValue(document.getElementById('pos-currency'), info.currency, info.currency);
    document.getElementById('pos-type').value=info.type;
    toast(`${tk} résolu : ${info.name} (${info.currency}) ✓`);
  }
  // ISIN absent de la base locale : résolution en ligne (ticker, nom, devise, type) via le proxy
  async function resolveIsinAndFill(isin: string){
    const info = await resolveIsinOnline(isin);
    if(!info){ toast(`ISIN « ${isin} » introuvable en ligne`); return; }
    tickerInp.value=info.ticker;
    _posYahooSymbol=info.yahooSymbol||null;   // suffixe Yahoo (ex. .PA) mémorisé à part, jamais affiché
    const nameEl=document.getElementById('pos-name');
    if(!nameEl.value.trim()) nameEl.value=info.name;
    setSelectValue(document.getElementById('pos-currency'), info.currency, info.currency);
    document.getElementById('pos-type').value=info.type;
    toast(`ISIN résolu : ${info.ticker} (${info.name}) ✓`);
  }
  // Hauteur de la liste = place réellement visible sous le champ (clavier ouvert compris) : au-delà, la liste défile
  function fitAcList(){
    if(acList.classList.contains('hidden') || !acList.style || !acList.getBoundingClientRect) return;
    const vv=window.visualViewport;
    const bottom=vv ? vv.offsetTop+vv.height : window.innerHeight;
    const top=acList.getBoundingClientRect().top;
    acList.style.maxHeight=Math.max(160, Math.floor(bottom-top-12))+'px';
  }
  const posSheet=document.getElementById('pos-modal-sheet');
  if(posSheet && posSheet.addEventListener) posSheet.addEventListener('scroll', fitAcList, {passive:true});
  if(typeof window!=='undefined' && window.visualViewport){
    window.visualViewport.addEventListener('resize', fitAcList);
    window.visualViewport.addEventListener('scroll', fitAcList);
  }
  // Recherche en ligne (bourse + cryptos) : les cotations s'affichent dans la liste ; un toucher remplit la fiche
  let _acCands: SymbolCandidate[]=[], _acBusy=false;
  async function searchOnline(q: string){
    _acBusy=true;
    acList.classList.add('ac-wide');
    acList.innerHTML=`<div class="ac-item ac-empty"><span class="ac-tick">…</span><span class="ac-name">Recherche de « ${esc(q)} »…</span></div>`;
    acList.classList.remove('hidden');
    fitAcList();
    try{
      _acCands=await symbolSearchAll(q);
      if(tickerInp.value.trim().toUpperCase()!==q && !_acBusy) return;
      acList.innerHTML=_acCands.length ? _acCands.map((c,i)=>`<div class="ac-item ac-cand" data-cand="${i}">
          <span class="ac-tick">${esc(c.ticker.slice(0,6))}</span>
          <span class="ac-name">${esc(c.name)}<span class="ac-place">${esc([c.kind==='yahoo'?c.id:'',c.place,c.currency].filter(Boolean).join(' · '))}</span></span>
          <span class="ac-sub">${c.price!=null?esc(fmtNative(c.price,c.currency||'EUR')):''}</span>
        </div>`).join('')
        : `<div class="ac-item ac-empty"><span class="ac-tick">∅</span><span class="ac-name">Rien trouvé : essayez le nom ou l'ISIN, ou saisissez la position à la main</span></div>`;
    }catch(e){
      acList.innerHTML=`<div class="ac-item ac-empty"><span class="ac-tick">!</span><span class="ac-name">${esc((e as { message?: string }).message||'Recherche impossible')}</span></div>`;
    }finally{ _acBusy=false; fitAcList(); acList.scrollTop=0; }
  }
  function pickCandidate(c: SymbolCandidate){
    tickerInp.value=c.ticker;
    _posYahooSymbol=null;
    _posPick={ticker:c.ticker,cand:c};
    document.getElementById('pos-name').value=c.name.replace(/ \([A-Z0-9]+\)$/,'');
    if(c.currency) setSelectValue(document.getElementById('pos-currency'), c.currency, c.currency);
    document.getElementById('pos-type').value=c.type;
    // Pays (indispensable sur un PEA) : base des titres, sinon place de cotation (Paris → France…), sinon laissé à saisir
    const db=SECURITIES_DB[String(c.ticker).toUpperCase()], ctry=(db&&db.country)||symbolCountryOf(c);
    if(ctry) document.getElementById('pos-country').value=ctry;
    if(db&&db.sector) document.getElementById('pos-sector').value=db.sector;
    acList.classList.add('hidden');
    toast(`${c.ticker} : cotation ${c.kind==='cg'?'CoinGecko':c.id} retenue ✓`);
  }
  tickerInp.addEventListener('input',()=>{
    acList.classList.remove('ac-wide'); if(acList.style) acList.style.maxHeight='';
    _posYahooSymbol=null;   // toute frappe manuelle invalide un précédent symbole Yahoo résolu par ISIN
    _posPick=null;
    const q=tickerInp.value.trim().toUpperCase();
    if(!q){acList.classList.add('hidden');return;}
    // ISIN detection: 12 chars, 2 letters + 10 alphanumeric
    if(/^[A-Z]{2}[A-Z0-9]{10}$/.test(q)){
      const entry=ISIN_MAP[q];
      if(entry){
        fillFromIsinEntry(entry);
        acList.classList.add('hidden');
        return;
      }
      // ISIN absent de la base locale → proposer une résolution en ligne (recherche Yahoo)
      acList.innerHTML=`<div class="ac-item ac-empty" data-search="${q}">
        <span class="ac-tick">🔍</span>
        <span class="ac-name">Chercher l'ISIN « ${q} » en ligne</span>
        <span class="ac-sub">places, devises, cours</span>
      </div>`;
      acList.classList.remove('hidden');
      return;
    }
    const matches=Object.entries(SECURITIES_DB).filter(([k,v])=>
      k.startsWith(q)||v.name.toUpperCase().includes(q)
    ).slice(0,6);
    if(!matches.length){
      const safe=q.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/"/g,'&quot;');
      acList.innerHTML=`<div class="ac-item ac-empty" data-search="${safe}">
        <span class="ac-tick">🔍</span>
        <span class="ac-name">Chercher « ${safe} » en ligne</span>
        <span class="ac-sub">bourse et cryptos</span>
      </div>`;
      acList.classList.remove('hidden');
      return;
    }
    acList.innerHTML=matches.map(([ticker,db])=>
      `<div class="ac-item" data-ticker="${ticker}">
        <span class="ac-tick">${ticker}</span>
        <span class="ac-name">${db.name}</span>
        <span class="ac-sub">${db.type} · ${db.currency}</span>
      </div>`
    ).join('')+`<div class="ac-item ac-empty" data-search="${q.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/"/g,'&quot;')}">
        <span class="ac-tick">🔍</span><span class="ac-name">Autre cotation : chercher en ligne</span><span class="ac-sub">bourse et cryptos</span></div>`;
    acList.classList.remove('hidden');
  });
  acList.addEventListener('click',e=>{
    const item=(e.target as HTMLElement).closest<HTMLDivElement>('.ac-item');
    if(!item) return;
    if(item.dataset.search){ searchOnline(item.dataset.search); return; }
    if(item.dataset.cand){ const c=_acCands[+item.dataset.cand]; if(c) pickCandidate(c); return; }
    if(!item.dataset.ticker) return;
    tickerInp.value=item.dataset.ticker;
    fillFromDB(item.dataset.ticker);
  });
  // La liste reste ouverte pendant une recherche ou quand elle montre des cotations à choisir
  tickerInp.addEventListener('blur',()=>setTimeout(()=>{ if(!_acBusy && !acList.querySelector<HTMLDivElement>('.ac-cand')) acList.classList.add('hidden'); },200));
  tickerInp.addEventListener('change',()=>{
    // Cotation choisie, recherche en cours, ou liste encore ouverte (l'utilisateur la touche) : pas de résolution automatique
    if(_posPick || _acBusy || !acList.classList.contains('hidden')) return;
    const tk=tickerInp.value.trim().toUpperCase();
    if(/^[A-Z]{2}[A-Z0-9]{10}$/.test(tk)){
      const entry=ISIN_MAP[tk];
      if(entry) fillFromIsinEntry(entry); else resolveIsinAndFill(tk);
      return;
    }
    if(!fillFromDB(tk)) resolveAndFill(tk);
  });
})();

document.getElementById('pos-modal-bg').addEventListener('click',closePosModal);
document.getElementById('pos-modal-close').addEventListener('click',closePosModal);
document.getElementById('pos-submit').addEventListener('click',()=>{
  const ticker=document.getElementById('pos-ticker').value.trim().toUpperCase();
  const name=document.getElementById('pos-name').value.trim()||ticker;
  const qty=parseFloat(document.getElementById('pos-qty').value);
  const pru=parseFloat(document.getElementById('pos-pru').value);
  const country=document.getElementById('pos-country').value.trim()||'Inconnu';
  const sector=document.getElementById('pos-sector').value||'Autre';
  const type=document.getElementById('pos-type').value;
  const currency=document.getElementById('pos-currency').value;
  const dateVal=document.getElementById('pos-date').value||PU.dayKey(Date.now());
  if(!ticker||!(qty>0)||!(pru>0)){toast('Ticker, quantité et PRU requis');return;}
  const acc=S.accounts.find(a=>a.id===_posAccId);
  if(!acc) return;
  if(typeof mvRefresh==='function') mvRefresh(document.getElementById('pos-mv'));   // devise du titre à jour (choisie par la recherche)
  const mv=typeof mvRead==='function'?mvRead(document.getElementById('pos-mv')):{};
  if(mv.error){toast(mv.error);return;}
  const buy: AppTransaction={date:dateVal,type:'BUY',qty,price:pru};
  if(typeof mvApply==='function') mvApply(buy,mv);
  // Un titre résolu en ligne peut imposer son type : la règle du compte est revérifiée à l'enregistrement
  const typeErr=assetTypeError(acc,type,country);
  if(typeErr){toast(typeErr);return;}
  const same=acc.holdings.find(h=>h.ticker===ticker);
  if(same && !holdingClosed(same)){toast('Ce ticker existe déjà dans ce compte');return;}
  if(same){ reopenHolding(acc,same,buy); return; }   // titre soldé : on reprend sa position et ses mouvements
  const hid=ticker+'_'+Date.now().toString(36);
  const newH: AppHolding={id:hid,ticker,name,quantity:qty,avgBuyPrice:pru,currentPrice:pru,
    type,country,sector,currency,
    ...(_posYahooSymbol && _posYahooSymbol!==ticker ? {yahooSymbol:_posYahooSymbol} : {}),
    ...(_posPick && _posPick.ticker===ticker && _posPick.cand.price != null && _posPick.cand.price>0 ? {currentPrice:_posPick.cand.price, priceAt:Date.now(), ...(_posPick.cand.quoteAt?{quoteAt:_posPick.cand.quoteAt}:{})} : {}),
    transactions:[buy],
    value:qty*pru,pnl:0,pnlPct:0,pnlRef:0,valueRef:+toRefCcy(qty*pru,currency).toFixed(2)};
  // Cotation choisie en ligne : mémorisée pour toute l'app (toutes les positions de ce ticker, suivi, historiques)
  if(_posPick && _posPick.ticker===ticker) symbolSet(ticker, symbolEntry(_posPick.cand));
  acc.holdings.push(newH);
  recalcHolding(newH);
  acc.value=accTotal(acc);
  closePosModal();
  if(S.screen==='account'&&S.accountId===_posAccId) renderHoldsHTML(acc);
  refreshMain();
  toast(`${ticker} ajouté ✓`);
});

// Rachat d'un titre soldé du compte : nouvel achat ajouté à ses mouvements (PRU, plus-value réalisée et historique conservés)
function reopenHolding(acc: AppAccount,h: AppHolding,tx: Pick<AppTransaction, 'date' | 'qty' | 'price' | 'fee' | 'settle'>){
  h.transactions=[...(h.transactions||[]),{date:tx.date,type:'BUY',qty:tx.qty,price:tx.price,...(tx.fee?{fee:tx.fee}:{}),...(tx.settle?{settle:tx.settle}:{})}];
  // Cotation choisie en ligne dans la fenêtre (recherche de cotation, si présente) : mémorisée et cours posé, comme pour un nouvel ajout
  const pick=typeof _posPick!=='undefined'?_posPick:null;
  if(pick&&pick.ticker===h.ticker&&pick.cand){
    if(typeof symbolSet==='function'&&typeof symbolEntry==='function') symbolSet(h.ticker,symbolEntry(pick.cand));
    if(pick.cand.price != null && pick.cand.price>0){ h.currentPrice=pick.cand.price; h.priceAt=Date.now(); if(pick.cand.quoteAt) h.quoteAt=pick.cand.quoteAt; }
    delete h.manualPrice; delete h.manualAt;
  }
  recalcHolding(h);
  acc.value=accTotal(acc);
  closePosModal();
  if(S.screen==='account'&&S.accountId===acc.id) renderHoldsHTML(acc);
  refreshMain();
  toast(`${h.ticker} : position reprise, historique conservé ✓`);
}

// ═══════════════════════════════════════════════
// EDIT HOLDING
// ═══════════════════════════════════════════════
let _ehAccId: string | null=null,_ehHoldId: string | null=null,_ehManual=false;
function openEditHolding(accId: string,holdId: string){
  if(typeof linkedGuard==='function'&&linkedGuard(S.accounts.find(a=>a.id===accId))) return;   // compte lié : lecture seule
  _ehAccId=accId; _ehHoldId=holdId;
  const acc=S.accounts.find(a=>a.id===accId);
  const h=acc?.holdings.find(h=>h.id===holdId); if(!acc || !h) return;
  document.getElementById('eh-ticker').value=h.ticker;
  document.getElementById('eh-name').value=h.name||'';
  document.getElementById('eh-type').value=h.type||'Action';
  _applyAssetTypeRules(document.getElementById('eh-type'),acc,true);   // types interdits grisés, valeur actuelle conservée
  document.getElementById('eh-currency').value=h.currency||'EUR';
  document.getElementById('eh-country').value=h.country||'';
  document.getElementById('eh-sector').value=h.sector||'Autre';
  document.getElementById('eh-price').value=h.currentPrice||'';
  _ehManual=h.manualPrice===true;
  document.getElementById('eh-manual-tog').classList.toggle('on',_ehManual);
  document.getElementById('edit-holding-bg').classList.add('show');
  document.getElementById('edit-holding-sheet').classList.add('show');
}
function closeEditHolding(){
  document.getElementById('edit-holding-bg').classList.remove('show');
  document.getElementById('edit-holding-sheet').classList.remove('show');
  _ehAccId=null; _ehHoldId=null;
}
document.getElementById('edit-holding-bg').addEventListener('click',closeEditHolding);
document.getElementById('edit-holding-close').addEventListener('click',closeEditHolding);
// Supprimer la position (avec confirmation) : l'action a quitté les lignes de l'écran Compte pour la fiche du titre
document.getElementById('eh-delete').addEventListener('click',()=>{
  const accId=_ehAccId, holdId=_ehHoldId;
  closeEditHolding();
  if (accId && holdId) deleteHolding(accId,holdId);
});
document.getElementById('eh-manual-tog').addEventListener('click',()=>{
  _ehManual=!_ehManual;
  document.getElementById('eh-manual-tog').classList.toggle('on',_ehManual);
});
document.getElementById('eh-submit').addEventListener('click',()=>{
  const acc=S.accounts.find(a=>a.id===_ehAccId);
  const h=acc?.holdings.find(h=>h.id===_ehHoldId); if(!acc || !h) return;
  const newTicker=document.getElementById('eh-ticker').value.trim().toUpperCase();
  if(!newTicker){toast('Ticker requis');return;}
  // Une modification de type ou de pays n'est refusée que si elle crée une combinaison interdite ; un titre déjà non conforme reste modifiable
  const newType=document.getElementById('eh-type').value;
  const newCountry=document.getElementById('eh-country').value.trim()||h.country;
  if(newType!==h.type||newCountry!==h.country){
    const typeErr=assetTypeError(acc,newType,newCountry);
    if(typeErr){toast(typeErr);return;}
  }
  if(newTicker!==h.ticker){
    if(acc.holdings.find(o=>o.id!==h.id&&o.ticker===newTicker)){toast('Ce ticker existe déjà dans ce compte');return;}
    h.ticker=newTicker;
    delete h.yahooSymbol; // le suffixe Yahoo mémorisé référait à l'ancien ticker
  }
  const newName=document.getElementById('eh-name').value.trim();
  if(newName) h.name=newName;
  h.type=newType;
  h.currency=document.getElementById('eh-currency').value;
  h.country=newCountry;
  h.sector=document.getElementById('eh-sector').value;
  const newPrice=parseFloat(document.getElementById('eh-price').value);
  if(newPrice>0){
    h.currentPrice=newPrice;
    recalcHolding(h);
    acc.value=accTotal(acc);
  }
  // Cours saisi à la main : protégé de l'actualisation et exclu de « Non synchro » (js/services/prices.ts)
  // Date de saisie : à chaque nouveau cours, ou au passage en « saisi à la main » (rappel au-delà d'un mois : js/features/symbols.ts)
  if(_ehManual){ if(newPrice>0 || h.manualPrice!==true || !h.manualAt) h.manualAt=Date.now(); h.manualPrice=true; }
  else { delete h.manualPrice; delete h.manualAt; }
  saveAccounts();
  closeEditHolding();
  renderScreen('stock');
  refreshMain();
  toast(`${h.ticker} mis à jour ✓`);
});

// Fermée par le bouton retour Android et la touche Échap (voir js/core/modals.ts).
registerModal('pos-modal-sheet', closePosModal);
registerModal('edit-holding-sheet', closeEditHolding);
