// Frais et règlement des mouvements (achat, vente, dividende) et échanges entre cryptos.
// - Tarification du compte (acc.fees, optionnelle) : estimation des frais proposée à la saisie, toujours modifiable.
// - Frais d'un mouvement (tx.fee, devise du titre) : ajoutés au prix de revient (PRU frais compris), retirés du produit d'une vente.
// - Règlement (tx.settle) : poche de liquidités débitée ou créditée quand elle n'est pas dans la devise du titre,
//   avec le montant réellement passé (frais compris) ; le taux de change en découle.
// - Échange entre cryptos (tx.swap) : une vente et un achat portant le même identifiant, sans effet sur les liquidités.
// Les calculs de liquidités et de PRU sont dans utils.ts (txCashEffect, recalcHolding). Dépend, À L'APPEL seulement, de S et des helpers de mon-patrimoine.ts.

interface AccountFees {
  fixed?: number;   // par ordre, devise du compte
  pct?: number;     // % du montant de l'ordre
  min?: number;     // minimum par ordre, devise du compte
  max?: number;     // maximum par ordre, devise du compte
  fxPct?: number;   // % de frais de change, quand l'ordre est réglé dans une autre devise que celle du titre
  ttf?: boolean;    // taxe sur les transactions financières (0,4 %) à l'achat d'actions françaises
}
interface AppAccount { fees?: AccountFees }
interface AppTransaction {
  fee?: number;                              // devise du titre
  settle?: { ccy: string; amount: number };  // montant débité ou crédité dans cette devise, frais compris
  swap?: string;                             // identifiant commun aux deux jambes d'un échange
}

const FEE_TTF_PCT = 0.4;
const FEE_PEA_CAP_PCT = 0.5;   // plafond légal des frais d'un ordre passé en ligne sur un PEA

function _feeConv(v: number, from: string, to: string) { return from === to ? v : PU.toRefCcy(v, from, FX_RATES, to); }
function _feeR2(v: number) { return Math.round(v * 100) / 100; }
function _feeNum(v: string | null | undefined) { const s = String(v ?? '').trim().replace(',', '.'); return s === '' ? null : Number(s); }

// Une tarification utile : au moins un champ renseigné
function accHasFees(acc: Partial<AppAccount> | null | undefined) {
  const f = acc && acc.fees;
  return !!f && (['fixed', 'pct', 'min', 'max', 'fxPct'] as const).some(k => +f[k]! > 0) || !!(f && f.ttf);
}

// Frais estimés d'un ordre, dans la devise de l'ordre (amount = quantité × prix, même devise). null : pas de tarification.
function accFeeEstimate(acc: Partial<AppAccount> | null | undefined, amount: number,
  opts: { ccy?: string; crossCcy?: boolean; side?: 'BUY' | 'SELL'; ticker?: string; assetType?: string } = {}): number | null {
  if (!accHasFees(acc) || !(amount > 0)) return null;
  const f = acc!.fees!, ccy = opts.ccy || acc!.currency || 'EUR', accCcy = acc!.currency || 'EUR';
  const inCcy = (v: number) => _feeConv(v, accCcy, ccy);
  let fee = (+f.fixed! > 0 ? inCcy(+f.fixed!) : 0) + (+f.pct! > 0 ? amount * +f.pct! / 100 : 0);
  if (+f.min! > 0) fee = Math.max(fee, inCcy(+f.min!));
  if (+f.max! > 0) fee = Math.min(fee, inCcy(+f.max!));
  if (opts.crossCcy && +f.fxPct! > 0) fee += amount * +f.fxPct! / 100;
  if (f.ttf && opts.side === 'BUY' && /\.PA$/i.test(opts.ticker || '') && (!opts.assetType || opts.assetType === 'Action')) fee += amount * FEE_TTF_PCT / 100;
  return _feeR2(fee);
}

// Frais payés sur le compte (devise de l'appli)
function accFeesPaid(acc: AppAccount) {
  let s = 0;
  (acc.holdings || []).forEach(h => (h.transactions || []).forEach(tx => { if (+tx.fee! > 0) s += toRefCcy(+tx.fee!, h.currency || 'EUR'); }));
  return _feeR2(s);
}

// ═══════════════════════════════════════════════
// TARIFICATION DU COMPTE (modale « Modifier le compte ») — bloc dessiné ici, avant le bouton Enregistrer
// ═══════════════════════════════════════════════
function feeSchedMount(acc: AppAccount | null | undefined) {
  const submit = document.getElementById('rename-acc-submit');
  if (!submit || !submit.parentElement) return;
  let box = document.getElementById('rename-acc-fees');
  if (!box) { box = document.createElement('details'); box.id = 'rename-acc-fees'; box.className = 'fee-sched'; submit.parentElement.insertBefore(box, submit); }
  const f = (acc && acc.fees) || {}, ccy = esc((acc && acc.currency) || 'EUR');
  const v = (x?: number) => (x != null && +x > 0 ? String(x) : '');
  const paid = acc ? accFeesPaid(acc) : 0;
  const fld = (id: string, label: string, val: string, ph: string) =>
    `<div class="form-field"><div class="form-label">${label}</div><input class="form-input" type="number" id="${id}" min="0" step="any" inputmode="decimal" placeholder="${ph}" value="${val}"></div>`;
  box.innerHTML = `<summary class="fee-sum">Tarification du courtier <span style="font-weight:400;color:var(--text3)">(optionnel)</span>${accHasFees(acc) ? ' <span class="fee-on">renseignée</span>' : ''}</summary>
    <div class="t-sm" style="margin:6px 0 10px">Si vous la connaissez, les frais seront proposés à chaque achat ou vente. Vous pourrez toujours les modifier.</div>
    <div class="form-row">${fld('fee-fixed', `Fixe par ordre (${ccy})`, v(f.fixed), '0')}${fld('fee-pct', 'Pourcentage (%)', v(f.pct), '0,5')}</div>
    <div class="form-row">${fld('fee-min', `Minimum (${ccy})`, v(f.min), '—')}${fld('fee-max', `Maximum (${ccy})`, v(f.max), '—')}</div>
    <div class="form-row">${fld('fee-fx', 'Frais de change (%)', v(f.fxPct), '0,25')}</div>
    <label class="fee-chk"><input type="checkbox" id="fee-ttf"${f.ttf ? ' checked' : ''}> Taxe sur les transactions financières (0,4 % à l'achat d'actions françaises)</label>
    ${paid > 0 ? `<div class="t-sm" style="margin-top:8px">Frais payés sur ce compte : <b>${masked(paid)}</b></div>` : ''}`;
  (box as HTMLDetailsElement).open = false;
}

// Lit le bloc et l'applique au compte. Renvoie un message d'erreur (rien n'est modifié) ou null.
function feeSchedApply(acc: AppAccount): string | null {
  if (!document.getElementById('fee-fixed')) return null;
  const read = (id: string) => _feeNum((document.getElementById(id) as HTMLInputElement | null)?.value);
  const vals = { fixed: read('fee-fixed'), pct: read('fee-pct'), min: read('fee-min'), max: read('fee-max'), fxPct: read('fee-fx') };
  for (const [k, x] of Object.entries(vals)) {
    if (x == null) continue;
    if (!Number.isFinite(x) || x < 0) return 'Les frais doivent être des nombres positifs';
    if ((k === 'pct' || k === 'fxPct') && x > 20) return 'Un pourcentage de frais ne peut pas dépasser 20 %';
  }
  if (vals.min != null && vals.max != null && vals.max > 0 && vals.min > vals.max) return 'Le minimum de frais dépasse le maximum';
  const fees: AccountFees = {};
  (Object.keys(vals) as (keyof typeof vals)[]).forEach(k => { if (vals[k]! > 0) fees[k] = vals[k]!; });
  if ((document.getElementById('fee-ttf') as HTMLInputElement | null)?.checked) fees.ttf = true;
  if (Object.keys(fees).length) acc.fees = fees; else delete acc.fees;
  return null;
}

// ═══════════════════════════════════════════════
// BLOC « FRAIS ET RÈGLEMENT » d'un mouvement (ajout, modification, exécution d'un ordre)
// ═══════════════════════════════════════════════
interface MvContext { acc: AppAccount; h: AppHolding; type: AppTransaction['type'] | 'SWAP'; qty: number; price: number }
interface MvInitial { fee?: number; settle?: { ccy: string; amount: number } }
const _mvCtx = new Map<string, () => MvContext | null>();

// Devises de règlement possibles : celle du titre, puis les poches de liquidités du compte et sa devise
function mvSettleCcys(acc: AppAccount, h: AppHolding) {
  const hc = h.currency || 'EUR', out = [hc];
  [acc.currency || 'EUR', ...Object.keys(PU.accCashByCcy(acc) || {})].forEach(c => { if (c && !out.includes(c)) out.push(c); });
  return out;
}

function mvMount(box: HTMLElement, ctx: () => MvContext | null, init: MvInitial = {}) {
  _mvCtx.set(box.id, ctx);
  const c = ctx(); if (!c) { box.innerHTML = ''; return; }
  const hc = c.h.currency || 'EUR', ccys = mvSettleCcys(c.acc, c.h);
  box.dataset.hc = hc;   // devise du titre au montage : le bloc est redessiné si elle change (nouvelle position)
  const sc = init.settle && init.settle.ccy && ccys.includes(init.settle.ccy) ? init.settle.ccy : (init.settle ? (ccys.push(init.settle.ccy), init.settle.ccy) : hc);
  box.innerHTML = `
    <div class="form-row mv-fee-row">
      <div class="form-field"><div class="form-label">Frais (${esc(hc)}) <span style="font-weight:400;color:var(--text3)">(optionnel)</span></div>
        <input class="form-input mv-fee" type="number" min="0" step="any" inputmode="decimal" placeholder="0" value="${init.fee != null && init.fee > 0 ? init.fee : ''}"${init.fee != null ? ' data-touched="1"' : ''}></div>
      <div class="form-field mv-settle-f${ccys.length > 1 ? '' : ' hidden'}"><div class="form-label mv-settle-lbl">Payé avec</div>
        <select class="form-input mv-settle">${ccys.map(x => `<option value="${esc(x)}"${x === sc ? ' selected' : ''}>${esc(x)}${x === hc ? ' (devise du titre)' : ''}</option>`).join('')}</select></div>
    </div>
    <div class="form-row mv-amt-row hidden">
      <div class="form-field"><div class="form-label mv-amt-lbl">Montant débité</div>
        <input class="form-input mv-amt" type="number" min="0" step="any" inputmode="decimal" value="${init.settle && init.settle.amount > 0 ? init.settle.amount : ''}"${init.settle ? ' data-touched="1"' : ''}></div>
    </div>
    <div class="t-sm mv-hint"></div>`;
  const fee = box.querySelector<HTMLInputElement>('.mv-fee')!, amt = box.querySelector<HTMLInputElement>('.mv-amt')!;
  fee.addEventListener('input', () => { fee.dataset.touched = '1'; mvRefresh(box); });
  amt.addEventListener('input', () => { amt.dataset.touched = '1'; mvRefresh(box); });
  box.querySelector<HTMLSelectElement>('.mv-settle')!.addEventListener('change', () => { delete amt.dataset.touched; mvRefresh(box); });
  mvRefresh(box);
}

// Recalcule l'estimation, le montant réglé et l'aide (à appeler quand la quantité, le prix ou le sens changent)
function mvRefresh(box: HTMLElement | null) {
  if (!box) return;
  const fn = _mvCtx.get(box.id), c = fn?.(); if (!fn || !c || !box.querySelector('.mv-fee')) return;
  const hc = c.h.currency || 'EUR', swap = c.type === 'SWAP', div = c.type === 'DIV';
  if (box.dataset.hc && box.dataset.hc !== hc) { mvMount(box, fn); return; }
  const fee = box.querySelector<HTMLInputElement>('.mv-fee')!, sel = box.querySelector<HTMLSelectElement>('.mv-settle')!, amt = box.querySelector<HTMLInputElement>('.mv-amt')!;
  const sc = sel.value || hc, cross = sc !== hc, gross = (c.qty > 0 && c.price > 0) ? c.qty * c.price : 0;
  box.querySelector('.mv-fee-row')!.classList.toggle('hidden', swap);
  fee.closest('.form-field')!.classList.toggle('hidden', div);
  box.querySelector('.mv-settle-lbl')!.textContent = c.type === 'BUY' ? 'Payé avec' : 'Crédité sur';
  const hints: string[] = [];
  if (swap) { box.querySelector('.mv-amt-row')!.classList.add('hidden'); box.querySelector('.mv-hint')!.innerHTML = 'Un échange ne touche pas les liquidités. Saisissez la quantité reçue après frais.'; return; }
  const est = div ? null : accFeeEstimate(c.acc, gross, { ccy: hc, crossCcy: cross, side: c.type as 'BUY' | 'SELL', ticker: c.h.ticker, assetType: c.h.type });
  if (!div && !fee.dataset.touched) fee.value = est != null && est > 0 ? String(est) : '';
  const f = div ? 0 : Math.max(0, Number(fee.value) || 0);
  if (est != null && !div) hints.push(fee.dataset.touched && Math.abs(f - est) > 0.005 ? `Tarification du compte : ${fmtNative(est, hc)}` : 'Frais estimés d\'après la tarification du compte');
  if (!div && f > 0 && gross > 0 && /\bPEA\b/.test(c.acc.type || '') && f > gross * FEE_PEA_CAP_PCT / 100 + 0.005)
    hints.push(`Sur un PEA, les frais d'un ordre passé en ligne sont plafonnés à ${String(FEE_PEA_CAP_PCT).replace('.', ',')} % (${fmtNative(gross * FEE_PEA_CAP_PCT / 100, hc)} ici)`);
  const net = c.type === 'BUY' ? gross + f : gross - f;   // montant dans la devise du titre, frais compris
  box.querySelector('.mv-amt-row')!.classList.toggle('hidden', !cross);
  box.querySelector('.mv-amt-lbl')!.textContent = `${c.type === 'BUY' ? 'Montant débité' : 'Montant crédité'} (${sc})`;
  if (cross) {
    if (!amt.dataset.touched) amt.value = net > 0 ? String(_feeR2(_feeConv(net, hc, sc))) : '';
    const a = Number(amt.value) || 0;
    if (a > 0 && net > 0) hints.push(`Taux appliqué : 1 ${esc(hc)} = ${(a / net).toLocaleString('fr-FR', { maximumFractionDigits: 4 })} ${esc(sc)}`);
  } else if (f > 0 && gross > 0) hints.push(`${c.type === 'BUY' ? 'Total débité' : 'Total crédité'} : ${fmtNative(net, hc)}`);
  box.querySelector('.mv-hint')!.innerHTML = hints.join('<br>');
}

// Frais et règlement saisis, ou un message d'erreur
function mvRead(box: HTMLElement | null): { fee?: number; settle?: { ccy: string; amount: number }; error?: string } {
  const c = box && _mvCtx.get(box.id)?.();
  if (!box || !c || !box.querySelector('.mv-fee') || c.type === 'SWAP') return {};
  const hc = c.h.currency || 'EUR', out: { fee?: number; settle?: { ccy: string; amount: number }; error?: string } = {};
  const fv = _feeNum(box.querySelector<HTMLInputElement>('.mv-fee')!.value);
  if (c.type !== 'DIV' && fv != null) {
    if (!Number.isFinite(fv) || fv < 0) return { error: 'Les frais doivent être un nombre positif' };
    if (c.type === 'SELL' && fv >= c.qty * c.price) return { error: 'Les frais dépassent le montant de la vente' };
    if (fv > 0) out.fee = _feeR2(fv);
  }
  const sc = box.querySelector<HTMLSelectElement>('.mv-settle')!.value || hc;
  if (sc !== hc) {
    const a = _feeNum(box.querySelector<HTMLInputElement>('.mv-amt')!.value);
    if (a == null || !Number.isFinite(a) || !(a > 0)) return { error: `Montant ${c.type === 'BUY' ? 'débité' : 'crédité'} en ${sc} requis` };
    out.settle = { ccy: sc, amount: _feeR2(a) };
  }
  return out;
}

// Applique frais et règlement à un mouvement (retire ceux qui n'ont plus lieu d'être)
function mvApply(tx: AppTransaction, r: { fee?: number; settle?: { ccy: string; amount: number } }) {
  if (r.fee) tx.fee = r.fee; else delete tx.fee;
  if (r.settle) tx.settle = r.settle; else delete tx.settle;
  return tx;
}

// ═══════════════════════════════════════════════
// ÉCHANGE ENTRE CRYPTOS
// ═══════════════════════════════════════════════
// Autre jambe d'un échange : { h, idx } ou null
function swapPartner(acc: AppAccount, tx: AppTransaction) {
  if (!acc || !tx || !tx.swap) return null;
  for (const h of acc.holdings || []) {
    const idx = (h.transactions || []).findIndex(t => t !== tx && t.swap === tx.swap);
    if (idx >= 0) return { h, idx };
  }
  return null;
}

// Cryptos du compte qu'on peut céder contre `h`
function swapSources(acc: AppAccount, h: AppHolding) {
  return (acc.holdings || []).filter(x => x.id !== h.id && x.type === 'Crypto' && x.quantity > 0);
}

// Construit les deux jambes. value = quantité reçue × prix (devise de h). Renvoie un message d'erreur ou null.
function swapExecute(acc: AppAccount, h: AppHolding, from: AppHolding, date: string, qtyIn: number, priceIn: number, qtyOut: number): string | null {
  if (!(qtyIn > 0) || !(priceIn > 0)) return 'Quantité reçue et prix requis';
  if (!(qtyOut > 0)) return 'Quantité cédée requise';
  const value = qtyIn * priceIn, priceOut = _feeConv(value, h.currency || 'EUR', from.currency || 'EUR') / qtyOut;
  const id = 'sw' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const buy: AppTransaction = { date, type: 'BUY', qty: qtyIn, price: priceIn, swap: id };
  const sell: AppTransaction = { date, type: 'SELL', qty: qtyOut, price: +priceOut.toPrecision(10), swap: id };
  const err = txCheckAdd(from.transactions, sell) || txCheckAdd(h.transactions, buy);
  if (err) return err;
  h.transactions.push(buy); from.transactions.push(sell);
  recalcHolding(h); recalcHolding(from);
  acc.value = accTotal(acc);
  return null;
}

// Bloc de l'échange dans la modale d'ajout : crypto cédée et quantité
function swapFieldsHTML(acc: AppAccount, h: AppHolding) {
  const src = swapSources(acc, h);
  if (!src.length) return '<div class="t-sm" style="margin:4px 0 10px">Aucune autre crypto détenue sur ce compte : ajoutez-la d\'abord pour l\'échanger.</div>';
  return `<div class="form-row">
    <div class="form-field"><div class="form-label">Crypto cédée</div><select class="form-input" id="swap-from">${src.map(x => `<option value="${esc(x.id)}">${esc(x.ticker)} · ${x.quantity.toLocaleString('fr-FR', { maximumFractionDigits: 8 })}</option>`).join('')}</select></div>
    <div class="form-field"><div class="form-label">Quantité cédée</div><input class="form-input" type="number" id="swap-qty" min="0" step="any" inputmode="decimal" placeholder="0"></div>
  </div>`;
}
