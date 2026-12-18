// Carte « Certificat de prévoyance » de l'écran d'un compte 2e pilier (LPP) ou libre passage.
// Règles pures : js/features/lpp.ts. Le solde du compte reste celui des mouvements (versements, intérêts) : la carte compare
// seulement l'avoir du certificat à ce solde et dit ce qu'il reste à saisir.
// Dépend, À L APPEL seulement, de S, maskedNative, fmtDate, esc, toast, saveAccounts, renderScreen, savingsBalanceAt, toRefCcy.

// hors sauvegarde : état d'affichage (carte en saisie ou non), remis à zéro au rechargement
let _lppEditId: string | null = null;

function _lppRow(label: string, value: string, sub = '') {
  return `<div class="row" style="justify-content:space-between;gap:10px;padding:5px 0;font-size:13px"><span>${label}${sub ? `<br><span class="t-sm">${sub}</span>` : ''}</span><span class="t-num" style="font-weight:700;text-align:right">${value}</span></div>`;
}
function _lppInput(id: string, label: string, value: unknown, type = 'text') {
  const v = value == null ? '' : String(value);
  return `<label class="form-label" for="${id}" style="margin-top:8px">${label}</label>
    <input class="form-input" id="${id}" type="${type}" ${type === 'text' ? 'inputmode="decimal"' : ''} value="${esc(v)}" style="width:100%">`;
}

function lppCardHTML(acc: AppAccount) {
  if (!isLppAccount(acc)) return '';
  const today = _dayKey(Date.now());
  const ccy = acc.currency || 'CHF';
  const amt = (v: number | null | undefined) => v == null ? '—' : maskedNative(v, ccy);
  const box = (inner: string) => `<div id="js-lpp-card" style="margin-top:12px;padding:12px 14px;background:var(--card2);border-radius:12px">
    <div class="t-label" style="margin-bottom:6px">Certificat de prévoyance</div>${inner}</div>`;

  if (_lppEditId === acc.id) {
    const c = acc.lpp || { date: '' };
    return box(`<div class="t-sm">Recopiez les chiffres du certificat annuel de votre caisse de pension (ou de votre fondation de libre passage).</div>
      ${_lppInput('js-lpp-date', 'Date du certificat', c.date, 'date')}
      ${_lppInput('js-lpp-avoir', `Avoir de vieillesse (${esc(ccy)})`, c.avoir)}
      ${_lppInput('js-lpp-capital', `Capital projeté à la retraite (${esc(ccy)})`, c.capital)}
      ${_lppInput('js-lpp-pension', `Rente annuelle projetée (${esc(ccy)})`, c.pension)}
      ${_lppInput('js-lpp-buyin', `Rachat possible au maximum (${esc(ccy)})`, c.buyIn)}
      <div class="t-sm" id="js-lpp-err" style="margin-top:6px;color:var(--loss)"></div>
      <button class="form-submit" id="js-lpp-save" type="button" style="margin-top:12px">Enregistrer</button>
      <div style="display:flex;gap:8px;margin-top:8px">
        <button class="confirm-cancel" id="js-lpp-cancel" type="button">Annuler</button>
        ${acc.lpp ? '<button class="confirm-cancel" id="js-lpp-del" type="button" style="color:var(--loss)">Effacer</button>' : ''}
      </div>`);
  }

  const balanceAt = (d: string) => typeof savingsBalanceAt === 'function' ? savingsBalanceAt(acc, d) : (acc.value || 0);
  const s = lppSummary(acc, balanceAt);
  if (!s) return box(`<div class="t-sm">Votre certificat annuel donne ce que le solde ne dit pas : le capital et la rente attendus à la retraite, et le rachat que vous pouvez encore faire.</div>
    <div class="tap" id="js-lpp-edit" style="margin-top:8px;font-size:13px;font-weight:600;color:var(--accent);cursor:pointer">＋ Saisir le certificat</div>`);

  const gapTxt = s.gap == null || s.gap === 0 ? ''
    : s.gap > 0 ? `<div class="t-sm" style="margin-top:6px">Le solde saisi au ${fmtDate(s.date)} est inférieur de ${amt(s.gap)} à l'avoir du certificat : ajoutez la différence en versement (cotisations) ou en intérêts.</div>`
    : `<div class="t-sm" style="margin-top:6px">Le solde saisi au ${fmtDate(s.date)} dépasse de ${amt(-s.gap)} l'avoir du certificat : vérifiez les mouvements de cette période.</div>`;
  const stale = lppCertificateStale(s, today) ? `<div class="t-sm" style="margin-top:6px;color:#F59E0B">Certificat de plus de 15 mois : le nouveau est sans doute disponible auprès de votre caisse.</div>` : '';
  const buyIn = s.buyIn ? `<div class="t-sm" style="margin-top:6px">Un rachat se déduit du revenu imposable selon votre statut fiscal (quasi-résident à Genève, par exemple) : vérifiez avec votre caisse ou votre fiduciaire. Ce qui provient d'un rachat ne peut pas être retiré en capital pendant ${LPP_BUYIN_LOCK_YEARS} ans.</div>` : '';
  return box(`${_lppRow('Certificat du', fmtDate(s.date))}
    ${s.avoir != null ? _lppRow('Avoir de vieillesse', amt(s.avoir)) : ''}
    ${s.capital != null ? _lppRow('Capital projeté à la retraite', amt(s.capital)) : ''}
    ${s.pension != null ? _lppRow('Rente annuelle projetée', amt(s.pension), s.pension ? `soit ${amt(s.pension / 12)} par mois` : '') : ''}
    ${s.buyIn != null ? _lppRow('Rachat possible', amt(s.buyIn)) : ''}
    ${gapTxt}${stale}${buyIn}
    <div class="tap" id="js-lpp-edit" style="margin-top:8px;font-size:13px;font-weight:600;color:var(--accent);cursor:pointer">Mettre à jour le certificat</div>`);
}

function bindLppCard(el: HTMLElement, acc: AppAccount) {
  if (!el || !isLppAccount(acc)) return;
  const rer = () => renderScreen('account');
  el.querySelector<HTMLElement>('#js-lpp-edit')?.addEventListener('click', () => { _lppEditId = acc.id; rer(); });
  // Saisie commencée : « Annuler » demande confirmation ; effacer le certificat aussi (aucune donnée saisie ne disparaît sans question, 16/12/2026)
  let dirty = false;
  el.querySelectorAll<HTMLInputElement>('input[id^="js-lpp-"]').forEach(i => i.addEventListener('input', () => { dirty = true; }));
  el.querySelector<HTMLButtonElement>('#js-lpp-cancel')?.addEventListener('click', () => {
    const leave = () => { _lppEditId = null; rer(); };
    if (!dirty) return leave();
    openConfirm('Vous avez commencé une saisie. Abandonner sans enregistrer ?', leave, 'Abandonner');
  });
  el.querySelector<HTMLButtonElement>('#js-lpp-del')?.addEventListener('click', () => {
    const day = acc.lpp?.date ? ' du ' + fmtDate(acc.lpp.date) : '';
    openConfirm(`Effacer le certificat${day} ? L'avoir, le capital, la rente et le rachat saisis seront supprimés.`, () => {
      delete acc.lpp; _lppEditId = null; saveAccounts(); rer(); toast('Certificat effacé');
    }, 'Effacer');
  });
  el.querySelector<HTMLButtonElement>('#js-lpp-save')?.addEventListener('click', () => {
    const val = (id: string) => el.querySelector<HTMLInputElement>('#' + id)?.value ?? '';
    const r = lppCertificateInput({ date: val('js-lpp-date'), avoir: val('js-lpp-avoir'), capital: val('js-lpp-capital'), pension: val('js-lpp-pension'), buyIn: val('js-lpp-buyin') }, _dayKey(Date.now()));
    if (r.error) { const e = el.querySelector<HTMLElement>('#js-lpp-err'); if (e) e.textContent = r.error; return; }
    acc.lpp = r.cert; _lppEditId = null;
    if (!saveAccounts()) return;
    rer(); toast('Certificat enregistré ✓');
  });
}
