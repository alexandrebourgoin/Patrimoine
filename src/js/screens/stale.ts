// Ecran « Non synchro » : positions dont la date de cotation est inconnue ou trop ancienne (regles : priceStale, js/services/prices.ts).
// Depend, A L APPEL seulement, de S et des helpers ; enregistre son binding (SCREEN_BIND) et sa pastille (NAV_BADGES).
// L'ecran est declare dans mon-patrimoine.html (#s-stale) ; fenêtre « Trouver le cours » : #sym-sheet (même fichier).

// Cours saisis à la main à mettre à jour (js/features/symbols.ts) : hors démo
function manualDueHoldings(now = Date.now()) {
  if (S.isDemo || typeof manualPriceDue !== 'function') return [];
  return S.accounts.flatMap(acc => (acc.holdings || []).filter(h => manualPriceDue(h, now)).map(h => ({ acc, h })));
}
NAV_BADGES.stale = () => staleHoldings().length + manualDueHoldings().length;
// Accueil « À surveiller » (registre HOME_WATCH, js/features/home-watch.ts), s'il est présent
if (typeof HOME_WATCH !== 'undefined') HOME_WATCH.stale = () => {
  const n = staleHoldings().length;
  const m = manualDueHoldings().length;
  return [
    ...(n ? [{ level: 'alert' as const, go: 'stale', text: `${n} position${n > 1 ? 's' : ''} non synchronisée${n > 1 ? 's' : ''}`, sub: 'Cours inconnu ou trop ancien' }] : []),
    ...(m ? [{ level: 'soon' as const, go: 'stale', text: `${m} cours saisi${m > 1 ? 's' : ''} à la main à mettre à jour`, sub: 'Dernière saisie il y a plus d\'un mois' }] : []),
  ];
};

// Un seuil peut être franchi sans aucune action : pastille et écran recalculés au retour sur l'app et toutes les 10 min.
function refreshStaleBadge() {
  if (typeof document !== 'undefined' && document.hidden) return;
  renderNav();
  if (S.screen === 'stale') renderScreen('stale');
}
if (typeof document !== 'undefined' && document.addEventListener) {
  document.addEventListener('visibilitychange', refreshStaleBadge);
  setInterval(refreshStaleBadge, 10 * 60 * 1000);
}

// Ligne d'action sous chaque position : cotation déjà choisie (à changer) ou à trouver
function staleSymbolHint(ticker: string) {
  const u = typeof symbolUser === 'function' ? symbolUser(ticker) : null;
  return u ? 'Cotation choisie : ' + esc(u.label || u.yahoo || u.cg) + ' · changer' : 'Trouver le cours ›';
}

// Une ligne : position, compte, action proposée ; à droite, l'âge (cotation ou saisie) et le cours
function staleRowHTML(acc: AppAccount, h: AppHolding, age: string, ageColor: string, action: string) {
  return `<div class="tap" data-sacc="${esc(String(acc.id))}" data-shold="${esc(String(h.id))}" style="display:flex;align-items:center;gap:10px;padding:12px 14px;border-bottom:1px solid var(--border);cursor:pointer">
      <div class="ticker">${esc(String(h.ticker||'').slice(0,4))}</div>
      <div style="flex:1;min-width:0">
        <div style="font-size:14px;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(h.name)}</div>
        <div class="t-sm">${esc(acc.name)} · ${esc(h.type)}</div>
        <div class="t-sm" style="color:var(--accent);font-weight:700;margin-top:2px">${action}</div>
      </div>
      <div style="text-align:right;flex-shrink:0">
        <div style="font-size:12px;font-weight:700;color:${ageColor}">${esc(age)}</div>
        <div class="t-sm">${maskedNative(h.currentPrice, h.currency||'EUR')}</div>
      </div>
    </div>`;
}

function renderStale() {
  const list = staleHoldings();
  const rows = list.map(({acc,h}) => staleRowHTML(acc, h, priceAgeLabel(h.quoteAt), 'var(--loss)', staleSymbolHint(h.ticker))).join('');
  // Cours saisis à la main depuis plus d'un mois : à mettre à jour (même fenêtre, champ « cours actuel »)
  const mrows = manualDueHoldings().map(({acc,h}) => staleRowHTML(acc, h, manualAgeLabel(h), 'var(--warn,#b45309)', 'Mettre à jour le cours ›')).join('');
  const empty = S.isDemo ? 'Indisponible en mode démo.' : 'Tous les cours sont à jour ✓';
  return `${moduleBarHTML('stale', "Positions dont la date de cotation est inconnue ou remonte à plus de 4 jours (actions, ETF, obligations) ou de 24 h (cryptos)")}
  <div style="padding:4px 16px 110px">
    <button class="form-submit" data-srefresh="1" style="margin:0 0 14px">Actualiser les cours</button>
    ${rows ? `<div style="background:var(--card);border:1px solid var(--border);border-radius:var(--r);overflow:hidden">${rows}</div>`
           : mrows ? '' : `<div class="t-sm" style="text-align:center;padding:30px 0">${empty}</div>`}
    ${mrows ? `<div class="sec-title" style="margin:18px 2px 8px;font-size:13px;font-weight:700;color:var(--text2)">Cours saisis à la main depuis plus d'un mois</div>
      <div style="background:var(--card);border:1px solid var(--border);border-radius:var(--r);overflow:hidden">${mrows}</div>` : ''}
  </div>`;
}

SCREEN_BIND.stale = function (el) {
  el.querySelector<HTMLElement>('#js-back')?.addEventListener('click', back);
  el.onclick = e => {
    if ((e.target as HTMLElement).closest<HTMLButtonElement>('[data-srefresh]')) {
      (async () => {
        try { await fetchLivePrices(); }
        finally { if (S.screen === 'stale') renderScreen('stale'); renderNav(); }
      })().catch(() => toast('Actualisation impossible'));
      return;
    }
    const row = (e.target as HTMLElement).closest<HTMLDivElement>('[data-shold]'); if (!row) return;
    const acc = S.accounts.find(a => String(a.id) === row.dataset.sacc);
    const h = acc && acc.holdings.find(x => String(x.id) === row.dataset.shold);
    if (h) openSymbolSheet(acc, h);
  };
};

// ── Fenêtre « Trouver le cours » : choisir la cotation d'un titre, pour toute l'app ──
// Recherche (proxy des cours / CoinGecko), choix d'une cotation → mémorisée pour le ticker (js/features/symbols.ts),
// valable pour toutes les positions de ce ticker (tous comptes), la liste de suivi et les historiques ; puis actualisation.
// Sans cotation en ligne (ex. fonds de 3e pilier) : cours saisi à la main pour toutes ces positions.
interface SymbolSheetState { accId: string; holdingId: string; ticker: string; crypto: boolean; currency: string; results: SymbolCandidate[]; retitle: boolean }
let _sym: SymbolSheetState | null = null;   // { accId, holdingId, ticker, crypto, currency, results }
function _symHoldings(ticker: string) { return S.accounts.flatMap(a => a.holdings.filter(h => h.ticker === ticker)); }
function _symShow(on: boolean) {
  document.getElementById('sym-bg').classList.toggle('show', on);
  document.getElementById('sym-sheet').classList.toggle('show', on);
}
// mode 'retitle' (fiche d'un titre synchronisé) : « Changer de titre » remplace le titre de CETTE position (symbolRetitle)
function openSymbolSheet(acc: AppAccount, h: AppHolding, mode?: string) {
  const retitle = mode === 'retitle';
  _sym = { accId: acc.id, holdingId: h.id, ticker: h.ticker, crypto: h.type === 'Crypto', currency: h.currency || 'EUR', results: [], retitle };
  const n = _symHoldings(h.ticker).length;
  document.getElementById('sym-title').textContent = retitle ? 'Changer de titre' : (h.name || h.ticker);
  document.getElementById('sym-sub').textContent = retitle
    ? `Remplace « ${h.name || h.ticker} » dans cette position par le titre choisi (nom, ticker, type, pays, cours). Quantités et prix des mouvements conservés.`
    : `${h.ticker} · ${n > 1 ? n + ' positions' : '1 position'} · le choix vaut pour toute l'app`;
  document.getElementById('sym-q').value = retitle ? '' : symbolQuery(h);
  document.getElementById('sym-manual').value = h.manualPrice === true && h.currentPrice > 0 ? String(h.currentPrice) : '';
  document.getElementById('sym-manual-ccy').textContent = _sym.currency;
  document.getElementById('sym-manual-box').classList.toggle('hidden', _sym.crypto || retitle);
  document.getElementById('sym-list').innerHTML = retitle ? '<div class="t-sm" style="padding:14px 0">Cherchez le bon titre : nom, ticker ou ISIN (actions, ETF, fonds, cryptos).</div>' : '';
  _symShow(true);
  if (retitle) setTimeout(() => document.getElementById('sym-q').focus(), 330); else symbolSheetSearch();
}
function closeSymbolSheet() { _symShow(false); _sym = null; }

function symbolResultsHTML(list: SymbolCandidate[], holdingCcy: string) {
  if (!list.length) return '<div class="t-sm" style="padding:14px 0">Aucun résultat. Essayez le nom, le ticker ou l\'ISIN, ou saisissez le cours à la main.</div>';
  // Même devise que la position d'abord : une autre devise fausserait la valeur (prix d'achat dans la devise d'origine)
  const sorted = list.slice().sort((a, b) => Number(b.currency === holdingCcy) - Number(a.currency === holdingCcy) || Number(b.price != null) - Number(a.price != null));
  return sorted.map((c, i) => {
    const other = c.currency && c.currency !== holdingCcy;
    return `<button type="button" class="sym-res" data-sym="${esc(c.id)}">
      <span class="sym-txt"><span class="sym-name">${esc(c.name)}</span>
        <span class="sym-sub">${esc([c.kind === 'yahoo' ? c.id : '', c.place, c.currency].filter(Boolean).join(' · '))}</span>
        ${other ? `<span class="sym-warn">Coté en ${esc(c.currency)}, votre position est en ${esc(holdingCcy)}</span>` : ''}</span>
      <span class="sym-price">${c.price != null ? esc(fmtNative(c.price, c.currency || holdingCcy)) : '—'}</span>
    </button>`;
  }).join('');
}
async function symbolSheetSearch() {
  if (!_sym) return;
  const q = document.getElementById('sym-q').value.trim(), ref = _sym, list = document.getElementById('sym-list');
  if (!q) { list.innerHTML = ''; return; }
  list.innerHTML = '<div class="t-sm" style="padding:14px 0">Recherche…</div>';
  try {
    const res = ref.retitle ? await symbolSearchAll(q, ref.currency) : await symbolSearch(q, ref.crypto, ref.currency);
    if (_sym !== ref) return;   // fenêtre fermée ou rouverte entre-temps
    ref.results = res;
    list.innerHTML = symbolResultsHTML(res, ref.currency);
  } catch (e) {
    if (_sym === ref) list.innerHTML = `<div class="t-sm" style="padding:14px 0;color:var(--loss)">${esc((e as { message?: string }).message || 'Recherche impossible')}</div>`;
  }
}
async function symbolSheetPick(id: string) {
  const ref = _sym; if (!ref) return;
  const c = ref.results.find(x => x.id === id); if (!c) return;
  if (ref.retitle) return symbolSheetRetitle(ref, c);
  symbolSet(ref.ticker, symbolEntry(c));
  // Une cotation choisie remplace un cours saisi à la main, partout
  _symHoldings(ref.ticker).forEach(h => {
    delete h.manualPrice; delete h.manualAt;
    if (!h.name || h.name === h.ticker) h.name = c.name.replace(/ \([A-Z0-9]+\)$/, '');   // titre importé sans nom : celui de la cotation
  });
  // Cours de la recherche appliqué tout de suite (même devise que la position) : la ligne quitte « Non synchro » sans attendre
  _symHoldings(ref.ticker).forEach(h => _symApplyQuote(h, c.price, c.quoteAt, c.currency));
  S.accounts.forEach(a => { a.value = accTotal(a); });
  saveAccounts();
  closeSymbolSheet();
  toast(`${ref.ticker} : cotation ${c.kind === 'cg' ? c.name : c.id} retenue, actualisation…`);
  _symRerender();
  // Puis le cours de CE titre, demandé directement (l'actualisation générale pouvait être déjà en cours et ne rien faire)
  try { await symbolRefreshNow(ref.ticker); } finally { _symRerender(); }
}
// Écran affiché (Non synchro, position, compte) et pastilles à jour
function _symRerender() {
  if (typeof refreshMain === 'function') refreshMain();
  // refreshMain redessine déjà « Non synchro » et, une fois les écrans de détail gérés (DETAIL_SCREENS), la position et le compte :
  // un second rendu ferait remonter l'écran en haut. Sinon : rendu en gardant le défilement.
  const done = typeof DETAIL_SCREENS !== 'undefined' && DETAIL_SCREENS.includes(S.screen);
  if (!done && ['stale', 'stock', 'account'].includes(S.screen)) (typeof renderKeepScroll === 'function' ? renderKeepScroll : renderScreen)(S.screen);
  renderNav();
}
// Applique un cours (et sa date de cotation) à une position, seulement s'il est dans la devise de la position
function _symApplyQuote(h: AppHolding, price: number | null, quoteAt: number | null, ccy: string | null) {
  if (price == null || !(price > 0) || isManualPrice(h) || (ccy && ccy !== (h.currency || 'EUR'))) return false;
  h.currentPrice = price; h.priceAt = Date.now(); if (quoteAt) h.quoteAt = quoteAt;
  recalcHolding(h);
  return true;
}
// Cours d'un titre (toutes ses positions, chacune dans sa devise) demandé à sa source, sans passer par l'actualisation générale
async function symbolRefreshNow(ticker: string) {
  const hs = _symHoldings(ticker).filter(h => !isManualPrice(h));
  let ok = 0;
  for (const ccy of [...new Set(hs.map(h => h.currency || 'EUR'))]) {
    const first = hs.find(h => (h.currency || 'EUR') === ccy);
    const yh = yahooSymbolFor(ticker, first?.yahooSymbol), cg = cgIdFor(ticker);
    let q = null;
    try { q = await _fetchSinglePrice(yh, cg, ccy); } catch (e) { q = null; }
    if (q && q.price != null && q.price > 0) hs.filter(h => (h.currency || 'EUR') === ccy).forEach(h => { if (_symApplyQuote(h, q.price, q.quoteAt || Date.now(), null)) ok++; });
  }
  if (ok) { S.accounts.forEach(a => { a.value = accTotal(a); }); saveAccounts(); }
  return ok;
}
// Changer de titre : seule cette position change (ticker, nom, type, pays, secteur, cours) ; la cotation de l'ancien ticker,
// utilisée par d'autres positions éventuelles, n'est pas touchée. Devise différente : confirmation (les prix des mouvements restent).
function symbolSheetRetitle(ref: SymbolSheetState, c: SymbolCandidate) {
  const acc = S.accounts.find(a => a.id === ref.accId), h = acc?.holdings.find(x => x.id === ref.holdingId);
  if (!acc || !h) { toast('Position introuvable'); return; }
  const r = symbolRetitle(h, c, { securities: typeof SECURITIES_DB !== 'undefined' ? SECURITIES_DB : {}, others: acc.holdings,
    ruleError: (type, country) => (typeof assetTypeError === 'function' ? assetTypeError(acc, type, country) : '') });
  if (r.error) { toast(r.error); return; }
  const apply = async () => {
    const old = h.name || h.ticker;
    Object.assign(h, r.fields);
    if (r.currencyChange) h.currency = r.currencyChange;
    delete h.yahooSymbol; delete h.isin; delete h.manualPrice; delete h.manualAt;
    symbolSet(h.ticker, symbolEntry(c));
    if (c.price != null && c.price > 0) { h.currentPrice = c.price; h.priceAt = Date.now(); if (c.quoteAt) h.quoteAt = c.quoteAt; }
    recalcHolding(h);
    acc.value = accTotal(acc);
    saveAccounts();
    closeSymbolSheet();
    toast(`${old} → ${h.name} (${h.ticker})${r.countryGuessed ? ` · pays conservé (${h.country}) : à vérifier dans « Modifier »` : ''}`);
    refreshMain();
    try { await fetchLivePrices(); } finally { if (S.screen === 'stale' || S.screen === 'stock') renderScreen(S.screen); renderNav(); }
  };
  // Une seule fenêtre à la fois : « Trouver le cours » se masque pendant la confirmation (elle passait derrière), puis revient si on annule.
  if (r.currencyChange) {
    _symShow(false);
    openConfirm(`${c.name} est coté en ${r.currencyChange}, cette position est en ${h.currency || 'EUR'}. La position passera en ${r.currencyChange} ; les prix de tes mouvements restent tels quels (à corriger s'ils étaient dans l'autre devise). Changer de titre ?`,
      apply, 'Changer', () => { if (_sym) _symShow(true); });
  }
  else apply();
}
function symbolSheetManual() {
  const ref = _sym; if (!ref) return;
  const v = parseFloat(String(document.getElementById('sym-manual').value).replace(',', '.'));
  if (!(v > 0)) { toast('Saisissez un cours supérieur à 0'); return; }
  const now = Date.now();
  _symHoldings(ref.ticker).forEach(h => { h.currentPrice = v; h.manualPrice = true; h.manualAt = now; recalcHolding(h); });
  S.accounts.forEach(a => { a.value = accTotal(a); });
  saveAccounts();
  closeSymbolSheet();
  refreshMain();
  toast(`${ref.ticker} : cours saisi à la main (${fmtNative(v, ref.currency)})`);
  if (S.screen === 'stale' || S.screen === 'stock') renderScreen(S.screen);
  renderNav();
}
if (typeof document !== 'undefined' && document.getElementById?.('sym-sheet')) {
  document.getElementById('sym-go').addEventListener('click', symbolSheetSearch);
  document.getElementById('sym-q').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); symbolSheetSearch(); } });
  document.getElementById('sym-list').addEventListener('click', e => { const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-sym]'); if (b) symbolSheetPick(b.dataset.sym!); });
  document.getElementById('sym-manual-ok').addEventListener('click', symbolSheetManual);
  document.getElementById('sym-open').addEventListener('click', () => {
    const ref = _sym; if (!ref) return;
    closeSymbolSheet(); S.accountId = ref.accId; S.holdingId = ref.holdingId; go('stock');
  });
  document.getElementById('sym-bg').addEventListener('click', closeSymbolSheet);
  document.getElementById('sym-close').addEventListener('click', closeSymbolSheet);
  registerModal('sym-sheet', closeSymbolSheet);
}
