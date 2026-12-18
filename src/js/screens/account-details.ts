// Écran d'un compte, maquette A1 (validée le 13/12) : cartes du haut, deux boutons d'action, bloc « Détails du compte » repliable.
// Le bloc s'ouvre ou se ferme pour tous les comptes : le dernier choix est mémorisé (clé patrimoine-acc-details, sauvegardée).
// Ce qui demande une action reste hors du bloc : liquidités négatives, type à reclasser, erreur de synchronisation.
// Règles par type : js/features/account-type-rules.ts. Appelé par renderAccount (js/screens/account.ts) et renderSavingsAccount (js/screens/savings.ts).
// Dépend, À L'APPEL seulement, de S, masked, maskedNative, fmtDate, fmtPct, esc, accNative, toRefCcy, PU, isFondsEuros, _dayKey, accFlows.

const ACC_DETAILS_KEY = 'patrimoine-acc-details';
function accDetailsOpen() { try { return localStorage.getItem(ACC_DETAILS_KEY) === '1'; } catch (e) { return false; } }
function accDetailsSetOpen(open: boolean) { try { localStorage.setItem(ACC_DETAILS_KEY, open ? '1' : '0'); } catch (e) {} }

// Année de naissance saisie dans le menu Profil (ou, à défaut, dans le questionnaire du profil investisseur)
function _accBirthYear(): number | null {
  const u = (S.user || {}) as { birthYear?: number; risk?: { birthYear?: number } };
  const y = Number(u.birthYear || (u.risk && u.risk.birthYear));
  return Number.isInteger(y) && y > 1900 ? y : null;
}

const _ACC_CARD = 'flex:1;min-width:0;padding:10px 12px;border-radius:12px;background:var(--card2)';
function _accCard(label: string, value: string, sub = '', extra = '') {
  return `<div class="acc-card-mini" style="${_ACC_CARD}"><div class="t-label">${label}</div><div class="t-num" style="font-size:16px;font-weight:800;margin-top:2px">${value}</div>${sub ? `<div class="t-sm" style="margin-top:2px">${sub}</div>` : ''}${extra}</div>`;
}

// Cartes du haut : Titres / Liquidités (poches détaillées si plusieurs devises), ou Fonds euros / Unités de compte (assurance-vie)
function accTopCardsHTML(acc: AppAccount, secVal: number, cash: number, tracked: boolean) {
  const rule = accTypeScreenRule(acc.type);
  if (rule.split === 'av' && (acc.holdings || []).length) {
    const sp = accSplitAV(acc.holdings, (h: AppHolding) => isFondsEuros(h), (h: AppHolding) => h.valueRef ?? h.value);
    const liq = tracked && Math.abs(cash) > 0.005 ? `<div class="t-sm" style="margin-top:6px">Liquidités : <b class="t-num${cash < 0 ? ' t-loss' : ''}">${accNative(acc, cash)}</b></div>` : '';
    return `<div class="row gap8" style="margin-top:12px;align-items:stretch">${_accCard('Fonds euros', accNative(acc, sp.euro), `${Math.round(sp.euroPct)} % · capital garanti`)}${_accCard('Unités de compte', accNative(acc, sp.uc), `${Math.round(sp.ucPct)} % · en bourse`)}</div>${liq}`;
  }
  if (!tracked) return '';
  const ccy = acc.currency || S.currency;
  const pk = Object.entries(PU.accCashByCcy(acc) as Record<string, number>).filter(([, v]) => Math.abs(v) > 0.005);
  const multi = pk.length > 1 || (pk.length === 1 && pk[0][0] !== ccy);
  const ccyName = (c: string) => ({ EUR: 'Euro', USD: 'Dollar', CHF: 'Franc suisse', GBP: 'Livre', JPY: 'Yen' } as Record<string, string>)[c] || c;
  const pockets = multi ? `<div style="margin-top:6px;padding-top:6px;border-top:1px solid var(--border)">${pk.map(([c, v]) =>
    `<div class="t-sm" style="display:flex;justify-content:space-between;gap:8px"><span>${ccyName(c)}</span><b class="t-num">${maskedNative(v, c)}</b></div>`).join('')}</div>` : '';
  const cashTxt = `${multi ? '≈ ' : ''}${accNative(acc, cash)}`;
  return `<div class="row gap8" style="margin-top:12px;align-items:stretch">${_accCard('Titres', accNative(acc, secVal))}${_accCard(multi ? `Liquidités · ${pk.length} poche${pk.length > 1 ? 's' : ''}` : 'Liquidités', `<span class="${cash < 0 ? 't-loss' : ''}">${cashTxt}</span>`, '', pockets)}</div>`;
}

// Deux boutons de même largeur : mouvements (libellé selon le type) et régularisation des liquidités
function accActionsHTML(acc: AppAccount, savings = false) {
  const btn = 'flex:1;display:flex;align-items:center;justify-content:center;gap:8px;min-height:46px;padding:8px 10px;border-radius:12px;border:1px solid var(--border);background:var(--card2);font-size:13px;font-weight:700;text-align:center;cursor:pointer';
  const mv = `<div id="js-cf-btn" class="tap" style="${btn}"><span style="color:var(--accent)">+</span>${accMoveLabel(acc.type, savings)}</div>`;
  return `<div class="row gap8 acc-actions" style="margin-top:12px">${mv}${savings ? '' : `<div id="js-ca-btn" class="tap" style="${btn}"><span style="color:var(--accent)">⟲</span>Régulariser les liquidités</div>`}</div>`;
}

// Bloc repliable « Détails du compte » ; vide : rien
function accDetailsHTML(inner: string) {
  if (!inner.trim()) return '';
  const open = accDetailsOpen();
  return `<div class="acc-details${open ? ' open' : ''}" style="margin-top:14px;border-top:1px solid var(--border)">
    <div id="js-acc-details" class="tap" role="button" aria-expanded="${open}" style="display:flex;justify-content:space-between;align-items:center;padding:14px 2px 6px;cursor:pointer">
      <span style="font-size:15px;font-weight:700">Détails du compte</span><span class="acc-details-chev" style="color:var(--text2);transition:transform .2s;${open ? 'transform:rotate(180deg)' : ''}">⌄</span>
    </div>
    <div id="js-acc-details-body"${open ? '' : ' hidden'}>${inner}</div>
  </div>`;
}
function bindAccDetails(el: HTMLElement) {
  const head = el.querySelector<HTMLElement>('#js-acc-details'); if (!head) return;
  head.addEventListener('click', () => {
    const box = head.closest<HTMLElement>('.acc-details'), body = el.querySelector<HTMLElement>('#js-acc-details-body');
    const open = !accDetailsOpen();
    accDetailsSetOpen(open);
    if (box) box.classList.toggle('open', open);
    if (body) body.hidden = !open;
    head.setAttribute('aria-expanded', String(open));
    const ch = head.querySelector<HTMLElement>('.acc-details-chev'); if (ch) ch.style.transform = open ? 'rotate(180deg)' : '';
  });
}

const _ACC_BOX = 'margin-top:10px;padding:12px 14px;border-radius:14px;background:var(--card2)';
// Blocs propres au type : disponibilité, transmission, fiscalité, versements de l'année
function accTypeBlocksHTML(acc: AppAccount) {
  const rule = accTypeScreenRule(acc.type), by = _accBirthYear();
  let h = '';
  const av = accAvailability(acc.type, by);
  if (av) {
    const year = Number(_dayKey(Date.now()).slice(0, 4));
    const when = av.from ? (av.from <= year ? `<div style="font-size:14px;font-weight:800;margin-top:4px;color:var(--gain)">Disponible depuis ${av.from}</div>` : `<div class="t-sm" style="margin-top:2px">Disponible à partir de ${av.from}</div>`) : '';
    h += `<div class="acc-avail" style="${_ACC_BOX}"><div class="t-label">Disponibilité</div><div style="font-size:15px;font-weight:800;margin-top:4px">${esc(av.title)}</div>${when}<div class="t-sm" style="margin-top:4px">${esc(av.text)}</div></div>`;
  }
  const conv = (v: number, c: string) => toRefCcy(v, c);
  const tr = accTransmission(acc, by, conv);
  if (tr) {
    const eur = (v: number) => v.toLocaleString('fr-FR') + ' €';   // plafonds légaux en euros, quelle que soit la devise de l'appli
    const detail = tr.known
      ? `Versé avant 70 ans : <b class="t-num">${masked(tr.before70)}</b>${tr.after70 > 0 ? ` · après 70 ans : <b class="t-num">${masked(tr.after70)}</b>` : ''}`
      : `Versé : <b class="t-num">${masked(tr.before70)}</b> · indiquez votre année de naissance dans Profil pour séparer les versements avant et après 70 ans.`;
    h += `<div class="acc-transmission" style="${_ACC_BOX}"><div class="t-label">Transmission</div>
      <div class="t-sm" style="margin-top:4px">Versements faits avant 70 ans : jusqu'à ${eur(tr.limitBefore)} par bénéficiaire hors droits de succession. Après 70 ans : ${eur(tr.limitAfter)} au total, sur les versements seulement.</div>
      <div class="t-sm" style="margin-top:6px">${detail}</div></div>`;
  }
  if (rule.yearDeposits) {
    const y = accYearDeposits(acc, Number(_dayKey(Date.now()).slice(0, 4)), conv);
    h += `<div class="acc-per-year" style="${_ACC_BOX}"><div class="t-label">Versements ${y.year}</div>
      <div class="t-sm" style="margin-top:4px">Versements volontaires de l'année, déductibles du revenu imposable dans la limite de votre plafond (indiqué sur votre avis d'impôt).</div>
      <div class="t-sm" style="margin-top:8px;display:flex;justify-content:space-between;align-items:center;gap:8px"><span>Versé en ${y.year} <b class="t-num">${masked(y.paid)}</b></span>
        <label style="display:flex;align-items:center;gap:6px">plafond <input id="js-per-cap" class="form-input t-num" type="number" inputmode="decimal" min="0" step="1" placeholder="à saisir" value="${y.cap ?? ''}" style="width:96px;padding:4px 8px;font-size:13px"></label></div>
      <div style="height:6px;border-radius:3px;background:rgba(127,127,127,.18);margin-top:6px;overflow:hidden"><div style="height:100%;width:${y.pct.toFixed(1)}%;background:${y.over ? 'var(--loss)' : 'var(--accent)'}"></div></div>
      ${y.cap == null ? '' : y.over ? '<div class="t-sm" style="margin-top:4px;color:var(--loss)">Plafond dépassé : l\'excédent n\'est pas déductible.</div>' : `<div class="t-sm" style="margin-top:4px">Reste <b class="t-num">${masked(y.left!)}</b> déductibles cette année.</div>`}</div>`;
  }
  if (rule.tax) h += `<div class="acc-tax" style="${_ACC_BOX}"><div class="t-label">Fiscalité</div><div class="t-sm" style="margin-top:4px">${esc(rule.tax)}</div></div>`;
  return h;
}
function bindAccTypeBlocks(el: HTMLElement, acc: AppAccount) {
  el.querySelector<HTMLInputElement>('#js-per-cap')?.addEventListener('change', e => {
    const v = Number(String((e.target as HTMLInputElement).value).replace(',', '.')), y = _dayKey(Date.now()).slice(0, 4);
    acc.perCaps = { ...(acc.perCaps || {}) };
    if (v > 0) acc.perCaps[y] = v; else delete acc.perCaps[y];
    saveAccounts();
    renderScreen('account');
  });
}

// Carte des flux : apport net, date de régularisation (ou dernier versement pour une assurance-vie), apports et retraits cumulés
function accFlowsCardHTML(acc: AppAccount, perf: ReturnType<typeof accPerfInfo>, netCf: number, adj: { date: string } | null) {
  const av = accTypeScreenRule(acc.type).split === 'av';
  const lastDep = av ? (acc.cashflows || []).filter(c => c.type === 'DEP').map(c => c.date).sort().pop() : null;
  const right = av ? (lastDep ? ['Dernier versement', 'le ' + fmtDate(lastDep)] : null) : (adj ? ['Liquidités régularisées', 'le ' + fmtDate(adj.date)] : null);
  const col = (lbl: string, val: string, cls = '') => `<div style="flex:1;min-width:0"><div class="t-label">${lbl}</div><div class="t-num ${cls}" style="font-size:16px;font-weight:800;margin-top:2px">${val}</div></div>`;
  return `<div class="acc-flows" style="${_ACC_BOX}">
    <div class="row gap8" style="align-items:flex-start">${col('Apport net', `${netCf >= 0 ? '+' : ''}${accNative(acc, netCf)}`, netCf >= 0 ? 't-gain' : 't-loss')}${right ? col(right[0], right[1]) : ''}</div>
    ${perf ? `<div class="t-sm" style="margin-top:8px;display:flex;gap:4px 14px;flex-wrap:wrap;justify-content:space-between"><span>Apports cumulés <b class="t-num">${accNative(acc, perf.dep)}</b></span><span>Retraits cumulés <b class="t-num">${accNative(acc, perf.wit)}</b></span></div>` : ''}
  </div>`;
}

// Cartes d'autres branches (3e pilier : lacunes de versement ; 2e pilier : certificat de libre passage), si elles sont chargées.
// Appel par nom pour ne pas dépendre de ces branches : sans elles, chaîne vide.
function accOptionalCardHTML(fn: 'pillar3aCardHTML' | 'lppCardHTML', acc: AppAccount) {
  const f = (globalThis as Record<string, unknown>)[fn];
  return typeof f === 'function' ? String((f as (a: AppAccount) => string)(acc) || '') : '';
}
