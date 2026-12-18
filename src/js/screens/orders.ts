// Écran « Ordres » : ordres limites en cours (en haut) et alertes de prix (en bas).
// Nom du module : NAV_CATALOG.orders.label via navLabel(), identique dans la barre du bas, le menu et le titre.
// Données : createOrderAlertStore (js/features/order-alert-storage.ts), une clé par mode démo / réel.
// Règles : js/features/order-alert-rules.ts (fonctions pures, testées seules). Ici : rendu et événements uniquement.
// Une alerte est « déclenchée » tant que le dernier cours connu est du bon côté du prix ; vérifiée au rendu et à chaque
// actualisation des cours (refreshMain), pas quand l'appli est fermée.
// Dépend, À L APPEL seulement, de S et des helpers de mon-patrimoine.ts ; enregistre son binding (SCREEN_BIND) et sa pastille (NAV_BADGES).
// L'écran et ses feuilles sont déclarés dans mon-patrimoine.html (#s-orders, #oa-*).

// ═══════════════════════════════════════════════
// DONNÉES
// ═══════════════════════════════════════════════
let _oaError = '';
function oaStore() { return createOrderAlertStore(localStorage, S.isDemo ? 'demo' : 'real'); }
// Lecture protégée : l'erreur est affichée à l'écran et JAMAIS remplacée par une liste vide enregistrée.
function oaRead(): StoredOrdersAndAlerts {
  try { const d = oaStore().read(); _oaError = ''; return d; }
  catch (e) { _oaError = (e as { message?: string } | null)?.message || 'Données illisibles'; return { orders: [], alerts: [] }; }
}
// kind : 'orders' | 'alerts'. Renvoie false (et prévient) si l'écriture est refusée : données illisibles ou quota plein.
function oaSave(...[kind, list]: ['orders', StoredLimitOrder[]] | ['alerts', StoredPriceAlert[]]) {
  try {
    if (kind === 'orders') oaStore().saveOrders(list); else oaStore().saveAlerts(list);
    _oaError = '';
    return true;
  } catch (e) { toast('Enregistrement impossible : ' + ((e as { message?: string } | null)?.message || 'erreur')); return false; }
}
const _oaTarget = (o: OrderTarget) => oaFindTarget(S.accounts, o);
const _oaQuoteOf = (ticker: string) => oaQuote(S.accounts, S.watchlist, ticker);
// Pastille : ordres en cours + alertes déclenchées + DCA ayant une échéance à valider (dcaDueCount : js/features/dca.ts)
function orderAlertBadgeCount() { return oaBadgeCount(S.accounts, S.watchlist, oaRead()) + (typeof dcaDueCount === 'function' ? dcaDueCount() : 0); }
NAV_BADGES.orders = orderAlertBadgeCount;
// Accueil « À surveiller » : alertes de cours atteintes, ordres en attente (registre : js/features/home-watch.ts)
HOME_WATCH.orders = () => {
  const d = oaRead(), out: HomeWatchItem[] = [];
  const hit = d.alerts.filter(a => oaAlertTriggered(a, _oaQuoteOf(a.ticker)));
  if (hit.length) out.push({ level: 'alert', go: 'orders', text: hit.length === 1 ? `Alerte de cours atteinte : ${hit[0].ticker}` : `${hit.length} alertes de cours atteintes`, sub: hit.map(a => a.ticker).slice(0, 4).join(' · ') });
  const open = d.orders.filter(o => _oaTarget(o)).length;
  if (open) out.push({ level: 'info', go: 'orders', text: `${open} ordre${open > 1 ? 's' : ''} en attente`, sub: 'Vérifiez s\'ils ont été exécutés' });
  return out;
};

function _oaHintOf(o: StoredLimitOrder, h: AppHolding) {
  const ser = o.createdAt ? getHistorySeries(h.ticker) : null;
  return oaPriceHint(o, h.currentPrice, ser, o.createdAt ? _dayKey(o.createdAt) : null);
}
function _oaHintText(hint: Extract<OrderPriceHint, { hit: true }>, h: AppHolding) {
  if (hint.source === 'current') return `Le cours actuel (${maskedNative(hint.price, h.currency)}) a atteint votre prix limite : l'ordre a probablement été exécuté.`;
  return `Clôture du ${fmtDate(hint.day)} à ${maskedNative(hint.price, hint.currency || h.currency)} : le prix limite a pu être atteint.`;
}
// Anciennes données (avant la séparation démo / réel) : proposées seulement si le mode courant est vide
function _oaLegacy(data: StoredOrdersAndAlerts) {
  if (_oaError || data.orders.length || data.alerts.length) return null;
  try {
    const l = oaStore().readLegacy();
    return (l.orders.length || l.alerts.length) ? l : null;
  } catch (e) { return null; }
}

// ═══════════════════════════════════════════════
// RENDU
// ═══════════════════════════════════════════════
function _oaRow(k: string, v: string) {
  return `<div class="oa-row"><span class="oa-k">${k}</span><span class="oa-v">${v}</span></div>`;
}
// « −5,0 % » / « +10,0 % » : chemin restant entre le cours actuel et le prix visé
function _oaGapText(current: number, target: number) {
  const g = oaGapPct(current, target);
  return g === null ? '' : `${g >= 0 ? '+' : '−'}${Math.abs(g).toFixed(1).replace('.', ',')} %`;
}
// Carte d'ordre compacte : titre et sens, montant total à droite ; quantité × limite, compte, date ; cours actuel et écart.
function _oaOrderCard(o: StoredLimitOrder, { acc, h }: NonNullable<ReturnType<typeof _oaTarget>>) {
  const buy = o.type === 'BUY', hint = _oaHintOf(o, h);
  const date = o.createdAt ? esc(new Date(o.createdAt).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' })) : '';
  return `<div class="oa-card${hint.hit ? ' hit' : ''}">
    <div class="oa-head">
      <div class="oa-title">${esc(h.name || h.ticker)} <span class="oa-tick">${esc(h.ticker)}</span></div>
      <div class="oa-total t-num">${maskedNative(o.qty * o.limit, h.currency)}</div>
    </div>
    <div class="oa-line"><span class="oa-side ${buy ? 'buy' : 'sell'}">${buy ? 'Achat' : 'Vente'}</span> ${oaFmtQty(o.qty)} × ${maskedNative(o.limit, h.currency)} · ${esc(acc.name)}${date ? ' · ' + date : ''}</div>
    <div class="oa-line t-sm">Cours ${maskedNative(h.currentPrice, h.currency)}${hint.hit ? '' : ` · limite à <b>${_oaGapText(h.currentPrice, o.limit)}</b>`}</div>
    ${hint.hit ? `<div class="oa-warn">⚠ ${_oaHintText(hint, h)}</div>` : ''}
    <div class="oa-actions">
      <button class="oa-act primary" data-oexec="${esc(o.id)}">Exécuté ✓</button>
      <button class="oa-act" data-oedit="${esc(o.id)}">Modifier</button>
      <button class="oa-act danger" data-ocancel="${esc(o.id)}">Annuler</button>
    </div>
  </div>`;
}
// Carte d'alerte compacte : titre, statut ; seuil et écart restant ; suppression par une icône
function _oaAlertCard({ a, q, hit }: { a: StoredPriceAlert; q: ReturnType<typeof _oaQuoteOf>; hit: boolean }) {
  // Devise : celle enregistrée avec l'alerte (08/12), sinon celle du cours connu ; toujours affichée en clair
  const above = a.dir === 'above', ccy = a.ccy || (q ? q.ccy : 'EUR');
  return `<div class="oa-card${hit ? ' hit' : ''}">
    <div class="oa-head">
      <div class="oa-title">${esc(a.name || a.ticker)} <span class="oa-tick">${esc(a.ticker)} · ${esc(ccy)}</span></div>
      <span class="oa-pill${hit ? ' hit' : ''}">${hit ? 'Déclenchée' : 'En attente'}</span>
    </div>
    <div class="oa-line">Alerte si cours ${above ? '≥' : '≤'} <b>${maskedNative(a.price, ccy)}</b></div>
    <div class="oa-foot">
      <span class="t-sm">${q ? `Cours ${maskedNative(q.p, ccy)}${hit ? '' : ` · seuil à <b>${_oaGapText(q.p, a.price)}</b>`}` : 'Cours actuel inconnu (titre absent des comptes et du suivi)'}</span>
      <button class="oa-icon" data-adel="${esc(a.id)}" title="Supprimer l'alerte" aria-label="Supprimer l'alerte"><svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/></svg></button>
    </div>
  </div>`;
}
// En-tête de section : titre + compteur, bouton d'ajout compact à droite
const _oaSec = (title: string, count: number | string, attr: string, label: string) => `<div class="oa-sec"><div class="oa-h">${title} <span class="oa-count">${count}</span></div><button class="oa-add" ${attr}="1">+ ${label}</button></div>`;
// Échéances DCA à valider (affichées seulement s'il y en a) : mêmes cartes et même validation que l'écran DCA
function _oaDcaSection() {
  if (typeof dcaDueList !== 'function' || !S.dca) return '';
  const today = _dcaToday(), due = dcaDueList(S.dca.programs, today);
  if (!due.length) return '';
  return `<div class="oa-sec"><div class="oa-h">Investissements programmés <span class="oa-count">${due.length}</span></div><button class="oa-add" data-odca="1">Tout voir</button></div>
    <div class="oa-dca">${due.map(x => dcaDueCardHTML(x, today)).join('')}</div>`;
}
function renderOrders() {
  const data = oaRead();
  const rows = data.orders.map(o => ({ o, r: _oaTarget(o) })).filter((x): x is {o: StoredLimitOrder; r: NonNullable<typeof x.r>} => x.r !== null);
  const orphans = data.orders.length - rows.length;
  const alerts = data.alerts.map(a => { const q = _oaQuoteOf(a.ticker); return { a, q, hit: oaAlertTriggered(a, q) }; })
    .sort((x, y) => (Number(y.hit) - Number(x.hit)) || ((x.a.createdAt || 0) - (y.a.createdAt || 0)));
  const nHit = alerts.filter(x => x.hit).length;
  const legacy = _oaLegacy(data);
  const plural = (n: number, w: string) => `${n} ${w}${n > 1 ? 's' : ''}`;
  const banner = _oaError
    ? `<div class="oa-banner err">Données illisibles : ${esc(_oaError)}. Rien n'est modifié ni supprimé ; l'enregistrement est bloqué tant que ces données ne sont pas corrigées.</div>`
    : '';
  const legacyCard = legacy
    ? `<div class="oa-banner">
      <div style="font-size:13px;font-weight:700">Anciennes données détectées</div>
      <div class="t-sm" style="margin-top:4px">${plural(legacy.orders.length, 'ordre')} et ${plural(legacy.alerts.length, 'alerte')}, enregistrés avant la séparation démo / réel. Ils ne sont attribués à aucun mode automatiquement.</div>
      <button class="form-submit" data-olegacy="1" style="margin:10px 0 0;height:40px">Copier dans le mode ${S.isDemo ? 'démo' : 'réel'}</button>
    </div>`
    : '';
  const orphanNote = orphans
    ? `<div class="t-sm" style="margin:0 0 10px">${plural(orphans, 'ordre')} sans compte ou titre correspondant (supprimés ?) <span class="tap" data-opurge="1" style="color:var(--accent);font-weight:700;cursor:pointer">Nettoyer</span></div>`
    : '';
  return `${moduleBarHTML('orders', "Suivi manuel : aucun ordre n'est passé par l'application")}
  <div style="padding:4px 16px 110px">
    ${banner}${legacyCard}
    ${_oaDcaSection()}
    ${_oaSec('Ordres en cours', rows.length, 'data-onew', 'Ordre')}
    ${orphanNote}${rows.map(({ o, r }) => _oaOrderCard(o, r)).join('') || '<div class="oa-empty">Aucun ordre en cours.</div>'}
    ${_oaSec('Alertes de prix', nHit ? `${alerts.length} · ${plural(nHit, 'déclenchée')}` : alerts.length, 'data-anew', 'Alerte')}
    ${alerts.map(_oaAlertCard).join('') || '<div class="oa-empty">Aucune alerte.</div>'}
    <div class="oa-note">Ordres limites passés chez votre courtier : « Exécuté ✓ » ajoute le mouvement au compte. Alertes vérifiées à l'ouverture de l'écran et à chaque actualisation des cours (pas quand l'appli est fermée). La pastille additionne les ordres en cours, les alertes déclenchées et les investissements programmés à valider.</div>
  </div>`;
}

// Après toute modification : réaffiche l'écran (s'il est ouvert) et la pastille de la barre
function _oaRefresh() {
  if (S.screen === 'orders') renderScreen('orders');
  renderNav();
}

// Textes des confirmations de suppression (texte brut : openConfirm l'affiche tel quel)
function oaCancelOrderText(o: StoredLimitOrder, r: ReturnType<typeof _oaTarget>) {
  const what = r ? `${o.type === 'BUY' ? 'Achat' : 'Vente'} de ${oaFmtQty(o.qty)} ${r.h.name || r.h.ticker} à ${fmtNative(o.limit, r.h.currency)} sur ${r.acc.name}`
    : `${o.type === 'BUY' ? 'Achat' : 'Vente'} de ${oaFmtQty(o.qty)} titre(s) à ${o.limit.toLocaleString('fr-FR')}`;
  return `Supprimer cet ordre ? ${what}. Il sera retiré de la liste ; rien n'est envoyé à votre courtier.`;
}
function oaDeleteAlertText(a: StoredPriceAlert) {
  return `Supprimer cette alerte ? ${a.name || a.ticker} : alerte si le cours passe ${a.dir === 'above' ? 'au-dessus de' : 'sous'} ${a.price.toLocaleString('fr-FR')}.`;
}
function oaConfirmCancelOrder(id: string) {
  const o = oaRead().orders.find(x => x.id === id); if (!o) return;
  openConfirm(oaCancelOrderText(o, _oaTarget(o)), () => {
    if (oaSave('orders', oaRead().orders.filter(x => x.id !== id))) { _oaRefresh(); toast('Ordre supprimé'); }
  }, "Supprimer l'ordre");
}
function oaConfirmDeleteAlert(id: string) {
  const a = oaRead().alerts.find(x => x.id === id); if (!a) return;
  openConfirm(oaDeleteAlertText(a), () => {
    if (oaSave('alerts', oaRead().alerts.filter(x => x.id !== id))) { _oaRefresh(); toast('Alerte supprimée'); }
  }, "Supprimer l'alerte");
}
function oaConfirmPurge() {
  const n = oaRead().orders.filter(o => !_oaTarget(o)).length; if (!n) return;
  openConfirm(`Supprimer ${n > 1 ? `les ${n} ordres` : "l'ordre"} dont le compte ou le titre n'existe plus ?`, () => {
    if (oaSave('orders', oaRead().orders.filter(o => _oaTarget(o)))) { _oaRefresh(); toast(n > 1 ? `${n} ordres supprimés` : 'Ordre supprimé'); }
  });
}

SCREEN_BIND.orders = function (el) {
  el.querySelector<HTMLElement>('#js-back')?.addEventListener('click', back);
  el.onclick = e => {
    const on = (sel: string) => (e.target as HTMLElement).closest<HTMLElement>(sel);
    if (on('[data-odca]')) return go('dca');
    if (on('[data-onew]')) return openOaOrder();
    if (on('[data-anew]')) return openOaAlert();
    let t: HTMLElement | null;
    if ((t = on('[data-done]'))) return openDcaDone(t.dataset.done!);
    if ((t = on('[data-oexec]'))) return openOaExec(t.dataset.oexec!);
    if ((t = on('[data-oedit]'))) return openOaOrder(t.dataset.oedit);
    // Toute suppression d'une donnée saisie demande confirmation (demande de Julien, 15/12/2026)
    if ((t = on('[data-ocancel]'))) { oaConfirmCancelOrder(t.dataset.ocancel!); return; }
    if ((t = on('[data-adel]'))) { oaConfirmDeleteAlert(t.dataset.adel!); return; }
    if (on('[data-opurge]')) { oaConfirmPurge(); return; }
    if (on('[data-olegacy]')) {
      const mode = S.isDemo ? 'démo' : 'réel';
      openConfirm(`Copier les anciens ordres et alertes dans le mode ${mode} ? Les anciennes données sont conservées.`, () => {
        try { oaStore().importLegacy({ confirmMode: true }); }
        catch (err) { toast('Reprise impossible : ' + ((err as Error | null)?.message || 'erreur')); return; }
        _oaRefresh();
        toast('Anciennes données copiées ✓');
      });
    }
  };
};

// ═══════════════════════════════════════════════
// NOUVEL ORDRE LIMITE / MODIFICATION
// ═══════════════════════════════════════════════
let _oaType: LimitOrder['type'] = 'BUY', _oaEditId: string | null = null;
const _oaEl = document.getElementById.bind(document);
function _oaFillHoldings() {
  const acc = S.accounts.find(a => String(a.id) === _oaEl('oa-order-acc').value);
  const hs = (acc ? acc.holdings : []).filter(h => h.type !== 'Cash');
  _oaEl('oa-order-hold').innerHTML = hs.map(h => `<option value="${esc(String(h.id))}">${esc(h.ticker)} — ${esc(h.name)} (détenu : ${oaFmtQty(oaHeldQty(h))})</option>`).join('') || '<option value="">Aucune position</option>';
}
function _oaSetType(t: LimitOrder['type']) {
  _oaType = t;
  document.querySelectorAll<HTMLDivElement>('#oa-order-type-btns .type-btn').forEach(b => b.classList.toggle('on', b.dataset.otype === t));
}
// editId : ordre à modifier (champs préremplis), sinon nouvel ordre
function openOaOrder(editId?: string) {
  const accs = oaOrderableAccounts(S.accounts);
  if (!accs.length) { toast('Aucune position sur laquelle passer un ordre'); return; }
  const o = editId ? oaRead().orders.find(x => x.id === editId) : null;
  if (editId && !o) { toast('Ordre introuvable'); return; }
  _oaEditId = o ? o.id : null;
  _oaSetType(o ? o.type : 'BUY');
  _oaEl('oa-order-acc').innerHTML = accs.map(a => `<option value="${esc(String(a.id))}">${esc(a.name)}</option>`).join('');
  if (o) _oaEl('oa-order-acc').value = String(o.accId);
  _oaFillHoldings();
  if (o) _oaEl('oa-order-hold').value = String(o.holdId);
  (_oaEl('oa-order-qty') as NumericFormField).value = o ? o.qty : '';
  (_oaEl('oa-order-limit') as NumericFormField).value = o ? o.limit : '';
  _oaEl('oa-order-title').textContent = o ? "Modifier l'ordre" : 'Nouvel ordre limite';
  _oaEl('oa-order-submit').textContent = o ? 'Enregistrer les modifications' : "Enregistrer l'ordre";
  _oaEl('oa-order-bg').classList.add('show');
  _oaEl('oa-order-sheet').classList.add('show');
}
function closeOaOrder() {
  _oaEl('oa-order-bg').classList.remove('show');
  _oaEl('oa-order-sheet').classList.remove('show');
}
function oaSubmitOrder() {
  const acc = S.accounts.find(a => String(a.id) === _oaEl('oa-order-acc').value);
  const h = acc ? acc.holdings.find(x => String(x.id) === _oaEl('oa-order-hold').value) : null;
  const qty = parseFloat(_oaEl('oa-order-qty').value), limit = parseFloat(_oaEl('oa-order-limit').value);
  const err = oaOrderError({ hasTarget: !!(acc && h), type: _oaType, qty, limit, held: h ? oaHeldQty(h) : 0 });
  if (err || !acc || !h) { toast(err || 'Compte et titre requis'); return; }
  const all = oaRead().orders;
  const i = _oaEditId ? all.findIndex(o => o.id === _oaEditId) : -1;
  if (i >= 0) all[i] = { ...all[i], accId: acc.id, holdId: h.id, type: _oaType, qty, limit, updatedAt: Date.now() };
  else all.push({ id: oaNewId('o'), accId: acc.id, holdId: h.id, type: _oaType, qty, limit, createdAt: Date.now() });
  if (!oaSave('orders', all)) return;
  closeOaOrder();
  _oaRefresh();
  toast(i >= 0 ? 'Ordre modifié ✓' : 'Ordre limite enregistré ✓');
}
_oaEl('oa-order-bg').addEventListener('click', closeOaOrder);
_oaEl('oa-order-close').addEventListener('click', closeOaOrder);
_oaEl('oa-order-acc').addEventListener('change', _oaFillHoldings);
_oaEl('oa-order-type-btns').addEventListener('click', e => { const b = (e.target as HTMLElement).closest<HTMLDivElement>('[data-otype]'); if (b) _oaSetType(b.dataset.otype as LimitOrder['type']); });
_oaEl('oa-order-submit').addEventListener('click', oaSubmitOrder);

// ═══════════════════════════════════════════════
// EXÉCUTION D'UN ORDRE : récapitulatif, puis ajout du mouvement au compte
// ═══════════════════════════════════════════════
let _oaExecId: string | null = null;
function openOaExec(id: string) {
  const o = oaRead().orders.find(x => x.id === id), r = o && _oaTarget(o);
  if (!r) { toast('Ordre introuvable'); return; }
  _oaExecId = id;
  const { acc, h } = r, hint = _oaHintOf(o, h);
  _oaEl('oa-exec-body').innerHTML = `
    <div class="oa-head" style="margin-bottom:12px">
      <div class="modal-title" style="margin-bottom:0">Confirmer l'exécution</div>
      <div id="oa-exec-close" class="oa-x">✕</div>
    </div>
    ${hint.hit ? `<div class="oa-warn" style="margin:0 0 10px">⚠ ${_oaHintText(hint, h)}</div>` : ''}
    ${_oaRow('Compte', `${esc(acc.name)}${acc.type ? ' · ' + esc(acc.type) : ''}`)}
    ${_oaRow('Titre', `${esc(h.ticker)} — ${esc(h.name)}`)}
    ${_oaRow('Sens', o.type === 'BUY' ? 'Achat' : 'Vente')}
    ${_oaRow('Quantité', oaFmtQty(o.qty))}
    ${_oaRow('Prix limite', maskedNative(o.limit, h.currency))}
    <div class="form-row" style="margin-top:12px">
      <div class="form-field"><div class="form-label">Prix d'exécution</div><input class="form-input" type="number" id="oa-exec-price" min="0" step="any" inputmode="decimal" value="${o.limit}"></div>
      <div class="form-field"><div class="form-label">Date</div><input class="form-input" type="date" id="oa-exec-date" value="${_dayKey(Date.now())}"></div>
    </div>
    <div id="oa-exec-calc"></div>
    <div id="oa-exec-mv"></div>
    <div style="display:flex;gap:10px;margin-top:14px">
      <button class="confirm-cancel" id="oa-exec-cancel" style="flex:1;height:46px;border-radius:12px;font-weight:700;cursor:pointer">Retour</button>
      <button class="form-submit" id="oa-exec-ok" style="flex:2;height:46px;margin:0">Confirmer et ajouter</button>
    </div>`;
  _oaExecUpdate();
  if (typeof mvMount === 'function') mvMount(_oaEl('oa-exec-mv')!, () => ({ acc, h, type: o.type, qty: o.qty, price: parseFloat((_oaEl('oa-exec-price') as HTMLInputElement | null)?.value || '') || 0 }));   // frais, devise de règlement
  _oaEl('oa-exec-bg').classList.add('show');
  _oaEl('oa-exec-sheet').classList.add('show');
}
function closeOaExec() {
  _oaEl('oa-exec-bg').classList.remove('show');
  _oaEl('oa-exec-sheet').classList.remove('show');
}
function _oaExecUpdate() {
  const o = oaRead().orders.find(x => x.id === _oaExecId), r = o && _oaTarget(o);
  const box = _oaEl('oa-exec-calc');
  if (!r || !box) return;
  const price = parseFloat((_oaEl('oa-exec-price') as HTMLInputElement).value) || 0;
  const held = oaHeldQty(r.h), after = oaQtyAfter(o, held);
  box.innerHTML = _oaRow('Montant', maskedNative(o.qty * price, r.h.currency))
    + _oaRow('Quantité détenue', `${oaFmtQty(held)} → <b>${oaFmtQty(after)}</b>`)
    + (after < -OA_EPS ? '<div style="color:var(--loss);font-size:12px;font-weight:600;margin-top:6px">La quantité détenue est insuffisante pour cette vente.</div>' : '');
  if (typeof mvRefresh === 'function') mvRefresh(_oaEl('oa-exec-mv'));
}
function oaExecute() {
  const o = oaRead().orders.find(x => x.id === _oaExecId), r = o && _oaTarget(o);
  if (!r) { toast('Ordre introuvable'); return; }
  const { acc, h } = r;
  const price = parseFloat((_oaEl('oa-exec-price') as HTMLInputElement).value);
  const date = (_oaEl('oa-exec-date') as HTMLInputElement).value || _dayKey(Date.now());
  const mv = typeof mvRead === 'function' ? mvRead(_oaEl('oa-exec-mv')) : {};
  if (mv.error) { toast(mv.error); return; }
  const tx: AppTransaction = { date, type: o.type, qty: o.qty, price };
  if (typeof mvApply === 'function') mvApply(tx, mv);
  const err = oaExecutionError(o, oaHeldQty(h), price) || txCheckAdd(h.transactions, tx);   // quantité totale, puis chronologie à la date choisie
  if (err) { toast(err); return; }
  // Le mouvement n'est conservé que si l'ordre a pu être retiré de la liste : jamais de mouvement sans suppression de l'ordre
  h.transactions.push(tx);
  if (!oaSave('orders', oaRead().orders.filter(x => x.id !== o.id))) { h.transactions.pop(); return; }
  recalcHolding(h);
  acc.value = accTotal(acc);
  closeOaExec();
  if (document.querySelector<HTMLDivElement>('#s-account #js-holds')) renderHoldsHTML(acc);
  if (S.screen === 'stock') renderScreen('stock');
  refreshMain();   // réaffiche aussi l'écran Ordres et la pastille
  toast((o.type === 'BUY' ? 'Achat' : 'Vente') + ' ajouté sur ' + acc.name + ' ✓');
}
_oaEl('oa-exec-bg').addEventListener('click', closeOaExec);
_oaEl('oa-exec-body').addEventListener('click', e => {
  if ((e.target as HTMLElement).closest<HTMLButtonElement>('#oa-exec-ok')) oaExecute();
  else if ((e.target as HTMLElement).closest<HTMLButtonElement>('#oa-exec-cancel') || (e.target as HTMLElement).closest<HTMLDivElement>('#oa-exec-close')) closeOaExec();
});
_oaEl('oa-exec-body').addEventListener('input', _oaExecUpdate);

// ═══════════════════════════════════════════════
// NOUVELLE ALERTE DE PRIX
// ═══════════════════════════════════════════════
let _oaDir: PriceAlert['dir'] = 'above';
// Titres proposés : positions et titres suivis → [[ticker, nom, devise]]
function _oaTickers() {
  const m = new Map<string, [string, string]>();
  S.accounts.forEach(a => a.holdings.forEach(h => { if (h.type !== 'Cash' && !m.has(h.ticker)) m.set(h.ticker, [h.name, h.currency || 'EUR']); }));
  S.watchlist.forEach(w => { if (!m.has(w.ticker)) m.set(w.ticker, [w.name, w.currency || 'EUR']); });
  return [...m.entries()].map(([t, [n, c]]) => [t, n, c]);
}
// Titre trouvé par la recherche (pas en portefeuille ni suivi) : candidat de symbolSearchAll, ajouté au suivi à l'enregistrement
let _oaPick: SymbolCandidate | null = null;
const _oaOpt = (t: string, n: string, c: string, extra = '') => `<option value="${esc(t)}" data-ccy="${esc(c)}">${esc(t)} — ${esc(n || '')} · ${esc(c)}${extra}</option>`;
function _oaCcyOf(ticker: string) {
  if (_oaPick && _oaPick.ticker === ticker) return _oaPick.currency || 'EUR';
  const row = _oaTickers().find(x => x[0] === ticker);
  return row ? row[2] : 'EUR';
}
async function _oaSearch() {
  const q = _oaEl('oa-alert-q').value.trim(), box = _oaEl('oa-alert-res');
  if (!q) { box.innerHTML = ''; return; }
  box.innerHTML = '<div class="t-sm" style="padding:8px 0">Recherche…</div>';
  try {
    const res = (await symbolSearchAll(q)).slice(0, 8);
    (_oaEl('oa-alert-sheet') as HTMLDivElement & { _res?: SymbolCandidate[] })._res = res;
    box.innerHTML = res.length ? res.map((c, i) => `<button type="button" class="oa-res tap" data-ares="${i}"><b>${esc(c.name)}</b><span class="t-sm">${esc(c.place || '')} · ${esc(c.currency || '')}${c.price != null && c.price > 0 ? ' · ' + maskedNative(c.price, c.currency || 'EUR') : ''}</span></button>`).join('')
      : '<div class="t-sm" style="padding:8px 0">Aucun résultat</div>';
  } catch (e) { box.innerHTML = `<div class="t-sm" style="padding:8px 0;color:var(--loss)">${esc((e as { message?: string }).message || 'Recherche impossible')}</div>`; }
}
function _oaChoose(i: number) {
  const c = ((_oaEl('oa-alert-sheet') as HTMLDivElement & { _res?: SymbolCandidate[] })._res || [])[i]; if (!c) return;
  _oaPick = c;
  const sel = _oaEl('oa-alert-tick'), ts = _oaTickers();
  const exists = ts.some(x => x[0] === c.ticker);
  sel.innerHTML = (exists ? '' : _oaOpt(c.ticker, c.name.replace(/ \([A-Z0-9.]+\)$/, ''), c.currency || 'EUR', ' (suivi à l\'enregistrement)'))
    + ts.map(([t, n, cc]) => _oaOpt(t, n, cc)).join('');
  sel.value = c.ticker;
  _oaEl('oa-alert-res').innerHTML = '';
  _oaAlertPrefill();
}
function _oaSetDir(d: PriceAlert['dir']) {
  _oaDir = d;
  document.querySelectorAll<HTMLDivElement>('#oa-alert-dir-btns .type-btn').forEach(b => b.classList.toggle('on', b.dataset.adir === d));
}
function _oaAlertPrefill() {
  const t = _oaEl('oa-alert-tick').value, q = _oaQuoteOf(t);
  const pick = _oaPick && _oaPick.ticker === t ? _oaPick : null;
  (_oaEl('oa-alert-price') as NumericFormField).value = q ? q.p : (pick && pick.price != null && pick.price > 0 ? pick.price : '');
  _oaEl('oa-alert-plabel').textContent = `Prix en ${_oaCcyOf(t)}`;
}
function openOaAlert() {
  const ts = _oaTickers();
  // Sans position ni titre suivi : on cherche directement un titre
  _oaPick = null; _oaEl('oa-alert-q').value = ''; _oaEl('oa-alert-res').innerHTML = '';
  _oaSetDir('above');
  _oaEl('oa-alert-tick').innerHTML = ts.length ? ts.map(([t, n, c]) => _oaOpt(t, n, c)).join('') : '<option value="">— cherchez un titre ci-dessous —</option>';
  _oaAlertPrefill();
  _oaEl('oa-alert-bg').classList.add('show');
  _oaEl('oa-alert-sheet').classList.add('show');
}
function closeOaAlert() {
  _oaEl('oa-alert-bg').classList.remove('show');
  _oaEl('oa-alert-sheet').classList.remove('show');
}
function oaSubmitAlert() {
  const ticker = _oaEl('oa-alert-tick').value;
  const price = parseFloat(_oaEl('oa-alert-price').value);
  if (!ticker) { toast('Titre requis'); return; }
  if (!(price > 0)) { toast('Prix requis'); return; }
  const all = oaRead().alerts;
  if (oaIsDuplicateAlert(all, { ticker, dir: _oaDir, price })) { toast('Cette alerte existe déjà'); return; }
  const q = _oaQuoteOf(ticker), pick = _oaPick && _oaPick.ticker === ticker ? _oaPick : null;
  const ccy = _oaCcyOf(ticker);
  all.push({ id: oaNewId('a'), ticker, name: q ? q.name : (pick ? pick.name.replace(/ \([A-Z0-9.]+\)$/, '') : ''), ccy, dir: _oaDir, price, createdAt: Date.now() });
  if (!oaSave('alerts', all)) return;
  // Titre hors portefeuille et hors suivi : ajouté aux titres suivis (son cours est alors actualisé avec les autres) et sa cotation mémorisée
  if (pick && !q && !S.watchlist.some(w => w.ticker === ticker)) {
    if (typeof symbolSet === 'function' && typeof symbolEntry === 'function') symbolSet(ticker, symbolEntry(pick));
    S.watchlist.push({ ticker, name: pick.name.replace(/ \([A-Z0-9.]+\)$/, ''), price: pick.price != null && pick.price > 0 ? pick.price : 0, change1d: 0, currency: ccy });
    saveData();
    toast(`${ticker} ajouté aux titres suivis pour surveiller son cours`);
  }
  _oaPick = null;
  closeOaAlert();
  _oaRefresh();
  toast('Alerte enregistrée ✓');
}
_oaEl('oa-alert-bg').addEventListener('click', closeOaAlert);
_oaEl('oa-alert-close').addEventListener('click', closeOaAlert);
_oaEl('oa-alert-tick').addEventListener('change', _oaAlertPrefill);
_oaEl('oa-alert-dir-btns').addEventListener('click', e => { const b = (e.target as HTMLElement).closest<HTMLDivElement>('[data-adir]'); if (b) _oaSetDir(b.dataset.adir as PriceAlert['dir']); });
_oaEl('oa-alert-submit').addEventListener('click', oaSubmitAlert);
_oaEl('oa-alert-go').addEventListener('click', _oaSearch);
_oaEl('oa-alert-q').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); _oaSearch(); } });
_oaEl('oa-alert-res').addEventListener('click', e => { const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-ares]'); if (b) _oaChoose(Number(b.dataset.ares)); });

// Fermées par le bouton retour Android et la touche Échap (voir js/core/modals.ts).
registerModal('oa-order-sheet', closeOaOrder);
registerModal('oa-exec-sheet', closeOaExec);
registerModal('oa-alert-sheet', closeOaAlert);
