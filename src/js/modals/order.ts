// Modales d ordres : modification d une transaction et ajout d un ordre (achat / vente / dividende).
// Dépend, À L APPEL seulement, de S et des helpers de mon-patrimoine.js. Les écouteurs du DOM sont attachés à l évaluation (le DOM existe : scripts en fin de body).

// ═══════════════════════════════════════════════
// EDIT TRANSACTION MODAL
// ═══════════════════════════════════════════════
let _editTxAccId: string | null=null, _editTxHoldId: string | null=null, _editTxIdx: number | null=null, _editTxType: AppTransaction['type']='BUY';

function openEditTx(accId: string, holdId: string, idx: number){
  if(typeof linkedGuard==='function'&&linkedGuard(S.accounts.find(a=>a.id===accId))) return;   // compte lié : lecture seule
  _editTxAccId=accId; _editTxHoldId=holdId; _editTxIdx=idx;
  const acc=S.accounts.find(a=>a.id===accId);
  const h=acc?.holdings.find(h=>h.id===holdId);
  if(!h||idx<0||idx>=h.transactions.length) return;
  const tx=h.transactions[idx];
  if(tx.swap){toast("Un échange se corrige en le supprimant puis en le saisissant à nouveau");return;}
  _editTxType=tx.type;
  document.querySelectorAll<HTMLDivElement>('#edit-type-btns .type-btn').forEach(b=>{
    b.classList.toggle('on',b.dataset.etype===tx.type);
  });
  document.getElementById('edit-tx-qty').value=String(tx.qty);
  document.getElementById('edit-tx-price').value=String(tx.price);
  document.getElementById('edit-tx-date').value=tx.date;
  if(acc&&typeof mvMount==='function') mvMount(_mvBox('edit-mv','edit-tx-submit'),()=>_editMvCtx(),{fee:tx.fee||0,settle:tx.settle});   // frais et devise de règlement déjà saisis
  document.getElementById('edit-tx-bg').classList.add('show');
  document.getElementById('edit-tx-sheet').classList.add('show');
}
function closeEditTx(){
  document.getElementById('edit-tx-bg').classList.remove('show');
  document.getElementById('edit-tx-sheet').classList.remove('show');
}
document.getElementById('edit-tx-bg').addEventListener('click',closeEditTx);
document.getElementById('edit-tx-close').addEventListener('click',closeEditTx);
document.querySelectorAll<HTMLDivElement>('#edit-type-btns .type-btn').forEach(b=>b.addEventListener('click',()=>{
  document.querySelectorAll<HTMLDivElement>('#edit-type-btns .type-btn').forEach(x=>x.classList.remove('on'));
  b.classList.add('on');
  _editTxType=b.dataset.etype as AppTransaction['type'];
  _mvRef('edit-mv');
}));
['edit-tx-qty','edit-tx-price'].forEach(id=>document.getElementById(id)!.addEventListener('input',()=>_mvRef('edit-mv')));
document.getElementById('edit-tx-submit').addEventListener('click',()=>{
  const qty=parseFloat(document.getElementById('edit-tx-qty').value);
  const price=parseFloat(document.getElementById('edit-tx-price').value);
  const date=document.getElementById('edit-tx-date').value;
  if(!(qty>0)||!(price>0)||!date){toast('Quantité, prix et date requis');return;}
  const acc=S.accounts.find(a=>a.id===_editTxAccId);
  const h=acc?.holdings.find(h=>h.id===_editTxHoldId);
  if(!acc || !h){toast('Position introuvable');return;}
  if (_editTxIdx === null) return;
  const mv=typeof mvRead==='function'?mvRead(document.getElementById('edit-mv')):{};
  if(mv.error){toast(mv.error);return;}
  const edited: AppTransaction={date,type:_editTxType,qty,price};
  if(typeof mvApply==='function') mvApply(edited,mv);
  const editErr=txCheckEdit(h.transactions,_editTxIdx,edited);
  if(editErr){toast(editErr);return;}
  h.transactions[_editTxIdx]=edited;
  recalcHolding(h);
  acc.value=accTotal(acc);
  closeEditTx();
  renderScreen('stock');
  refreshMain();
  toast('Mouvement modifié ✓');
});


// ═══════════════════════════════════════════════
// ADD ORDER MODAL
// ═══════════════════════════════════════════════
let _mAccId: string | null=null, _mHoldId: string | null=null, _mType: AppTransaction['type']='BUY';
let _mSwap=false;   // échange entre cryptos (deux jambes, sans liquidités : js/features/fees.ts)

// Bloc frais et règlement : créé une fois, juste avant le bouton d'enregistrement de la modale
function _mvBox(id: string, beforeId: string){
  let box=document.getElementById(id);
  if(!box){ const btn=document.getElementById(beforeId)!; box=document.createElement('div'); box.id=id; btn.parentElement!.insertBefore(box,btn); }
  return box;
}
// Sans js/features/fees.ts (tests), la modale reste celle d'avant : quantité, prix, date
function _mvRef(id: string){ if(typeof mvRefresh==='function') mvRefresh(document.getElementById(id)); }
function _mvNum(id: string){ return parseFloat((document.getElementById(id) as HTMLInputElement|null)?.value||'')||0; }
function _editMvCtx(): MvContext | null {
  const acc=S.accounts.find(a=>a.id===_editTxAccId), h=acc?.holdings.find(x=>x.id===_editTxHoldId);
  return acc&&h?{acc,h,type:_editTxType,qty:_mvNum('edit-tx-qty'),price:_mvNum('edit-tx-price')}:null;
}
function _addMvCtx(): MvContext | null {
  const acc=S.accounts.find(a=>a.id===_mAccId), h=acc?.holdings.find(x=>x.id===_mHoldId);
  return acc&&h?{acc,h,type:_mSwap?'SWAP':_mType,qty:_mvNum('modal-qty'),price:_mvNum('modal-price')}:null;
}
// Sens « Échange » proposé sur une crypto seulement ; champs de l'échange sous le sens
function _mSetSwapUI(acc: AppAccount, h: AppHolding){
  const btns=document.getElementById('modal-type-btns')!;
  let sb=btns.querySelector<HTMLDivElement>('[data-type="SWAP"]');
  if(!sb){
    sb=document.createElement('div'); sb.className='type-btn swap'; sb.dataset.type='SWAP'; sb.textContent='Échange'; btns.appendChild(sb);
    sb.addEventListener('click',()=>{
      btns.querySelectorAll<HTMLDivElement>('.type-btn').forEach(x=>x.classList.toggle('on',x===sb));
      _mSwap=true; _mType='BUY'; _mSwapLabels();
    });
  }
  sb.classList.toggle('hidden',h.type!=='Crypto'); sb.classList.remove('on');
  const box=_mvBox('modal-swap','modal-mv');
  box.innerHTML=h.type==='Crypto'?swapFieldsHTML(acc,h):'';
  box.classList.add('hidden');
}
function _mSwapLabels(){
  const lbl=(id: string)=>document.querySelector<HTMLInputElement>('#'+id)!.closest<HTMLDivElement>('.form-field')!.querySelector<HTMLDivElement>('.form-label')!;
  document.getElementById('modal-swap')?.classList.toggle('hidden',!_mSwap);
  if(_mSwap){ lbl('modal-qty').textContent='Quantité reçue'; lbl('modal-price').textContent='Prix unitaire reçu'; }
  _mvRef('modal-mv');
}

function openAddOrder(accId: string, holdId: string) {
  if(typeof linkedGuard==='function'&&linkedGuard(S.accounts.find(a=>a.id===accId))) return;   // compte lié : lecture seule
  _mAccId=accId; _mHoldId=holdId; _mType='BUY';
  const acc=S.accounts.find(a=>a.id===accId);
  const h=acc?.holdings.find(h=>h.id===holdId);
  if(!h) return;
  document.getElementById('modal-ticker').textContent=h.ticker;
  document.getElementById('modal-name').textContent=h.name;
  document.getElementById('modal-qty').value='';
  document.getElementById('modal-price').value=h.currentPrice.toFixed(2);
  document.getElementById('modal-date').value=_dayKey(Date.now());
  document.querySelectorAll<HTMLDivElement>('#modal-type-btns .type-btn').forEach(b=>b.classList.toggle('on',b.dataset.type==='BUY'));
  document.querySelector<HTMLInputElement>('#modal-qty')!.closest<HTMLDivElement>('.form-field')!.querySelector<HTMLDivElement>('.form-label')!.textContent='Quantité';
  document.querySelector<HTMLInputElement>('#modal-price')!.closest<HTMLDivElement>('.form-field')!.querySelector<HTMLDivElement>('.form-label')!.textContent='Prix unitaire';
  _mSwap=false;
  if(acc&&typeof mvMount==='function'){ mvMount(_mvBox('modal-mv','modal-submit'),_addMvCtx); _mSetSwapUI(acc,h); }
  document.getElementById('modal-bg').classList.add('show');
  document.getElementById('modal-sheet').classList.add('show');
  setTimeout(()=>document.getElementById('modal-qty').focus(),330);
}

function closeModal() {
  document.getElementById('modal-bg').classList.remove('show');
  document.getElementById('modal-sheet').classList.remove('show');
}

document.getElementById('modal-bg').addEventListener('click', closeModal);
document.getElementById('modal-close').addEventListener('click', closeModal);

document.querySelectorAll<HTMLDivElement>('#modal-type-btns .type-btn').forEach(b=>b.addEventListener('click',()=>{
  document.querySelectorAll<HTMLDivElement>('#modal-type-btns .type-btn').forEach(x=>x.classList.remove('on'));
  b.classList.add('on');
  _mType=b.dataset.type as AppTransaction['type'];
  const qtyLabel=document.querySelector<HTMLInputElement>('#modal-qty')!.closest<HTMLDivElement>('.form-field')!.querySelector<HTMLDivElement>('.form-label')!;
  qtyLabel.textContent=_mType==='DIV'?'Nb actions':'Quantité';
  const priceLabel=document.querySelector<HTMLInputElement>('#modal-price')!.closest<HTMLDivElement>('.form-field')!.querySelector<HTMLDivElement>('.form-label')!;
  priceLabel.textContent=_mType==='DIV'?'Dividende/action':'Prix unitaire';
  if(_mSwap){ _mSwap=false; document.querySelector<HTMLDivElement>('#modal-type-btns [data-type="SWAP"]')?.classList.remove('on'); }
  _mSwapLabels();
}));
['modal-qty','modal-price'].forEach(id=>document.getElementById(id)!.addEventListener('input',()=>_mvRef('modal-mv')));

document.getElementById('modal-submit').addEventListener('click',()=>{
  const qty=parseFloat(document.getElementById('modal-qty').value);
  const price=parseFloat(document.getElementById('modal-price').value);
  const date=document.getElementById('modal-date').value||_dayKey(Date.now());
  if(!(qty>0)||!(price>0)){toast('Quantité et prix requis');return;}
  const acc=S.accounts.find(a=>a.id===_mAccId);
  const h=acc?.holdings.find(h=>h.id===_mHoldId);
  if(!acc || !h){toast('Position introuvable');return;}
  if(_mSwap){   // échange : vente de la crypto cédée et achat de celle-ci, à la même date
    const from=acc.holdings.find(x=>x.id===(document.getElementById('swap-from') as HTMLSelectElement|null)?.value);
    if(!from){toast('Choisissez la crypto cédée');return;}
    const swErr=swapExecute(acc,h,from,date,qty,price,_mvNum('swap-qty'));
    if(swErr){toast(swErr);return;}
    closeModal();
    if(document.querySelector<HTMLDivElement>('#s-account #js-holds')) renderHoldsHTML(acc);
    if(S.screen==='stock') renderScreen('stock');
    refreshMain();
    toast(`Échange ${from.ticker} → ${h.ticker} enregistré ✓`);
    return;
  }
  const mv=typeof mvRead==='function'?mvRead(document.getElementById('modal-mv')):{};
  if(mv.error){toast(mv.error);return;}
  const added: AppTransaction={date,type:_mType,qty,price};
  if(typeof mvApply==='function') mvApply(added,mv);
  const addErr=txCheckAdd(h.transactions,added);
  if(addErr){toast(addErr);return;}
  h.transactions.push(added);
  // recalcHolding recompute tout (dont valueRef/pnlRef, que le calcul manuel oubliait :
  // accSum lit valueRef → patrimoine faux jusqu'au prochain fetch), comme edit-tx-submit
  recalcHolding(h);
  acc.value=accTotal(acc);
  closeModal();
  const accEl=document.getElementById('s-account');
  const holdsEl=accEl?.querySelector<HTMLDivElement>('#js-holds');
  if(holdsEl) renderHoldsHTML(acc);
  if(S.screen==='stock') renderScreen('stock');   // la fiche titre affiche ses mouvements : à réafficher après l'ajout
  refreshMain();
  const lbl={BUY:'Achat',SELL:'Vente',DIV:'Dividende'}[_mType];
  toast(`${lbl} enregistré ✓`);
});



// Fermée par le bouton retour Android et la touche Échap (voir js/core/modals.ts).
registerModal('edit-tx-sheet', closeEditTx);
registerModal('modal-sheet', closeModal);
