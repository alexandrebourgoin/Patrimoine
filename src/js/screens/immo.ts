// Écrans « Immobilier » : liste des biens (#s-immo) et fiche d'un bien (#s-immodetail), formulaire (#im-*) et tableau d'amortissement (#ima-*).
// Calculs : js/features/realestate-calc.ts (purs) ; données : js/features/realestate-storage.ts (une clé par mode démo / réel).
// Ici : rendu et événements uniquement. Les écrans et feuilles sont déclarés dans mon-patrimoine.html.
// Le bien affiché sur la fiche est S.immoId. Le patrimoine immobilier n'est pas (encore) intégré au patrimoine total.
// Dépend, À L APPEL seulement, de S et des helpers de mon-patrimoine.ts ; enregistre ses bindings dans SCREEN_BIND.

// ═══════════════════════════════════════════════
// DONNÉES
// ═══════════════════════════════════════════════
let _imError = '';
const _imToday = () => _dayKey(Date.now());
function imStore() { return createImmoStore(localStorage, S.isDemo ? 'demo' : 'real'); }
// Lecture protégée : l'erreur est affichée à l'écran, jamais remplacée par une liste vide enregistrée
function imRead(): RealEstateProperty[] {
  try { const l = imStore().read(); _imError = ''; return l; }
  catch (e) { _imError = (e as { message?: string } | null)?.message || 'Données illisibles'; return []; }
}
// Renvoie false (et prévient) si l'écriture est refusée : données illisibles ou quota plein
function imSave(list: RealEstateProperty[]) {
  try { imStore().save(list); _imError = ''; return true; }
  catch (e) { toast('Enregistrement impossible : ' + ((e as { message?: string } | null)?.message || 'erreur')); return false; }
}
function _imLegacy(list: RealEstateProperty[]) {
  if (_imError || list.length) return null;
  try { const l = imStore().readLegacy(); return l.length ? l : null; } catch (e) { return null; }
}
// Après toute modification des biens : réaffiche la liste ET la fiche (un retour hiérarchique ne re-rend pas l'écran précédent)
// ainsi que l'Accueil et l'Analyse, qui affichent le patrimoine net (immobilier inclus)
function _imRefresh() {
  renderScreen('immo');
  if (S.screen === 'immodetail') renderScreen('immodetail');
  renderScreen('dashboard');
  renderScreen('analysis');
}

// ═══════════════════════════════════════════════
// RENDU
// ═══════════════════════════════════════════════
function _imRow(k: string, v: string, strong?: boolean) { return `<div class="im-row${strong ? ' strong' : ''}"><span class="im-k">${k}</span><span class="t-num im-v">${v}</span></div>`; }
function _imSigned(v: number) { return `<span class="${v < 0 ? 't-loss' : 't-gain'}">${v >= 0 ? '+' : '−'}${masked(Math.abs(v))}</span>`; }
const _imBanner = () => _imError
  ? `<div class="oa-banner err">Données illisibles : ${esc(_imError)}. Rien n'est modifié ni supprimé ; l'enregistrement est bloqué tant que ces données ne sont pas corrigées.</div>`
  : '';

// Module « Immo & crédits » : en haut les biens, chacun avec ses crédits ; en bas les autres crédits (crSectionHTML, js/screens/credits.ts)
// Crédits d'un bien, en une ligne : % du capital remboursé (tous ses crédits cumulés) et capital restant dû (ma part).
// Le détail de chaque crédit (taux, mensualité, fin) est dans la fiche du bien.
function _imLoanSummary(c: ReturnType<typeof immoCalc>) {
  const L = c.loan; if (!L) return '';
  const n = L.parts.length, pct = Math.max(0, Math.min(100, L.pct));
  return `<div class="acc-bar" style="margin-top:12px"><div class="acc-bar-fill" style="width:${pct.toFixed(1)}%"></div></div>
      <div class="im-loan-sum t-sm"><span>${n > 1 ? `${n} crédits · ` : ''}${pct.toFixed(1).replace('.', ',')} % remboursé</span><span class="t-num">reste ${masked(c.myDebt)}</span></div>`;
}
// Mensualités en cours (ma part, assurance comprise) des crédits d'un bien
function _imMonthly(p: RealEstateProperty, today: string) {
  return immoLoanSchedules(p, today).reduce((t, { L, s }) => t + (s.next ? (s.pmt + s.ins) * immoDebtShare(p, L) : 0), 0);
}
function renderImmo() {
  const list = imRead(), today = _imToday(), tot = immoTotals(list, today);
  const cr = crRead(), T = creditTotals(cr, today);
  const legacy = _imLegacy(list);
  const legacyCard = legacy
    ? `<div class="oa-banner"><div style="font-size:13px;font-weight:700">Anciens biens détectés</div>
      <div class="t-sm" style="margin-top:4px">${legacy.length} bien${legacy.length > 1 ? 's' : ''} enregistré${legacy.length > 1 ? 's' : ''} avant la séparation démo / réel. Ils ne sont attribués à aucun mode automatiquement.</div>
      <button class="form-submit" data-imlegacy="1" style="margin:10px 0 0;height:40px">Copier dans le mode ${S.isDemo ? 'démo' : 'réel'}</button></div>`
    : '';
  const tiles = list.map(p => {
    const c = immoCalc(p, today);
    return `<button type="button" class="acc-card tap im-tile" data-imopen="${esc(p.id)}">
      <div class="row gap12">
        <div class="acc-icon" style="background:var(--card2)">⌂</div>
        <div class="flex1" style="min-width:0"><div class="im-name">${esc(p.name)}</div><div class="t-sm">${esc(IMMO_KINDS[p.kind])}${c.share < 1 ? ` · ma part ${p.share} %` : ''}</div></div>
        <div class="col right gap4"><span class="t-num" style="font-weight:800">${masked(c.myEquity)}</span><span class="t-sm">net · valeur ${masked(c.myValue)}</span></div>
      </div>
      ${_imLoanSummary(c)}
    </button>`;
  }).join('');
  const monthly = list.reduce((t, p) => t + _imMonthly(p, today), 0) + T.myMonthly;
  const debts = tot.debt + T.myRemaining;
  const fig = (k: string, v: string, cls = '') => `<div><div class="t-sm">${k}</div><div class="t-num im-fig${cls}">${v}</div></div>`;
  return `${moduleBarHTML('immo', 'Biens immobiliers avec leurs crédits, et autres crédits (consommation, auto, travaux). Ni loyers, ni fiscalité.')}
  <div style="padding:12px 20px 4px">
    ${_imBanner()}${legacyCard}
    ${list.length || cr.length ? `<div class="t-label">Immobilier net</div>
    <div class="t-num" style="font-size:28px;font-weight:800">${masked(tot.equity)}</div>
    <div class="im-figs">${fig('Valeur des biens', masked(tot.value))}${fig('Crédits restant dus', debts > 0.005 ? '−' + masked(debts) : masked(0), debts > 0.005 ? ' t-loss' : '')}${fig('Mensualités', masked(monthly) + '<span class="t-sm">/mois</span>')}</div>` : ''}
  </div>
  <div class="px" style="padding-bottom:110px">
    <div class="oa-sec"><div class="oa-h">Biens <span class="oa-count">${list.length}</span></div><button class="oa-add" data-imnew="1">+ Bien</button></div>
    <div class="col gap12">${tiles || '<div class="oa-empty">Aucun bien. Ajoutez votre résidence principale ou un bien locatif, avec son crédit.</div>'}</div>
    ${crSectionHTML(today)}
    ${typeof rvbEntryHTML === 'function' ? rvbEntryHTML() : ''}
  </div>`;
}

// Bien détenu en partie, ou crédit supporté en partie : on affiche aussi « ma part »
const _imPartial = (c: ReturnType<typeof immoCalc>) => c.share < 1 || Math.abs(c.myDebt - c.debt) > 0.005;
// Paliers d'un prêt : « 732,25 €/mois pendant 120 mois (jusqu'au 05/12/2034), puis 2 413,99 €/mois (calculée) pendant 120 mois »
// dates : avec les dates de début et de fin. Mensualités hors assurance.
function _imStepsText(s: NonNullable<ReturnType<typeof loanSchedule>>, dates = false) {
  return (s.steps || []).map((st, i) => `${i ? 'puis ' : ''}<b>${masked(st.pmt)}</b>/mois${st.computed ? ' (calculée)' : ''} pendant ${st.months} mois`
    + (dates ? ` (${fmtDate(st.from)} → ${fmtDate(st.to)})` : '')).join(dates ? '<br>' : ', ');
}
// Un bloc par crédit (libellé, remboursé, restant dû, mensualité, fin), puis le total si le bien en a plusieurs
function _imOneLoanHTML(L: PropertyLoan, s: NonNullable<ReturnType<typeof loanSchedule>>, idx: number, many: boolean) {
  const hasIns = s.ins > 0.005;
  return `<div class="im-loan">
    <div class="im-row strong"><span>${many ? esc(L.label || 'Crédit ' + (idx + 1)) : 'Crédit remboursé'}</span><span class="t-num">${s.pct.toFixed(1)} %</span></div>
    <div class="im-bar"><div style="width:${Math.min(100, s.pct).toFixed(1)}%"></div></div>
    ${_imRow('Capital remboursé', `${masked(s.repaid)} <span class="t-sm">/ ${masked(L.amount)}</span>`)}
    ${_imRow('Capital restant dû', masked(s.remaining))}
    ${_imRow(s.inFine ? 'Mensualité (intérêts seuls)' : s.paliers ? 'Mensualité actuelle' : 'Mensualité', `${masked(s.pmt + s.ins)}${hasIns ? ` <span class="t-sm">dont assurance ${masked(s.ins)}</span>` : ''}`)}
    ${s.paliers ? _imRow('Paliers', `<span class="t-sm">${_imStepsText(s, true)}</span>`) : ''}
    ${_imRow('Taux · durée', `${String(L.rate || 0).replace('.', ',')} % · ${L.years} an${L.years > 1 ? 's' : ''}${s.inFine ? ' · in fine' : s.paliers ? ' · à paliers' : ''}`)}
    ${s.inFine && s.remaining > 0.005 ? _imRow(`Capital à rembourser le ${fmtDate(s.end)}`, masked(s.remaining)) : ''}
    ${L.debtShare !== undefined && L.debtShare < 100 ? _imRow(`Ma part de cette dette (${L.debtShare} %)`, masked(s.remaining * L.debtShare / 100)) : ''}
    ${_imRow('Intérêts payés' + (hasIns ? ' + assurance' : ''), masked(s.interestPaid + s.insPaid))}
    ${s.next ? _imRow('Prochaine échéance', fmtDate(s.next.date)) : ''}
    ${_imRow('Fin du prêt', fmtDate(s.end))}
    <div class="tap im-link" data-imamort="${idx}">Tableau d'amortissement →</div>
    ${s.next && !s.inFine && !s.paliers ? `<div class="tap im-link" data-imer="${idx}">Simuler un remboursement anticipé →</div>` : ''}
    ${s.warn ? `<div class="t-sm" style="color:var(--loss);margin-top:4px">La mensualité saisie est inférieure à la mensualité calculée (${masked(s.pmt)}) : vérifiez le taux ou la durée.</div>` : ''}
  </div>`;
}
function _imLoanBlock(T: NonNullable<ReturnType<typeof immoLoan>>) {
  const parts = T.parts, many = parts.length > 1;
  const blocks = parts.map(({ L, s }, i) => _imOneLoanHTML(L, s, i, many)).join('');
  if (!many) return blocks;
  return blocks + `<div class="im-loan">
    <div class="im-row strong"><span>Total des ${parts.length} crédits</span><span class="t-num">${T.pct.toFixed(1)} %</span></div>
    ${_imRow('Capital restant dû', masked(T.remaining))}
    ${_imRow('Mensualités', masked(T.pmt + T.ins))}
    ${_imRow('Fin du dernier crédit', fmtDate(T.end))}
  </div>`;
}
function renderImmoDetail() {
  const p = imRead().find(x => x.id === S.immoId);
  const back = backBarHTML('Retour aux biens');
  if (!p) return `${back}<div class="px t-sm">Bien introuvable.</div>`;
  const c = immoCalc(p, _imToday()), L = c.loan;
  return `${back}<div class="im-card">
    <div class="im-head">
      <div class="im-name">🏠 ${esc(p.name)}</div>
      <span class="im-kind">${esc(IMMO_KINDS[p.kind])}</span>
    </div>
    <div class="t-sm" style="margin:2px 0 8px">Acheté le ${fmtDate(p.buyDate)} · il y a ${immoAge(c.t)}</div>
    ${_imRow("Prix d'achat", masked(p.price))}
    ${p.notary && p.notary > 0 ? _imRow('Frais de notaire', masked(p.notary)) : ''}
    ${p.otherFees && p.otherFees > 0 ? _imRow('Autres frais', masked(p.otherFees)) : ''}
    ${p.works && p.works > 0 ? _imRow('Travaux', masked(p.works)) : ''}
    ${_imRow('Coût total', `<b>${masked(c.cost)}</b>`)}
    <div class="im-sep"></div>
    ${_imRow(`Valeur estimée <span class="t-sm">(+${p.growth || 0} %/an)</span>`, `<b>${masked(c.value)}</b>`)}
    ${_imRow('Écart valeur − coût', _imSigned(c.gap))}
    ${L ? _imLoanBlock(L) : ''}
    <div class="im-sep"></div>
    ${_imRow('Patrimoine net du bien' + (L ? ' <span class="t-sm">(valeur − capital restant dû)</span>' : ''), masked(c.equity), !_imPartial(c))}
    ${_imPartial(c) ? `${_imRow(`Ma part de propriété (${p.share ?? 100} %)`, masked(c.myValue))}
    ${L ? _imRow('Ma part des crédits', masked(c.myDebt)) : ''}
    ${_imRow('Mon patrimoine net dans ce bien', masked(c.myEquity), true)}` : ''}
    <div class="im-actions">
      <button class="confirm-cancel im-btn" data-imedit="1">Modifier</button>
      <button class="confirm-cancel im-btn" data-imdel="1" style="color:var(--loss)">Supprimer</button>
    </div>
  </div>
  <div style="height:100px"></div>`;
}

SCREEN_BIND.immo = function (el) {
  el.querySelector<HTMLElement>('#js-back')?.addEventListener('click', back);
  el.onclick = e => {
    if ((e.target as HTMLElement).closest<HTMLButtonElement>('[data-imnew]')) return openImmoForm();
    if ((e.target as HTMLElement).closest<HTMLButtonElement>('[data-crnew]')) return openCreditForm();
    const cr = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-cropen]');
    if (cr) { S.creditId = cr.dataset.cropen; go('creditdetail'); return; }
    const tile = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-imopen]');
    if (tile) { S.immoId = tile.dataset.imopen; go('immodetail'); return; }
    if ((e.target as HTMLElement).closest<HTMLButtonElement>('[data-imlegacy]')) {
      const mode = S.isDemo ? 'démo' : 'réel';
      openConfirm(`Copier les anciens biens dans le mode ${mode} ? Les anciennes données sont conservées.`, () => {
        try { imStore().importLegacy({ confirmMode: true }); }
        catch (err) { toast('Reprise impossible : ' + ((err as Error | null)?.message || 'erreur')); return; }
        _imRefresh();
        toast('Anciens biens copiés ✓');
      });
    }
  };
};
SCREEN_BIND.immodetail = function (el) {
  el.querySelector<HTMLElement>('#js-back')?.addEventListener('click', back);
  el.onclick = e => {
    if ((e.target as HTMLElement).closest<HTMLButtonElement>('[data-imedit]')) return openImmoForm(S.immoId);
    const am = (e.target as HTMLElement).closest<HTMLDivElement>('[data-imamort]');
    if (am) return openImmoAmort(S.immoId, Number(am.dataset.imamort) || 0);
    const er = (e.target as HTMLElement).closest<HTMLDivElement>('[data-imer]');
    if (er) return openImmoEarlyRepay(S.immoId, Number(er.dataset.imer) || 0);
    if ((e.target as HTMLElement).closest<HTMLButtonElement>('[data-imdel]')) {
      const id = S.immoId, p = imRead().find(x => x.id === id);
      openConfirm(`Supprimer le bien "${p ? p.name : ''}" ?`, () => {
        if (!imSave(imRead().filter(x => x.id !== id))) return;
        S.immoId = null;
        _imRefresh();   // le retour ne re-rend pas la liste
        back();
        toast('Bien supprimé');
      });
    }
  };
};

// ═══════════════════════════════════════════════
// FORMULAIRE (création / modification)
// ═══════════════════════════════════════════════
let _imEditId: string | null = null;
const _imEl = document.getElementById.bind(document);
function _imNum(id: string) { return parseFloat(String((_imEl(id) as HTMLInputElement).value).replace(',', '.')) || 0; }
// Lit le formulaire. Une valeur non numérique saisie est lue comme 0 (champ vide) : seul « autres frais » négatif est refusé par la validation.
function imReadForm() {
  return {
    name: _imEl('im-name').value.trim(), kind: _imEl('im-kind').value as RealEstateProperty['kind'], buyDate: _imEl('im-date').value,
    price: _imNum('im-price'), notary: _imNum('im-notary'), works: _imNum('im-works'), otherFees: _imNum('im-other'), growth: _imNum('im-growth'),
    share: _imPctOf(_imEl('im-share').value), loans: _imReadLoans(),
  };
}
// Pourcentage saisi : vide → non renseigné (100 % implicite) ; sinon le nombre lu (validé ensuite : 1 à 100)
function _imPctOf(v: string | number) { const s = String(v ?? '').trim(); if (!s) return undefined; const n = parseFloat(s.replace(',', '.')); return Number.isFinite(n) ? n : -1; }
// ── Crédits du formulaire : un bloc par crédit (libellé, montant, taux, durée, 1re échéance, assurance €/mois) ──
const _IM_LOAN_FIELDS: [keyof PropertyLoan, string, string, string][] = [
  ['label', 'Libellé', 'text', 'Prêt principal, PTZ…'], ['amount', 'Montant emprunté', 'number', '90000'],
  ['rate', 'Taux annuel (%)', 'number', '3.5'], ['years', 'Durée (années)', 'number', '20'],
  ['insurance', 'Assurance (€/mois)', 'number', '0'], ['first', 'Première échéance (si différente)', 'date', ''],
  ['debtShare', 'Ma part de cette dette (%)', 'number', 'comme le bien'],
];
function _imLoanFieldsHTML(L: Partial<PropertyLoan> | null, i: number) {
  const v = (k: keyof PropertyLoan) => (L && L[k] !== undefined && L[k] !== null && L[k] !== 0) ? esc(String(L[k])) : '';
  const f = ([k, label, type, ph]: typeof _IM_LOAN_FIELDS[number]) => `<div class="form-field"><div class="form-label">${label}</div><input class="form-input" data-lf="${k}" type="${type}"${type === 'number' ? ' min="0" step="any" inputmode="decimal"' : ''} placeholder="${ph}" value="${v(k)}"></div>`;
  const rows = [];
  for (let k = 0; k < _IM_LOAN_FIELDS.length; k += 2) rows.push(`<div class="form-row">${f(_IM_LOAN_FIELDS[k])}${_IM_LOAN_FIELDS[k + 1] ? f(_IM_LOAN_FIELDS[k + 1]) : ''}</div>`);
  const t = L && (L.type === 'infine' || L.type === 'paliers') ? L.type : 'amort';
  const opt = (v: string, label: string) => `<option value="${v}"${t === v ? ' selected' : ''}>${label}</option>`;
  const type = `<div class="form-field"><div class="form-label">Type de crédit</div><select class="form-input" data-lf="type" style="cursor:pointer">
    ${opt('amort', 'Amortissable (mensualités constantes)')}${opt('infine', 'In fine (intérêts seuls, capital à la fin)')}${opt('paliers', 'À paliers (la mensualité change en cours de prêt)')}</select></div>`;
  return `<div class="im-loan-form" data-loan="${i}" data-lid="${esc((L && L.id) || '')}">
    <div class="im-loan-form-head"><b>Crédit ${i + 1}</b><span class="tap" data-loan-del="${i}">Retirer</span></div>${type}${rows.join('')}
    ${_imStepsHTML(t === 'paliers' ? (L?.steps || []) : [], t !== 'paliers')}</div>`;
}
// ── Prêt à paliers : les premiers paliers (durée en mois, mensualité hors assurance) ; le dernier est calculé ──
function _imStepRowHTML(st: Partial<LoanStep> | null) {
  const v = (x: unknown) => x === undefined || x === null || x === '' ? '' : esc(String(x));
  return `<div class="form-row im-step" data-step>
    <div class="form-field"><div class="form-label">Durée (mois)</div><input class="form-input" data-sf="months" type="number" min="1" step="1" inputmode="numeric" placeholder="120" value="${v(st && st.months)}"></div>
    <div class="form-field"><div class="form-label">Mensualité hors assurance</div><input class="form-input" data-sf="payment" type="number" min="0" step="any" inputmode="decimal" placeholder="732.25" value="${v(st && st.payment)}"></div>
    <span class="tap im-step-del" data-step-del title="Retirer ce palier">✕</span></div>`;
}
function _imStepsHTML(steps: LoanStep[], hidden: boolean) {
  return `<div class="im-steps${hidden ? ' hidden' : ''}" data-steps>
    <div class="t-sm" style="margin:2px 0 6px">Saisissez les paliers dans l'ordre, comme sur le tableau d'amortissement de la banque. <b>Le dernier palier n'est pas à saisir</b> : il dure jusqu'à la fin du crédit et sa mensualité est calculée pour le solder.</div>
    <div data-step-list>${(steps.length ? steps : [null]).map(_imStepRowHTML).join('')}</div>
    <div class="tap im-link" data-step-add style="margin:0 0 10px">+ Ajouter un palier</div></div>`;
}
function _imReadSteps(b: HTMLElement) {
  return [...b.querySelectorAll<HTMLDivElement>('[data-step]')].map(r => {
    const raw = (k: string) => String(r.querySelector<HTMLInputElement>(`[data-sf="${k}"]`)!.value).trim().replace(',', '.');
    return { months: raw('months') === '' ? NaN : Number(raw('months')), payment: raw('payment') === '' ? NaN : Number(raw('payment')) };
  }).filter(x => !(Number.isNaN(x.months) && Number.isNaN(x.payment)));   // ligne laissée vide : ignorée
}
function _imRenderLoans(loans: (Partial<PropertyLoan> | null)[]) {
  _imEl('im-loans').innerHTML = loans.map(_imLoanFieldsHTML).join('');
}
function _imReadLoans() {
  return [...document.querySelectorAll<HTMLDivElement>('#im-loans [data-loan]')].map((b, i) => {
    const g = (k: string) => b.querySelector<HTMLInputElement>(`[data-lf="${k}"]`)!.value;
    const n = (k: string) => parseFloat(String(g(k)).replace(',', '.')) || 0;
    const L: PropertyLoan = { id: b.dataset.lid || 'l' + Date.now().toString(36) + i, label: g('label').trim(), amount: n('amount'), rate: n('rate'), years: n('years'), insurance: n('insurance'), first: g('first') || '' };
    if (g('type') === 'infine') L.type = 'infine';   // amortissable : rien d'enregistré (format inchangé)
    if (g('type') === 'paliers') { L.type = 'paliers'; L.steps = _imReadSteps(b); }
    const ds = _imPctOf(g('debtShare'));
    if (ds !== undefined) L.debtShare = ds;   // vide : la part du bien s'applique
    return L;
  }).filter(L => L.amount > 0);
}
// Aperçu pendant la saisie : mensualité de chaque crédit, total, part du coût financée
function _imPreview() {
  const el = _imEl('im-prev'); if (!el) return;
  const p = imReadForm();
  if (!p.loans.length) { el.innerHTML = ''; return; }
  if (!p.buyDate) { el.innerHTML = "Indiquez la date d'achat pour calculer les échéanciers."; return; }
  const parts = immoLoanSchedules(p, _imToday());
  if (parts.length < p.loans.length) {
    el.innerHTML = p.loans.some(L => L.type === 'paliers' && L.years > 0 && !loanStepsPlan(L))
      ? 'Complétez les paliers (durée en mois, mensualité) : ils doivent durer moins que le crédit, le dernier palier est calculé.'
      : 'Indiquez la durée de chaque crédit pour calculer les échéanciers.';
    return;
  }
  const total = p.price + p.notary + p.works + p.otherFees, borrowed = p.loans.reduce((s, L) => s + L.amount, 0);
  const lines = parts.map(({ L, s }, i) => s.inFine
    ? `${esc(L.label || 'Crédit ' + (i + 1))} (in fine) : <b>${masked(s.pmt)}</b>/mois d'intérêts sur ${s.n} mois${s.ins > 0.005 ? ` + assurance ${masked(s.ins)}` : ''}, puis <b>${masked(L.amount)}</b> de capital le ${fmtDate(s.end)}`
    : s.paliers ? `${esc(L.label || 'Crédit ' + (i + 1))} (à paliers) : ${_imStepsText(s)}${s.ins > 0.005 ? `, + assurance ${masked(s.ins)}` : ''}`
    : `${esc(L.label || 'Crédit ' + (i + 1))} : <b>${masked(s.pmt)}</b>/mois sur ${s.n} mois${s.ins > 0.005 ? ` + assurance ${masked(s.ins)}` : ''}`);
  const monthly = parts.reduce((t, x) => t + x.s.pmt + x.s.ins, 0);
  el.innerHTML = lines.join('<br>') + (parts.length > 1 ? `<br>Total : <b>${masked(monthly)}</b>/mois assurance comprise` : '')
    + (total > 0 ? ` · ${(borrowed / total * 100).toFixed(0)} % du coût total financé` : '');
}
function openImmoForm(id?: string | null) {
  const all = imRead(), p = id ? all.find(x => x.id === id) : null;
  if (id && !p) { toast('Bien introuvable'); return; }
  _imEditId = p ? p.id : null;
  const set = (id: string, value: string | number | undefined) => { (document.getElementById(id) as NumericFormField).value = value == null || value === 0 ? '' : value; };
  _imEl('im-title').textContent = p ? 'Modifier le bien' : 'Nouveau bien';
  // Une seule résidence principale : l'option est désactivée si une AUTRE en existe déjà
  const mainTaken = all.some(x => x.kind === 'main' && x.id !== _imEditId);
  (_imEl('im-kind-main') as HTMLOptionElement).disabled = mainTaken;
  _imEl('im-kind').value = p ? p.kind : (mainTaken ? 'secondary' : 'main');
  set('im-name', p ? p.name : ''); set('im-date', p ? p.buyDate : ''); set('im-price', p ? p.price : '');
  set('im-notary', p ? p.notary : ''); set('im-other', p ? p.otherFees : ''); set('im-works', p ? p.works : '');
  (_imEl('im-growth') as NumericFormField).value = p ? (p.growth ?? '') : 2;
  (_imEl('im-share') as NumericFormField).value = p && p.share !== undefined ? p.share : '';
  // Ancienne saisie « mensualité totale » : convertie en assurance mensuelle (mensualité − mensualité calculée)
  const loans = p ? immoLoanSchedules(p, _imToday()).map(({ L, s }) => ({ ...L, insurance: L.insurance && L.insurance > 0 ? L.insurance : +s.ins.toFixed(2) })) : [];
  _imRenderLoans(loans.length ? loans : [null]);   // sans crédit : un bloc vide visible d'emblée (ignoré s'il reste vide)
  _imPreview();
  _imEl('im-bg').classList.add('show');
  _imEl('im-sheet').classList.add('show');
}
function closeImmoForm() {
  _imEl('im-bg').classList.remove('show');
  _imEl('im-sheet').classList.remove('show');
  _imEditId = null;
}
function saveImmoForm() {
  const p = imReadForm();
  const all = imRead();
  const others = all.filter(x => x.id !== _imEditId);
  const err = immoFormError(p, others);
  if (err) { toast(err); return; }
  if (!p.name) p.name = IMMO_KINDS[p.kind];
  p.loans = p.loans.map(({ payment, ...L }) => L);
  if (p.share === undefined || p.share === 100) delete p.share;   // 100 % : rien à enregistrer   // format « loans » : l'ancienne mensualité totale est remplacée par l'assurance
  const i = _imEditId ? all.findIndex(x => x.id === _imEditId) : -1;
  if (i >= 0) { const { loan, share, ...prev } = all[i]; all[i] = { ...prev, ...p, id: _imEditId! }; }
  else all.push({ id: 'im' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), ...p });
  if (!imSave(all)) return;
  closeImmoForm();
  _imRefresh();
  toast('Bien enregistré ✓');
}
_imEl('im-bg').addEventListener('click', closeImmoForm);
_imEl('im-close').addEventListener('click', closeImmoForm);
_imEl('im-sheet').addEventListener('input', _imPreview);
_imEl('im-loan-add').addEventListener('click', () => {
  const n = document.querySelectorAll<HTMLDivElement>('#im-loans [data-loan]').length;
  _imEl('im-loans').insertAdjacentHTML('beforeend', _imLoanFieldsHTML(null, n));
  _imEl('im-loans').lastElementChild!.querySelector<HTMLElement>('[data-lf="label"]')!.focus();
});
// Type de crédit : la saisie des paliers n'apparaît que pour un prêt à paliers
_imEl('im-loans').addEventListener('change', e => {
  const sel = (e.target as HTMLElement).closest<HTMLSelectElement>('[data-lf="type"]'); if (!sel) return;
  const box = sel.closest<HTMLDivElement>('[data-loan]')!.querySelector<HTMLDivElement>('[data-steps]');
  if (box) box.classList.toggle('hidden', sel.value !== 'paliers');
  _imPreview();
});
_imEl('im-loans').addEventListener('click', e => {
  const add = (e.target as HTMLElement).closest<HTMLDivElement>('[data-step-add]');
  if (add) { add.previousElementSibling!.insertAdjacentHTML('beforeend', _imStepRowHTML(null)); add.previousElementSibling!.lastElementChild!.querySelector('input')!.focus(); return; }
  const sdel = (e.target as HTMLElement).closest<HTMLSpanElement>('[data-step-del]');
  if (sdel) {
    const list = sdel.closest<HTMLDivElement>('[data-step-list]')!;
    if (list.querySelectorAll<HTMLDivElement>('[data-step]').length > 1) sdel.closest<HTMLDivElement>('[data-step]')!.remove();
    else sdel.closest<HTMLDivElement>('[data-step]')!.querySelectorAll('input').forEach(x => { x.value = ''; });   // au moins une ligne visible
    _imPreview(); return;
  }
  const del = (e.target as HTMLElement).closest<HTMLSpanElement>('[data-loan-del]'); if (!del) return;
  const block = del.closest<HTMLDivElement>('[data-loan]')!;
  const drop = () => {
    block.remove();
    [...document.querySelectorAll<HTMLDivElement>('#im-loans [data-loan]')].forEach((b, i) => { b.dataset.loan = String(i); b.querySelector('b')!.textContent = 'Crédit ' + (i + 1); });
    _imPreview();
  };
  // Crédit déjà enregistré : confirmation (toute suppression d'une donnée saisie, 15/12/2026) ; ligne ajoutée dans ce formulaire : retirée tout de suite
  if (!block.dataset.lid) return drop();
  const label = block.querySelector<HTMLInputElement>('[data-lf="label"]')?.value.trim();
  openConfirm(`Retirer ${label ? '« ' + label + ' »' : 'ce crédit'} du bien ? Il sera supprimé à l'enregistrement du bien.`, drop, 'Retirer');
});
_imEl('im-notary-est').addEventListener('click', () => {
  const price = _imNum('im-price');
  if (!(price > 0)) { toast("Saisissez d'abord le prix d'achat"); return; }
  (_imEl('im-notary') as NumericFormField).value = immoNotaryEstimate(price);
  _imPreview();
});
_imEl('im-save').addEventListener('click', saveImmoForm);

// ═══════════════════════════════════════════════
// TABLEAU D'AMORTISSEMENT : une ligne par année, dépliable en échéances mensuelles
// ═══════════════════════════════════════════════
function openImmoAmort(id: string | null | undefined, idx = 0) {
  const p = imRead().find(x => x.id === id), part = p && immoLoanSchedules(p, _imToday())[idx];
  if (!part) return;
  openLoanAmort(_imLoanTitle(p, part, idx), part.s);   // js/features/loan-amort.js
}
function _imLoanTitle(p: RealEstateProperty, part: ReturnType<typeof immoLoanSchedules>[number], idx: number) { return esc(p.name) + (immoLoans(p).length > 1 ? ' · ' + esc(part.L.label || 'Crédit ' + (idx + 1)) : ''); }
// Simulation de remboursement anticipé d'un crédit du bien (js/screens/early-repay.ts)
function openImmoEarlyRepay(id: string | null | undefined, idx = 0) {
  const p = imRead().find(x => x.id === id), part = p && immoLoanSchedules(p, _imToday())[idx];
  if (part) openEarlyRepay(_imLoanTitle(p, part, idx), part.L, immoAddMonths(p.buyDate, 1), 'immo');
}

// Fermée par le bouton retour Android et la touche Échap (voir js/core/modals.ts).
registerModal('im-sheet', closeImmoForm);
