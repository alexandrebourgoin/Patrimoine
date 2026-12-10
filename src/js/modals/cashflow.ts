// Modale Apports / Retraits d un compte et liste des mouvements de trésorerie.
// Dépend, À L APPEL seulement, de S et des helpers de mon-patrimoine.js. Les écouteurs du DOM sont attachés à l évaluation (le DOM existe : scripts en fin de body).

// ═══════════════════════════════════════════════
// CASHFLOW MODAL
// ═══════════════════════════════════════════════
let _cfAccId: string | null=null, _cfType: AppCashFlow['type']='DEP', _cfEditing: AppCashFlow | null=null;   // _cfEditing : mouvement en cours de modification (null = nouveau)

// Liste des mouvements déjà saisis, avec suppression — indispensable depuis que les
// apports/retraits entrent dans le solde du compte (une saisie erronée le fausse).
function renderCfList(){
  const el=document.getElementById('cf-list'); if(!el) return;
  const acc=S.accounts.find(a=>a.id===_cfAccId);
  const cfs=[...(acc?.cashflows||[])].sort((a,b)=>b.date.localeCompare(a.date));
  if(!acc || !cfs.length){ el.innerHTML=''; return; }
  const accCcy=PU.cfCcy(acc,{});   // devise d'un apport ancien (sans ccy) : celle du compte
  el.innerHTML=`<div class="t-label" style="margin:14px 0 4px">Mouvements enregistrés <span class="t-sm" style="text-transform:none;letter-spacing:0">· touche une ligne pour la modifier</span></div>`+
    cfs.map((c,index)=>{
      const dep=c.type!=='WIT', lab=_cfLabel(acc,c.type);
      return `<div class="tx-item tap${c===_cfEditing?' cf-editing':''}" data-cfedit="${index}" style="padding:10px 0;cursor:pointer${c===_cfEditing?';background:var(--accent-dim);border-radius:10px':''}">
        <div class="tx-dot ${c.type==='INT'?'div':dep?'buy':'sell'}">${c.type==='INT'?'INT':dep?'AP':'RE'}</div>
        <div class="flex1 col gap4" style="min-width:0">
          <div style="font-size:13px;font-weight:700">${lab} · ${fmtDate(c.date)}</div>
          ${c.note?`<div class="t-sm" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(c.note)}</div>`:''}
        </div>
        <div style="font-size:13px;font-weight:800" class="${dep?'t-gain':'t-loss'} t-num">${dep?'+':'−'}${maskedNative(+c.amount||0,PU.cfCcy(acc,c))}</div>
        <div class="tx-del-btn" data-cfdel="${index}" title="Supprimer">
          <svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/></svg>
        </div>
      </div>`;
    }).join('');
  el.querySelectorAll<HTMLDivElement>('[data-cfedit]').forEach(r=>r.addEventListener('click',e=>{
    if((e.target as HTMLElement).closest&&(e.target as HTMLElement).closest<HTMLDivElement>('[data-cfdel]')) return;   // la corbeille garde son rôle
    cfEdit(cfs[Number(r.dataset.cfedit)]);
  }));
  el.querySelectorAll<HTMLDivElement>('[data-cfdel]').forEach(b=>b.addEventListener('click',()=>{
    const acc=S.accounts.find(a=>a.id===_cfAccId); if(!acc) return;
    const movement=cfs[Number(b.dataset.cfdel)];
    const sheet=document.getElementById('cf-modal-sheet'), bg=document.getElementById('cf-modal-bg');
    const restore=()=>{ sheet.style.visibility=''; bg.style.visibility=''; };
    sheet.style.visibility='hidden'; bg.style.visibility='hidden';
    const amount=S.privacy?'● ● ●':fmtNative(movement.amount,PU.cfCcy(acc,movement));
    openConfirm(`Supprimer ce mouvement ? ${_cfLabel(acc,movement.type)} · ${amount} · ${fmtDate(movement.date)}`,()=>{
      restore();
      if (!S.accounts.includes(acc) || !acc.cashflows?.includes(movement)) return toast('Mouvement introuvable');
      acc.cashflows=acc.cashflows.filter(c=>c!==movement);
      if(movement===_cfEditing) { _cfFormReset(acc); dgClean(sheet); }
      else _cfSyncSavings(acc);
      acc.value=accTotal(acc);
      renderCfList();
      renderScreen('account');
      refreshMain();
      toast('Mouvement supprimé');
    },'Supprimer',restore);
  }));
}

// Libellé d'un mouvement : sur un livret, « Versement » ; les intérêts n'existent que sur les livrets (js/features/savings.ts)
function _cfLabel(acc: AppAccount,type: string){ return type==='WIT'?'Retrait':type==='INT'?'Intérêts':isSavingsAccount(acc)?'Versement':'Apport'; }
// Livret : bouton « Intérêts », titre adapté et place restante sous le plafond de versements
function _cfSyncSavings(acc: AppAccount){
  const sv=isSavingsAccount(acc);
  document.getElementById('cf-title').textContent=sv?'Versement / Retrait / Intérêts':'Apport / Retrait';
  document.getElementById('cf-dep-btn').textContent=sv?'Versement':'Apport';
  document.getElementById('cf-int-btn').classList.toggle('hidden',!sv);
  const cap=document.getElementById('cf-cap'), max=sv&&savingsCeiling(acc.type);
  if(max){
    const day=document.getElementById('cf-date').value||_dayKey(Date.now());
    const left=savingsRoomAt(acc,day,(v,c)=>toRefCcy(v,c));
    cap.textContent=`Plafond ${masked(max)} · encore ${masked(left!)} à verser au ${day.split('-').reverse().join('/')} (solde, intérêts compris).`;
  }
  // PEA, PEA-PME : plafond d'apports (un retrait ne libère pas de place), js/features/tax-envelope.ts
  const room=!max&&envelopeDepositRoom(acc,S.accounts,(v,c)=>toRefCcy(v,c));
  if(room) cap.textContent=`Plafond ${room.short} ${masked(room.ceiling)} d'apports · déjà versé ${masked(room.used)} · encore ${masked(room.left)}${room.shared?` (plafond commun PEA + PEA-PME ${masked(room.shared)})`:''}. Un retrait ne libère pas de place.`;
  cap.classList.toggle('hidden',!max&&!room);
}
// Remplit le formulaire : vide (nouveau mouvement) ou avec le mouvement à modifier
function _cfFill(acc: AppAccount,c: AppCashFlow | null){
  _cfType=c?c.type:'DEP';
  document.getElementById('cf-amount').value=c?String(c.amount):'';
  document.getElementById('cf-note').value=c?(c.note||''):'';
  document.getElementById('cf-date').value=c?c.date:_dayKey(Date.now());
  // Chaque apport / retrait a sa devise (par défaut celle du compte) : il alimente la poche de liquidités de cette devise
  const base=acc?.currency||S.currency, cur=c?PU.cfCcy(acc,c):base;
  const sel=document.getElementById('cf-ccy');
  sel.innerHTML=[...new Set([base,cur,...Object.keys(FX_RATES)])].map(x=>`<option value="${x}">${x}</option>`).join('');
  sel.value=cur;
  document.querySelectorAll<HTMLDivElement>('[data-cftype]').forEach(b=>b.classList.toggle('on',b.dataset.cftype===_cfType));
  document.getElementById('cf-submit').textContent=c?'Enregistrer la modification':'Enregistrer';
  const cancel=document.getElementById('cf-edit-cancel'); if(cancel) cancel.classList.toggle('hidden',!c);
  _cfSyncSavings(acc);
}
function _cfFormReset(acc: AppAccount){ _cfEditing=null; _cfFill(acc,null); }
// Modifier un mouvement déjà saisi : le formulaire se remplit, « Enregistrer la modification » le remplace
function cfEdit(c: AppCashFlow){
  const acc=S.accounts.find(a=>a.id===_cfAccId); if(!acc) return;
  if (!(acc.cashflows || []).includes(c)) return;
  _cfEditing=c; _cfFill(acc,c); renderCfList();
  document.getElementById('cf-modal-sheet')?.scrollTo?.({top:0,behavior:'smooth'});
}
function openCfModal(accId: string, movement: AppCashFlow | null = null){
  const acc=S.accounts.find(a=>a.id===accId);
  if(!acc || (typeof linkedGuard==='function' && linkedGuard(acc))) return;
  if (movement && !(acc.cashflows || []).includes(movement)) return toast('Mouvement introuvable');
  _cfAccId=accId; _cfEditing=movement;
  _cfFill(acc,movement);
  renderCfList();
  document.getElementById('cf-modal-bg').classList.add('show');
  document.getElementById('cf-modal-sheet').classList.add('show');
  setTimeout(()=>document.getElementById('cf-amount').focus(),330);
}
function closeCfModal(){
  _cfEditing=null;
  document.getElementById('cf-modal-bg').classList.remove('show');
  document.getElementById('cf-modal-sheet').classList.remove('show');
}
document.getElementById('cf-modal-bg').addEventListener('click',closeCfModal);
document.getElementById('cf-modal-close').addEventListener('click',closeCfModal);
document.querySelectorAll<HTMLDivElement>('[data-cftype]').forEach(b=>b.addEventListener('click',()=>{
  document.querySelectorAll<HTMLDivElement>('[data-cftype]').forEach(x=>x.classList.remove('on'));
  b.classList.add('on');
  _cfType=b.dataset.cftype as AppCashFlow['type'];
}));
document.getElementById('cf-edit-cancel')?.addEventListener('click',()=>{ const acc=S.accounts.find(a=>a.id===_cfAccId); if (acc) _cfFormReset(acc); renderCfList(); });
// Livret : la place restante sous le plafond dépend de la date choisie
document.getElementById('cf-date').addEventListener('change',()=>{ const acc=S.accounts.find(a=>a.id===_cfAccId); if(acc) _cfSyncSavings(acc); });
document.getElementById('cf-submit').addEventListener('click',()=>{
  const amount=parseFloat(document.getElementById('cf-amount').value);
  const date=document.getElementById('cf-date').value||_dayKey(Date.now());
  const note=document.getElementById('cf-note').value.trim();
  if(!(amount>0)){toast('Montant requis');return;}
  const acc=S.accounts.find(a=>a.id===_cfAccId);
  if(!acc) return;
  if(!acc.cashflows) acc.cashflows=[];
  const ccy=document.getElementById('cf-ccy').value||acc.currency||S.currency;
  // Modification : les plafonds se vérifient SANS l'ancien montant du mouvement modifié
  const editing=_cfEditing !== null;
  if (editing && !acc.cashflows.includes(_cfEditing!)) return toast('Mouvement introuvable');
  const chk=editing?{...acc,cashflows:acc.cashflows.filter(c=>c!==_cfEditing)}:acc;
  const accs=editing?S.accounts.map(a=>a===acc?chk:a):S.accounts;
  // Livret : un versement ne peut pas dépasser le plafond (les intérêts, eux, peuvent le dépasser)
  if(_cfType==='DEP'){ const err=savingsDepositError(chk,toRefCcy(amount,ccy),(v,c)=>toRefCcy(v,c),date); if(err){toast(err);return;} }
  // PEA, PEA-PME : le total des apports ne dépasse jamais le plafond, quels que soient les retraits
  if(_cfType==='DEP'){ const err=envelopeDepositError(chk,toRefCcy(amount,ccy),accs,(v,c)=>toRefCcy(v,c)); if(err){toast(err);return;} }
  if(editing) acc.cashflows=acc.cashflows.map(c=>c===_cfEditing?{...c,date,type:_cfType,amount,ccy,note}:c);
  else acc.cashflows.push({id:'cf_'+Date.now().toString(36),date,type:_cfType,amount,ccy,note});
  acc.cashflows.sort((a,b)=>a.date.localeCompare(b.date));
  acc.value=accTotal(acc); // le solde intègre désormais les apports/retraits non investis
  closeCfModal();
  renderScreen('account');
  refreshMain(); // persiste le cashflow (saveData) — sans ça l'apport disparaissait au rechargement
  _cfEditing=null;
  toast(editing?'Mouvement modifié ✓':_cfLabel(acc,_cfType)+(_cfType==='INT'?' enregistrés ✓':' enregistré ✓'));
});


// Fermée par le bouton retour Android et la touche Échap (voir js/core/modals.ts).
registerModal('cf-modal-sheet', closeCfModal);
