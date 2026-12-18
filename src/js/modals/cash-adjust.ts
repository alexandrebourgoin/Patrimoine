// Feuille « Régulariser les liquidités » : plusieurs poches (devises) fixées à une même date. Corrige le niveau de liquidités,
// ni apport ni retrait : son écart (dividendes, frais…) compte dans la performance comme un gain ou une perte. Règles : js/features/cash-pockets.ts (pures).
// Feuille déclarée dans mon-patrimoine.html (#ca-*). Dépend, À L APPEL seulement, de S et des helpers de mon-patrimoine.js.

let _ca: { accId: string; date: string; rows: ReturnType<typeof cashAdjustRows>; editId?: string | null } | null = null;   // { accId, date, rows:[{ccy, val}], editId? } — editId : régularisation en cours de modification
const _caEl = document.getElementById.bind(document);

function openCashAdjust(accId: string) {
  const acc = S.accounts.find(a => a.id === accId); if (!acc) return;
  if (typeof linkedGuard === 'function' && linkedGuard(acc)) return;   // compte lié : lecture seule
  const date = _dayKey(Date.now());
  _ca = { accId, date, rows: cashAdjustRows(acc, date, S.currency) };
  renderCashAdjust();
  _caEl('ca-bg').classList.add('show');
  _caEl('ca-sheet').classList.add('show');
}
function closeCashAdjust() {
  _caEl('ca-bg').classList.remove('show');
  _caEl('ca-sheet').classList.remove('show');
  _ca = null;
}
function _caTotal() {
  if (!_ca) return 0;
  return _ca.rows.reduce((s, r) => { const v = Number(String(r.val).trim().replace(',', '.')); return s + (Number.isFinite(v) ? toRefCcy(v, r.ccy) : 0); }, 0);
}
function renderCashAdjust() {
  const form = _ca;
  if (!form) return;
  const acc = S.accounts.find(a => a.id === form.accId); if (!acc) return;
  const adjs = [...(acc.cashAdjust || [])].sort((a, b) => b.date.localeCompare(a.date));
  const free = Object.keys(FX_RATES).filter(c => !form.rows.some(r => r.ccy === c));
  const rows = form.rows.map(r => `<div class="form-row"><div class="form-field"><div class="form-label">Liquidités en ${esc(r.ccy)}</div><input class="form-input ca-v" data-c="${esc(r.ccy)}" type="number" step="any" inputmode="decimal" value="${esc(r.val)}"></div></div>`).join('');
  const list = adjs.length ? `<div class="t-label" style="margin:16px 0 4px">Régularisations enregistrées <span class="t-sm" style="text-transform:none;letter-spacing:0">· touchez une ligne pour la modifier</span></div>` + adjs.map(a =>
    `<div class="tx-item tap" data-caedit="${esc(a.id)}" style="padding:8px 0;cursor:pointer${a.id === form.editId ? ';background:var(--accent-dim);border-radius:10px' : ''}"><div class="flex1 col gap4" style="min-width:0"><div style="font-size:13px;font-weight:700">${fmtDate(a.date)}</div>
      <div class="t-sm">${Object.entries(a.balances || {}).map(([c, v]) => esc(fmtNative(v, c))).join(' · ')}</div></div>
      <div class="tx-del-btn" data-cadel="${esc(a.id)}" title="Supprimer"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/></svg></div></div>`).join('') : '';
  _caEl('ca-body').innerHTML = `<div class="oa-head" style="margin-bottom:12px">
    <div class="modal-title" style="margin-bottom:0">${form.editId ? 'Modifier la régularisation' : 'Régulariser les liquidités'}</div><div id="ca-close" class="oa-x">✕</div></div>
    <div class="t-sm" style="margin-bottom:12px">Indiquez, pour une même date, le solde réel de chaque poche de liquidités (relevé du courtier). Cela corrige le niveau de liquidités du compte ; ce n'est ni un apport ni un retrait.</div>
    <div class="form-row"><div class="form-field"><div class="form-label">Date</div><input class="form-input" type="date" id="ca-date" value="${esc(form.date)}"></div></div>
    ${rows}
    ${free.length ? `<div style="display:flex;gap:8px;align-items:center;margin:4px 0 10px"><select class="form-input" id="ca-add-sel" style="flex:1;cursor:pointer">${free.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('')}</select><div id="ca-add" class="tap oa-chip">+ Ajouter une devise</div></div>` : ''}
    <div class="t-sm" style="margin-bottom:10px">Total : <b id="ca-tot" class="t-num">${masked(_caTotal())}</b> (devise de l'appli)</div>
    <button class="form-submit" id="ca-save">${form.editId ? 'Enregistrer la modification' : 'Enregistrer'}</button>
    ${form.editId ? `<div class="tap" id="ca-edit-cancel" style="text-align:center;margin-top:10px;font-size:13px;font-weight:600;color:var(--text2);cursor:pointer">Annuler la modification</div>` : ''}${list}`;
}
function saveCashAdjust() {
  const form = _ca;
  if (!form) return;
  const acc = S.accounts.find(a => a.id === form.accId); if (!acc) return;
  const dateErr = cashAdjustDateError(form.date, _dayKey(Date.now()));
  if (dateErr) { toast(dateErr); return; }
  const r = cashAdjustBalances(form.rows);
  if (r.error) { toast(r.error); return; }
  // Modification : l'ancienne régularisation est remplacée (même identifiant), à sa date d'origine ou à la nouvelle
  const editing = form.editId && (acc.cashAdjust || []).some(a => a.id === form.editId) ? form.editId : null;
  const base = editing ? cashAdjustRemove(acc.cashAdjust, editing) : acc.cashAdjust;
  acc.cashAdjust = cashAdjustApply(base, { id: editing || 'ca_' + Date.now().toString(36), date: form.date, balances: r.balances! });
  acc.value = accTotal(acc);
  closeCashAdjust();
  if (S.screen === 'account') renderScreen('account');
  refreshMain();
  toast(editing ? 'Régularisation modifiée ✓' : 'Liquidités régularisées ✓');
}
_caEl('ca-bg').addEventListener('click', closeCashAdjust);
_caEl('ca-body').addEventListener('click', e => {
  if (!_ca) return;
  if ((e.target as HTMLElement).closest<HTMLDivElement>('#ca-close')) return closeCashAdjust();
  if ((e.target as HTMLElement).closest<HTMLDivElement>('#ca-add')) {
    const v = (_caEl('ca-add-sel') as HTMLSelectElement).value;
    if (v) { _ca.rows.push({ ccy: v, val: '0' }); renderCashAdjust(); }
    return;
  }
  if ((e.target as HTMLElement).closest<HTMLButtonElement>('#ca-save')) return saveCashAdjust();
  if ((e.target as HTMLElement).closest<HTMLDivElement>('#ca-edit-cancel')) { caEdit(null); return; }
  const d = (e.target as HTMLElement).closest<HTMLDivElement>('[data-cadel]');
  if (d) { caConfirmDelete(d.dataset.cadel!); return; }
  const ed = (e.target as HTMLElement).closest<HTMLDivElement>('[data-caedit]');
  if (ed) caEdit(ed.dataset.caedit!);
});
// Supprimer une régularisation enregistrée : confirmation d'abord (toute suppression d'une donnée saisie, 15/12/2026)
function caConfirmDelete(id: string) {
  const acc = S.accounts.find(a => a.id === _ca?.accId); if (!acc) return;
  const r = (acc.cashAdjust || []).find(x => x.id === id); if (!r) return;
  const day = r.date ? new Date(r.date + 'T12:00:00').toLocaleDateString('fr-FR') : '';
  openConfirm(`Supprimer la régularisation${day ? ' du ' + day : ''} ? Les liquidités du compte seront recalculées sans elle, à partir des apports et des mouvements.`, () => {
    if (!_ca || _ca.accId !== acc.id) return;
    if (id === _ca.editId) { _ca.editId = null; _ca.date = _dayKey(Date.now()); _ca.rows = cashAdjustRows(acc, _ca.date, S.currency); }
    acc.cashAdjust = cashAdjustRemove(acc.cashAdjust, id);
    if (!acc.cashAdjust.length) delete acc.cashAdjust;
    acc.value = accTotal(acc);
    renderCashAdjust();
    if (S.screen === 'account') renderScreen('account');
    refreshMain();
  });
}
// Modifier une régularisation enregistrée : sa date et ses soldes remplissent le formulaire (null : retour à une nouvelle saisie)
function caEdit(id: string | null) {
  if (!_ca) return;
  const acc = S.accounts.find(a => a.id === _ca?.accId); if (!acc) return;
  const a = id && (acc.cashAdjust || []).find(x => x.id === id);
  if (a) { _ca.editId = a.id; _ca.date = a.date; _ca.rows = Object.entries(a.balances || {}).map(([ccy, v]) => ({ ccy, val: String(v) })); }
  else { _ca.editId = null; _ca.date = _dayKey(Date.now()); _ca.rows = cashAdjustRows(acc, _ca.date, S.currency); }
  renderCashAdjust();
  _caEl('ca-sheet')?.scrollTo?.({ top: 0, behavior: 'smooth' });
}
_caEl('ca-body').addEventListener('input', e => {
  const i = (e.target as HTMLElement).closest<HTMLInputElement>('.ca-v'); if (!i || !_ca) return;
  const r = _ca.rows.find(x => x.ccy === i.dataset.c); if (r) r.val = i.value;
  const el = _caEl('ca-tot');
  if (el) el.innerHTML = masked(_caTotal());
});
_caEl('ca-body').addEventListener('change', e => {
  if ((e.target as HTMLElement).id !== 'ca-date' || !_ca) return;
  const acc = S.accounts.find(a => a.id === _ca?.accId); if (!acc) return;
  _ca.date = (e.target as HTMLInputElement).value || _ca.date;
  if (!_ca.editId) _ca.rows = cashAdjustRows(acc, _ca.date, S.currency);   // en modification, les soldes saisis sont gardés
  renderCashAdjust();
});
registerModal('ca-sheet', closeCashAdjust);
