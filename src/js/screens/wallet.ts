// ══════════════════════════════════════════════════════════════
// ADRESSES CRYPTO (self-custody) — carte du compte, fenêtre d'ajout, synchronisation
// Calculs et appels réseau : js/services/wallet.js. Adresses publiques uniquement (jamais de clé ni de phrase).
// ══════════════════════════════════════════════════════════════

const WALLET_ACC_TYPE = 'Crypto / Exchange';
const walletEnabled = (acc: AppAccount) => !!acc && (acc.type === WALLET_ACC_TYPE || (acc.wallets || []).length > 0);
let _walletAccId: string | null = null, _walletBusy = false;
// Positions saisies à la main (hors adresse) encore détenues : un tel compte n'accueille pas d'adresse
const walletManualHoldings = (acc: AppAccount) => (acc.holdings || []).some(h => !h.wallet && (h.transactions || []).reduce((s, t) => s + (t.type === 'BUY' ? +t.qty : t.type === 'SELL' ? -t.qty : 0), 0) > 1e-12);
// Fenêtre ouverte pour CRÉER un compte (créé seulement à la confirmation) ; hors sauvegarde : état de la fenêtre
interface WalletCreateDraft { name: string; bank: string; parents: HTMLElement[]; replaceId: string | null; back: boolean }
interface WalletCreateInput { name?: string; bank?: string; parents?: HTMLElement[] | null; replaceId?: string | null; back?: boolean }
let _walletCreate: WalletCreateDraft | null = null;

// Carte « Adresses publiques » de l'écran du compte (comptes crypto uniquement)
function walletCardHTML(acc: AppAccount) {
  if (!walletEnabled(acc) || acc.observer || acc.sync) return '';   // compte relié à une plateforme (Kraken…) : pas d'adresse
  const ws = acc.wallets || [];
  // Compte qui contient déjà des positions saisies à la main (ex. une plateforme) : pas de mélange avec une adresse
  if (!ws.length && walletManualHoldings(acc)) return '';
  if (!ws.length) return `<div class="tap" id="js-wal-add" style="margin-top:12px;padding:12px 14px;border:1px dashed var(--border);border-radius:12px;font-size:13px;font-weight:600;color:var(--accent);cursor:pointer;text-align:center">＋ Suivre une adresse publique (portefeuille personnel)</div>`;
  const st = acc.walletSync || {};
  const status = _walletBusy ? 'Synchronisation…'
    : st.error && (!st.at || (st.errorAt ?? 0) > st.at) ? `<span style="color:var(--loss)">⚠ ${esc(st.error)}</span>${st.at ? ' · dernier solde ' + timeSince(st.at) : ''}`
    : st.at ? 'Soldes lus sur la blockchain ' + timeSince(st.at) + (st.partial ? `<div style="color:var(--loss);margin-top:2px">⚠ ${esc(st.partial)}</div>` : '') : 'Pas encore synchronisé';
  return `<div id="js-wal-card" style="margin-top:12px;padding:12px 14px;background:var(--card2);border-radius:12px">
    <div class="row" style="align-items:center;margin-bottom:6px"><div class="t-label" style="flex:1">Adresses publiques</div>
      <span class="tap" id="js-wal-sync" style="font-size:12px;font-weight:700;color:var(--accent);cursor:pointer">↻ Actualiser</span></div>
    ${ws.map((w, i) => `<div class="row" style="align-items:center;gap:8px;padding:5px 0;font-size:13px">
      <span style="width:18px;text-align:center;font-weight:800">${WALLET_CHAINS[w.chain]?.icon || '?'}</span>
      <a href="${esc(WALLET_CHAINS[w.chain]?.explorer(w.address) || '#')}" target="_blank" rel="noopener" style="flex:1;min-width:0;color:var(--text);text-decoration:none;font-weight:600">${esc(WALLET_CHAINS[w.chain]?.label || w.chain)} · <span class="t-num" style="color:var(--text2)">${esc(walletShort(w.address))}</span></a>
      <span class="tap" data-wal-del="${i}" style="color:var(--text3);cursor:pointer;font-size:12px">Retirer</span></div>
      ${w.chain === 'evm' ? `<div class="t-sm" style="margin:-2px 0 4px 26px">${(w.found || []).length ? 'Trouvée sur ' + w.found!.map(walletNetLabel).join(', ') : 'Aucun solde sur les réseaux lus'}</div>` : ''}`).join('')}
    <div class="t-sm" id="js-wal-status" style="margin-top:4px">${status}</div>
    <div class="t-sm" style="margin-top:4px;color:var(--text3)">Les quantités suivent la blockchain : un mouvement saisi à la main sur ces actifs est corrigé à la lecture suivante.</div>
    <div class="tap" id="js-wal-add" style="margin-top:8px;font-size:13px;font-weight:600;color:var(--accent);cursor:pointer">＋ Ajouter une adresse</div>
  </div>`;
}

function bindWalletCard(el: HTMLElement, acc: AppAccount) {
  if (!el || !walletEnabled(acc)) return;
  el.querySelector<HTMLDivElement>('#js-wal-add')?.addEventListener('click', () => openWalletSheet(acc.id));
  el.querySelector<HTMLSpanElement>('#js-wal-sync')?.addEventListener('click', () => walletSyncAndRender(acc, true));
  el.querySelectorAll<HTMLSpanElement>('[data-wal-del]').forEach(b => b.addEventListener('click', () => {
    const w = (acc.wallets || [])[+b.dataset.walDel!]; if (!w) return;
    openConfirm(`Retirer l'adresse ${WALLET_CHAINS[w.chain]?.label || ''} ${walletShort(w.address)} ? Ce qu'elle contient sera retiré du compte (les mouvements restent dans l'historique).`, async () => {
      acc.wallets = (acc.wallets || []).filter(x => x !== w);
      if (acc.wallets.length) await walletSyncAndRender(acc, true);
      else {   // plus aucune adresse : tout ce qui venait de la blockchain est soldé
        walletApply(acc, [], new Date().toISOString().slice(0, 10), { recalc: recalcHolding });
        acc.value = accTotal(acc); refreshMain(); if (S.screen === 'account') renderScreen('account');
      }
      toast('Adresse retirée');
    }, 'Retirer');
  }));
}

// ── Fenêtre « Suivre une adresse » (HTML : #wal-sheet) ──
let walletSheetInitialized = false;
function _walletSheetInit() {
  if (typeof document === 'undefined' || !document.getElementById('wal-sheet') || walletSheetInitialized) return;
  walletSheetInitialized = true;
  const addr = document.getElementById('wal-addr');
  addr.addEventListener('input', () => {
    const c = walletDetectChain(addr.value), sel = document.getElementById('wal-chain');
    if (c) sel.value = c;
    _walletHint();
    document.getElementById('wal-err').textContent = '';
  });
  document.getElementById('wal-chain').addEventListener('change', _walletHint);
  document.getElementById('wal-close').addEventListener('click', () => closeWalletSheet());
  document.getElementById('wal-bg').addEventListener('click', () => closeWalletSheet());
  document.getElementById('wal-submit').addEventListener('click', submitWalletSheet);
  // Adresse ou blockchain changée après la lecture : l'aperçu ne vaut plus
  const reset = () => { if (_walletPreview) { _walletPreview = null; _walletPreviewRender(); } };
  addr.addEventListener('input', reset);
  document.getElementById('wal-chain').addEventListener('change', reset);
  // « ‹ Autre source » : retour au choix de la source (confirmation si une adresse a été saisie)
  document.getElementById('wal-back')?.addEventListener('click', () => {
    const go = () => {
      const c = _walletCreate; if (!c) return;
      const parents = c.parents, replaceId = c.replaceId;
      closeWalletSheet({ keepParents: true });
      if (typeof openLinkedSheet === 'function') openLinkedSheet({ parents, replaceId });
    };
    if (typeof dirtyGuard === 'function' && dirtyGuard(go)) return;
    go();
  });
}
if (typeof registerModal === 'function') registerModal('wal-sheet', closeWalletSheet);
function _walletHint() { document.getElementById('wal-evm-hint')?.classList.toggle('hidden', !walletIsEvm(document.getElementById('wal-chain').value)); }
// openWalletSheet(idDuCompte) : ajouter une adresse à un compte.
// openWalletSheet(null, { name, bank, parents, replaceId }) : créer un compte à partir d'une adresse (choix de la source →
// « Adresse publique »). Deux temps : « Lire l'adresse » montre ce qui a été trouvé (réseau par réseau), puis « Créer le compte ».
// parents : fenêtres masquées le temps de la saisie (fiche de création de compte), rendues à la fermeture sans création.
// replaceId : compte saisi à la main remplacé par ce compte (il passe en observateur une fois le nouveau créé).
interface WalletPreview { acc: AppAccount; chain: string; total: number; byNet: WalletNetValue[]; multi: boolean }
let _walletPreview: WalletPreview | null = null;   // hors sauvegarde : compte lu, en attente de « Créer le compte »
function openWalletSheet(accId: string | null, create?: WalletCreateInput) {
  _walletSheetInit();
  _walletAccId = accId || null;
  _walletCreate = accId ? null : { name: (create && create.name) || '', bank: (create && create.bank) || '', parents: (create && create.parents) || [], replaceId: (create && create.replaceId) || null, back: !!(create && create.back) };
  _walletPreview = null;
  document.getElementById('wal-addr').value = '';
  document.getElementById('wal-chain').value = 'btc';
  document.getElementById('wal-err').textContent = '';
  document.getElementById('wal-name-row').classList.toggle('hidden', !_walletCreate);
  document.getElementById('wal-name').value = _walletCreate ? _walletCreate.name : '';
  document.getElementById('wal-back')?.classList.toggle('hidden', !(_walletCreate && _walletCreate.back));
  _walletPreviewRender();
  _walletHint();
  document.getElementById('wal-bg').classList.add('show');
  document.getElementById('wal-sheet').classList.add('show');
}
function closeWalletSheet(opts?: { keepParents?: boolean }) {
  const parents = (_walletCreate && _walletCreate.parents) || [];
  _walletCreate = null; _walletPreview = null;
  document.getElementById('wal-bg')?.classList.remove('show');
  document.getElementById('wal-sheet')?.classList.remove('show');
  if (!(opts && opts.keepParents)) parents.forEach(el => el.classList.add('show'));   // la fiche de création revient telle quelle
}
// Aperçu : réseaux trouvés et total, puis bouton « Créer le compte · total »
function _walletPreviewRender() {
  const box = document.getElementById('wal-preview'), btn = document.getElementById('wal-submit');
  if (!btn) return;
  btn.disabled = false;
  if (!_walletCreate) { box?.classList.add('hidden'); btn.textContent = 'Ajouter et lire les soldes'; return; }
  const p = _walletPreview;
  if (box) {
    box.classList.toggle('hidden', !p);
    if (p) {
      const usd = (v: number) => typeof maskedNative === 'function' ? maskedNative(v, 'USD') : v.toFixed(2) + ' $';
      const nets = p.byNet || [];
      const evm = walletIsEvm(p.chain);
      box.innerHTML = `<div class="wal-pv-head"><b>${nets.length ? (evm ? `Trouvée sur ${nets.length} réseau${nets.length > 1 ? 'x' : ''}` : 'Soldes lus') : 'Adresse lue : aucun solde pour l\'instant'}</b><b class="t-num">${usd(p.total)}</b></div>`
        + nets.slice(0, 8).map(n => `<div class="wal-pv-row"><span><b>${esc(n.label)}</b><br><span class="t-sm">${esc(n.symbols.slice(0, 4).join(' · '))}</span></span><b class="t-num">${usd(n.usd)}</b></div>`).join('')
        + (evm ? `<div class="t-sm wal-pv-foot">${p.multi ? 'Lue sur une trentaine de réseaux EVM.' : 'Lue sur Ethereum, Arbitrum, Base, Optimism, Polygon et BNB Chain.'} Jetons de moins de 1 $ ignorés.</div>` : '');
    }
  }
  btn.textContent = p ? 'Créer le compte · ' + (S.privacy ? '● ● ●' : typeof fmtNative === 'function' ? fmtNative(p.total, 'USD') : p.total.toFixed(2) + ' $') : 'Lire l\'adresse';
}
async function submitWalletSheet() {
  const btn = document.getElementById('wal-submit'), errEl = document.getElementById('wal-err');
  if (btn.disabled) return;
  if (_walletCreate && _walletPreview) return walletCreateFromPreview();
  // Création : compte provisoire, ajouté à la liste seulement à la confirmation (fermer = aucun compte créé)
  const acc: AppAccount | undefined = _walletCreate
    ? { id: 'acc_' + Date.now().toString(36), name: '', type: WALLET_ACC_TYPE, bank: _walletCreate.bank || 'Portefeuille personnel', currency: 'USD', value: 0, change1d: 0, holdings: [], cashflows: [], observer: false }
    : S.accounts.find(a => a.id === _walletAccId);
  if (!acc) return;
  const address = document.getElementById('wal-addr').value.trim(), chain = document.getElementById('wal-chain').value;
  if (!_walletCreate && !(acc.wallets || []).length && walletManualHoldings(acc)) { errEl.textContent = 'Ce compte contient des positions saisies à la main : créez plutôt un compte dédié à cette adresse.'; return; }
  const err = walletAddressError(address, chain);
  if (err) { errEl.textContent = err; return; }
  const same = (w: WalletAddress) => (w.chain === chain || (walletIsEvm(w.chain) && walletIsEvm(chain))) && walletSameAddress(w.address, address);
  for (const a of S.accounts) if ((a.wallets || []).some(same)) {
    errEl.textContent = a.id === acc.id ? 'Cette adresse est déjà suivie dans ce compte' : `Cette adresse est déjà suivie dans « ${a.name} »`; return;
  }
  const label = btn.textContent;
  btn.disabled = true; btn.textContent = 'Lecture des soldes…';
  acc.wallets = [...(acc.wallets || []), { chain, address }];
  const sheetOpen = () => document.getElementById('wal-sheet')?.classList.contains('show');
  const r = await walletSyncAccount(acc);
  btn.disabled = false; btn.textContent = label;
  if (!sheetOpen()) { if (!_walletCreate) acc.wallets = acc.wallets.filter(w => !(w.chain === chain && w.address === address)); return; }   // fenêtre fermée pendant la lecture : rien n'est ajouté
  if (!r.ok) {   // adresse non lue : on ne l'ajoute pas (l'utilisateur peut réessayer)
    acc.wallets = acc.wallets.slice(0, -1);
    errEl.textContent = 'Lecture impossible : ' + (r.error || 'erreur inconnue');
    return;
  }
  if (_walletCreate) {   // création : on montre d'abord ce qui a été lu
    const total = (r.byNet || []).reduce((t, n) => t + n.usd, 0);
    _walletPreview = { acc, chain, total, byNet: r.byNet || [], multi: !!r.multi };
    _walletPreviewRender();
    return;
  }
  closeWalletSheet();
  refreshMain();
  if (S.screen === 'account') renderScreen('account');
  toast(r.added ? `${r.added} actif${r.added > 1 ? 's' : ''} ajouté${r.added > 1 ? 's' : ''} depuis l'adresse ✓` : 'Adresse ajoutée ✓ (solde nul pour l\'instant)');
}
// Deuxième temps de la création : le compte lu est ajouté (et remplace éventuellement un compte saisi à la main)
function walletCreateFromPreview() {
  const p = _walletPreview, c = _walletCreate; if (!p || !c) return;
  const acc = p.acc;
  acc.name = document.getElementById('wal-name').value.trim() || c.name || 'Portefeuille crypto';
  const old = c.replaceId && S.accounts.find(a => a.id === c.replaceId);
  if (old) { S.accounts.splice(S.accounts.indexOf(old) + 1, 0, acc); old.observer = true; } else S.accounts.push(acc);
  if (typeof saveData === 'function') saveData();
  const hadAccForm = c.parents.some(el => el.id === 'acc-modal-sheet');
  closeWalletSheet({ keepParents: true });
  if (hadAccForm && typeof closeAccModal === 'function') closeAccModal();   // la fiche de création se ferme (le compte existe)
  refreshMain();
  S.accountId = acc.id;
  if (typeof go === 'function') go('account');
  toast(old ? `Compte « ${acc.name} » créé · « ${old.name} » passe en observateur` : `Compte « ${acc.name} » créé ✓`);
  if (old && typeof linkedReplaceHint === 'function') linkedReplaceHint(old);
}

// ── Synchronisation ──
async function walletSyncAndRender(acc: AppAccount, verbose?: boolean) {
  if (_walletBusy) return;
  _walletBusy = true;
  if (S.screen === 'account' && S.accountId === acc.id) { const s = document.getElementById('js-wal-status'); if (s) s.textContent = 'Synchronisation…'; }
  let r;
  try { r = await walletSyncAccount(acc); } finally { _walletBusy = false; }
  refreshMain();
  if (S.screen === 'account') renderScreen('account');
  if (verbose) toast(r.ok ? ('added' in r && (r.added || r.changed || r.removed) ? 'Soldes de la blockchain mis à jour ✓' : 'Soldes inchangés ✓') : '⚠ ' + r.error);
  return r;
}
// Tous les comptes suivis (au rafraîchissement des cours et au démarrage). Renvoie le nombre de comptes en échec.
async function walletSyncAll(onlyStale?: boolean) {
  if (_walletBusy) return 0;
  const accs = S.accounts.filter(a => (a.wallets || []).length && !(onlyStale && a.walletSync && a.walletSync.at && Date.now() - a.walletSync.at < WALLET_STALE_MS));
  if (!accs.length) return 0;
  _walletBusy = true;
  let failed = 0;
  try { for (const a of accs) { const r = await walletSyncAccount(a); if (!r.ok) failed++; } } finally { _walletBusy = false; }
  refreshMain();
  if (S.screen === 'account') renderScreen('account');
  if (failed) toast(`⚠ ${failed > 1 ? failed + ' comptes crypto' : 'Un compte crypto'} non synchronisé${failed > 1 ? 's' : ''} (adresse publique)`);
  return failed;
}

// Le bouton « Actualiser » (fetchLivePrices, js/services/prices.ts) relit aussi les adresses suivies.
// Enveloppe posée ici plutôt que dans prices.ts : aucun conflit avec les autres évolutions qui modifient cette fonction.
if (typeof fetchLivePrices === 'function') {
  const _walletPricesOrig = fetchLivePrices;
  fetchLivePrices = async function () {   // eslint-disable-line no-global-assign
    const r = await _walletPricesOrig();
    await walletSyncAll(false);
    return r;
  };
}
_walletSheetInit();
if (typeof window !== 'undefined' && typeof document !== 'undefined' && window.addEventListener) {
  window.addEventListener('load', () => { setTimeout(() => { if (typeof S !== 'undefined' && S.accounts) walletSyncAll(true); }, 2500); });
}
