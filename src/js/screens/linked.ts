// Comptes liés à un service (E14, E16) : lien discret de la création de compte, fenêtre « Relier le compte »
// (source → identifiants → aperçu → création), pastille de l'écran du compte, lecture seule, « À surveiller »,
// passage en saisie manuelle et remplacement d'un compte saisi à la main.
// Services et synchro : js/services/linked.ts (registre), js/services/etoro.ts… Fenêtre #ls-sheet de mon-patrimoine.html.
// Un compte lié est en lecture seule : ni position, ni mouvement, ni régularisation saisis à la main.
// Dépend, À L'APPEL seulement, de S, esc, toast, go, renderScreen, refreshMain, saveData, timeSince, fetchLivePrices, closeAccModal.

const LINK_ICON = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden="true" style="flex-shrink:0"><path d="M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';

// ── Écran du compte : pastille « eToro · il y a 5 min » (orange en cas d'échec) ──
function linkedChipHTML(acc: AppAccount) {
  const svc = linkedService(acc); if (!svc) return '';
  const s = acc.sync!, err = !!s.error;
  return `<div id="js-linked" class="tap" style="display:inline-flex;align-items:center;gap:6px;margin-top:10px;padding:6px 12px;border-radius:999px;font-size:12px;font-weight:700;cursor:pointer;${err ? 'background:rgba(245,158,11,.15);color:var(--warn,#b45309)' : 'background:var(--card2);color:var(--text2)'}">${LINK_ICON}${esc(svc.label)} · ${esc(s.lastSync ? timeSince(s.lastSync) : 'jamais synchronisé')}${err ? ' · ⚠' : ''}</div>
    ${err ? `<div class="t-sm" style="margin-top:6px;color:var(--loss)">${esc(s.error)}</div>` : ''}`;
}

// Écran du compte lié : saisies manuelles retirées, positions non modifiables
function bindLinkedAccount(el: HTMLElement, acc: AppAccount) {
  const svc = linkedService(acc);
  el.classList.toggle('acc-synced', !!svc);
  if (!svc) return;
  // Ligne « Apport net / Liquidités / Apports » et ligne « Régulariser les liquidités » (les liquidités restent sous le solde)
  ['#js-cf-btn', '#js-ca-btn'].forEach(sel => { const b = el.querySelector(sel); if (b) (b.closest<HTMLElement>('.row.gap8, div[style*="flex-wrap"]') || b).remove(); });
  el.querySelector<HTMLDivElement>('#js-add-hold')?.remove();
  // Pas de relevé : les achats affichés ne seraient que la reconstitution des positions du service
  el.querySelector<HTMLDivElement>('#js-mcnt')?.closest<HTMLDivElement>('.row')?.remove();
  el.querySelector<HTMLDivElement>('#js-moves')?.remove();
  // Capture : le toucher d'une position n'ouvre pas sa fiche (achats / ventes impossibles sur un compte lié)
  el.querySelector<HTMLDivElement>('#js-holds')?.addEventListener('click', e => {
    if (!(e.target as HTMLElement).closest<HTMLDivElement>('.hold-item') || (e.target as HTMLElement).closest<HTMLElement>('.hold-watch-btn')) return;
    e.stopPropagation(); toast(`Position gérée par ${svc.label} (lecture seule)`);
  }, true);
  el.querySelector<HTMLDivElement>('#js-linked')?.addEventListener('click', () => openLinkedSheet({ accId: acc.id }));
}

// ── Fenêtre « Relier le compte » (#ls-sheet) ──
// Création, en trois temps dans la même fenêtre : choix de la source → identifiants (étapes guidées) → aperçu de ce qui a été lu
// → « Créer le compte ». Le compte n'existe qu'à ce dernier geste. L'adresse publique passe par sa propre fenêtre (#wal-sheet).
// Compte existant (accId) : réglages de la connexion (tester, synchroniser, supprimer la clé, passer en saisie manuelle).
// Remplacement (replaceId) : compte saisi à la main remplacé par un compte relié ; l'ancien passe en observateur.
// Une seule fenêtre à la fois : la fiche de création est masquée pendant la liaison et revient telle quelle si on renonce.
// hors sauvegarde : état de la fenêtre (étape, compte lu en attente, fenêtres masquées), perdu à la fermeture
interface LinkedSheetState {
  accId: string | null; svcId: string | null; step: 'pick' | 'key' | 'preview';
  tmp: { acc: AppAccount; keys: LinkedKeys } | null;   // compte lu, en attente de « Créer le compte »
  replaceId: string | null; parents: HTMLElement[]; fieldsFor: string | null;
}
const _lsEmpty = (): LinkedSheetState => ({ accId: null, svcId: null, step: 'pick', tmp: null, replaceId: null, parents: [], fieldsFor: null });
let _ls: LinkedSheetState = _lsEmpty();
const _LS_PARENTS = ['acc-modal-sheet', 'acc-modal-bg'];
const LINKED_LATER = ['Binance', 'Bitpanda', 'Coinbase'];   // affichés « bientôt », sans action

function _lsShow(on: boolean) {
  document.getElementById('ls-bg').classList.toggle('show', on);
  document.getElementById('ls-sheet').classList.toggle('show', on);
}
// Suivi d'adresses crypto disponible ? (js/screens/wallet.ts, lu à l'appel)
const _lsWalletReady = () => typeof openWalletSheet === 'function';
const _lsSvc = (): LinkedService | null => (_ls.svcId && LINKED_SERVICES[_ls.svcId]) || null;
const _lsAcc = (): AppAccount | null => (_ls.accId && S.accounts.find(a => a.id === _ls.accId)) || null;
// Champs d'identification d'un service : les siens, sinon une seule clé (eToro)
const _lsFields = (svc: LinkedService): LinkedField[] => svc.fields || [{ id: 'userKey', label: svc.keyLabel || 'Clé', placeholder: svc.keyPlaceholder || '', type: 'password' }];
function _lsRow(id: string, label: string, sub: string, logo?: string) {
  return `<button type="button" class="ls-svc" data-svc="${esc(id)}"><span class="ls-logo" aria-hidden="true">${esc(logo || label.slice(0, 1))}</span>
    <span class="ls-svc-txt"><b>${esc(label)}</b><span class="t-sm">${esc(sub)}</span></span><span class="ls-chev" aria-hidden="true">›</span></button>`;
}
function _lsPickHTML() {
  const old = _ls.replaceId && S.accounts.find(a => a.id === _ls.replaceId);
  const intro = old
    ? `<div class="ls-note">Un compte relié est réécrit à chaque lecture : les mouvements et prix de revient saisis à la main seraient perdus. « ${esc(old.name)} » n'est donc pas converti : un nouveau compte relié est créé, et « ${esc(old.name)} » passe en <b>observateur</b> (historique gardé, hors du total).</div>`
    : `<div class="t-sm" style="margin-bottom:12px">Le solde et les positions se mettent à jour tout seuls, en lecture seule : rien n'est saisi à la main sur ce compte.</div>`;
  return intro
    + '<div class="ls-sec">Plateformes</div>'
    + Object.entries(LINKED_SERVICES).map(([id, s]) => _lsRow(id, s.label, s.sub, s.logo)).join('')
    + (_lsWalletReady() ? '<div class="ls-sec">Blockchain</div>' + _lsRow('__wallet', 'Adresse publique', 'Bitcoin · Ethereum et tous les réseaux EVM · Solana', '⛓') : '')
    + `<div class="ls-sec">Bientôt</div><div class="ls-later">${LINKED_LATER.map(n => `<span>${esc(n)}</span>`).join('')}</div>`
    + `<button type="button" id="ls-none" class="ls-link">${old ? 'Annuler' : 'Non merci, saisie manuelle'}</button>`;
}
function _lsFieldsRender(svc: LinkedService, acc: AppAccount | null) {
  const keys = acc ? linkedKeys(acc.id) : null;
  const box = document.getElementById('ls-fields');
  box.innerHTML = _lsFields(svc).map(f => {
    const cur = keys && keys[f.id];
    const ph = cur && f.type === 'password' ? 'Actuelle : ' + linkedMask(cur) : cur ? 'Actuelle : ' + linkedMask(cur) : f.placeholder;
    return `<div class="form-field" style="margin-bottom:10px"><label class="form-label" for="ls-f-${esc(f.id)}">${esc(f.label)}</label>
      <input class="form-input ls-input" id="ls-f-${esc(f.id)}" data-field="${esc(f.id)}" type="${f.type === 'password' ? 'password' : 'text'}" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="${esc(ph)}"></div>`;
  }).join('');
  _ls.fieldsFor = svc.label;
}
function _lsRender() {
  const acc = _lsAcc(), svc = _lsSvc(), step = _ls.step;
  document.getElementById('ls-title').textContent = step === 'pick' ? (_ls.replaceId ? 'Remplacer par un compte automatique' : 'Relier le compte') : svc ? svc.label : 'Relier le compte';
  document.getElementById('ls-back').classList.toggle('hidden', !!acc || step === 'pick');
  document.getElementById('ls-back').textContent = step === 'preview' ? '‹ Modifier les clés' : '‹ Autre source';
  const list = document.getElementById('ls-list');
  list.classList.toggle('hidden', step !== 'pick');
  if (step === 'pick') list.innerHTML = _lsPickHTML();
  document.getElementById('ls-key').classList.toggle('hidden', step !== 'key');
  document.getElementById('ls-preview').classList.toggle('hidden', step !== 'preview');
  document.getElementById('ls-err').textContent = '';
  if (step === 'key' && svc) {
    if (_ls.fieldsFor !== svc.label) _lsFieldsRender(svc, acc);
    document.getElementById('ls-steps').innerHTML = (svc.steps || []).map(t => `<li>${t}</li>`).join('');   // texte fixe du service (HTML de l'app)
    document.getElementById('ls-steps').classList.toggle('hidden', !(svc.steps || []).length);
    document.getElementById('ls-transit').innerHTML = svc.privacy || "Votre clé passe par le proxy des cours de l'application, qui la transmet au service sans la garder. Elle reste enregistrée sur cet appareil uniquement.";
    document.getElementById('ls-status').innerHTML = acc
      ? `Lecture seule · dernière synchro : <b>${esc(acc.sync?.lastSync ? timeSince(acc.sync.lastSync) : 'jamais')}</b>${acc.sync?.error ? `<div style="color:var(--loss);margin-top:4px">${esc(acc.sync.error)}</div>` : ''}`
      : '';
    document.getElementById('ls-status').classList.toggle('hidden', !acc);
    document.getElementById('ls-ok').textContent = acc ? 'Tester et enregistrer' : 'Tester la connexion';
    (['ls-sync', 'ls-unlink'] as const).forEach(id => document.getElementById(id).classList.toggle('hidden', !acc));
    document.getElementById('ls-del').classList.toggle('hidden', !(acc && linkedKeys(acc.id)));
  }
  if (step === 'preview') _lsPreviewRender();
}
// Aperçu : total, positions lues (les plus grosses d'abord), liquidités, nom du compte
function _lsPreviewRender() {
  const t = _ls.tmp; if (!t) return;
  const a = t.acc, hs = (a.holdings || []).filter(h => (h.quantity || 0) > 1e-12).sort((x, y) => (y.valueRef || 0) - (x.valueRef || 0));
  const cash: Record<string, number> = (a.cashAdjust || [])[0]?.balances || {};
  const lines = hs.slice(0, 8).map(h => `<div class="ls-pv-row"><span><b>${esc(h.name)}</b><br><span class="t-sm">${esc(String(+(+h.quantity).toFixed(8)).replace('.', ','))} ${esc(h.ticker)}</span></span><b class="t-num">${masked(h.valueRef || 0)}</b></div>`)
    .concat(Object.entries(cash).filter(([, v]) => Math.abs(v) >= 0.01).map(([c, v]) => `<div class="ls-pv-row"><span><b>Liquidités</b><br><span class="t-sm">${esc(c)}</span></span><b class="t-num">${maskedNative(v, c)}</b></div>`));
  const more = hs.length > 8 ? `<div class="t-sm" style="padding-top:8px">et ${hs.length - 8} autre${hs.length - 8 > 1 ? 's' : ''} position${hs.length - 8 > 1 ? 's' : ''}</div>` : '';
  document.getElementById('ls-pv-total').innerHTML = masked(a.value || 0);
  document.getElementById('ls-pv-sub').textContent = `${hs.length} position${hs.length > 1 ? 's' : ''}${Object.keys(cash).length ? ' et des liquidités' : ''} · lu chez ${_lsSvc()?.label || ''}`;
  document.getElementById('ls-pv-list').innerHTML = (lines.join('') || '<div class="t-sm" style="padding:8px 0">Compte vide pour l\'instant : il se remplira tout seul.</div>') + more;
  document.getElementById('ls-pv-warn').textContent = a.sync?.warning || '';
  const name = document.getElementById('ls-name');
  if (!name.value) name.value = a.name;
}

// Ouvre la fenêtre : création (depuis la fiche « Ajouter un compte »), remplacement, ou réglages d'un compte relié
interface LinkedSheetOpen { accId?: string | null; svcId?: string | null; parents?: HTMLElement[] | null; replaceId?: string | null }
function openLinkedSheet({ accId = null, svcId = null, parents = null, replaceId = null }: LinkedSheetOpen = {}) {
  const acc = (accId && S.accounts.find(a => a.id === accId)) || null;
  _ls = { accId: acc ? acc.id : null, svcId: acc ? acc.sync?.provider || null : svcId, step: acc || svcId ? 'key' : 'pick', tmp: null, replaceId: acc ? null : replaceId, parents: [], fieldsFor: null };
  if (!acc) {
    _ls.parents = parents || _LS_PARENTS.map(id => document.getElementById(id)).filter((el): el is HTMLElement => !!el && el.classList.contains('show'));
    _ls.parents.forEach(el => el.classList.remove('show'));
  }
  document.getElementById('ls-name').value = '';
  _lsRender();
  const sheet = document.getElementById('ls-sheet'); if (sheet) sheet.scrollTop = 0;
  _lsShow(true);
  if (typeof dgClean === 'function') dgClean(sheet);
}
// Fermer sans créer : la fiche de création revient (opts.keepParents : ne pas la rendre, le compte vient d'être créé)
function closeLinkedSheet(opts?: { keepParents?: boolean }) {
  _lsShow(false);
  if (!(opts && opts.keepParents)) _ls.parents.forEach(el => el.classList.add('show'));
  _ls = _lsEmpty();
}
// Valeurs du formulaire de création masqué (nom, type, établissement), ou du compte remplacé
function _lsDraftAccount(svc: LinkedService): AppAccount {
  const old = _ls.replaceId && S.accounts.find(a => a.id === _ls.replaceId);
  const val = (id: string) => ((document.getElementById(id) as HTMLInputElement | HTMLSelectElement | null)?.value || '').trim();
  const fromForm = _ls.parents.some(el => el.id === 'acc-modal-sheet');
  return {
    id: 'acc_' + Date.now().toString(36), name: old ? old.name + ' (auto)' : (fromForm && val('acc-name')) || svc.label,
    type: old ? old.type : svc.accType || (fromForm && val('acc-type')) || 'Crypto / Exchange',   // plateforme crypto : type imposé
    bank: old ? (old.bank || svc.bank) : (fromForm && val('acc-bank')) || svc.bank,
    currency: svc.currency, value: 0, change1d: 0, holdings: [], cashflows: [], observer: false, sync: { provider: _ls.svcId || '' },
  };
}
// « Tester la connexion » (création) ou « Tester et enregistrer » (compte relié)
async function submitLinkedSheet() {
  const svc = _lsSvc(); if (!svc) return;
  const acc = _lsAcc(), errEl = document.getElementById('ls-err'), btn = document.getElementById('ls-ok');
  if (btn.disabled) return;
  const cur = acc ? linkedKeys(acc.id) || {} : {};
  const values: Record<string, string> = {};
  document.getElementById('ls-fields').querySelectorAll<HTMLInputElement>('[data-field]').forEach(i => { const f = i.dataset.field || ''; values[f] = i.value.trim() || cur[f] || ''; });
  const keys = svc.fields ? svc.keysFrom(values) : svc.keysFrom(values.userKey);
  const problem = (svc.keysProblem && svc.keysProblem(keys)) || (!svc.keysReady(keys) ? `${_lsFields(svc)[0].label} : collez-la avant de tester` : '');
  if (problem) { errEl.textContent = problem; return; }
  const label = btn.textContent;
  btn.disabled = true; btn.textContent = `Connexion à ${svc.label}…`; errEl.textContent = '';
  const target = acc || _lsDraftAccount(svc);
  try {
    const ok = await svc.sync(target, { keys, quiet: true });
    if (!document.getElementById('ls-sheet').classList.contains('show') || _lsSvc() !== svc) return;   // fenêtre fermée ou autre service entre-temps : rien
    if (!ok) { errEl.textContent = target.sync?.error || 'Connexion impossible'; return; }
    if (acc) {
      linkedKeysSave(acc.id, keys);
      closeLinkedSheet(); refreshMain(); renderScreen('account');
      toast(`${svc.label} : connexion vérifiée ✓`);
      return;
    }
    _ls.tmp = { acc: target, keys };
    _ls.step = 'preview';
    _lsRender();
  } finally { btn.disabled = false; btn.textContent = label; }
}
// « Créer le compte » : le compte lu rejoint la liste (après le compte remplacé, qui passe en observateur)
function linkedCreateFromPreview() {
  const t = _ls.tmp, svc = _lsSvc(); if (!t || !svc) return;
  const acc = t.acc;
  acc.name = document.getElementById('ls-name').value.trim() || acc.name;
  const old = _ls.replaceId && S.accounts.find(a => a.id === _ls.replaceId);
  if (old) { S.accounts.splice(S.accounts.indexOf(old) + 1, 0, acc); old.observer = true; } else S.accounts.push(acc);
  linkedKeysSave(acc.id, t.keys);
  saveData();
  const hadAccForm = _ls.parents.some(el => el.id === 'acc-modal-sheet');
  closeLinkedSheet({ keepParents: true });
  if (hadAccForm && typeof closeAccModal === 'function') closeAccModal();
  refreshMain();
  S.accountId = acc.id; go('account');
  toast(old ? `Compte « ${acc.name} » créé · « ${old.name} » passe en observateur` : `Compte « ${acc.name} » relié à ${svc.label} ✓`);
  if (old) linkedReplaceHint(old);
}
// Après un remplacement : DCA qui alimentent encore l'ancien compte
function linkedReplaceHint(old: AppAccount) {
  const n = ((S.dca && S.dca.programs) || []).filter(p => (p.lines || []).some(l => l.accId === old.id)).length;
  if (n) setTimeout(() => toast(`${n} DCA alimente${n > 1 ? 'nt' : ''} encore « ${old.name} » : pensez à le${n > 1 ? 's' : ''} modifier`), 2600);
}

// ── Passer en saisie manuelle (compte relié ou suivi par adresse) ──
// Les positions restent avec leur historique (achats reconstitués, prix de revient du service s'il le donne, sinon cours
// de la lecture), plus rien n'est synchronisé, la clé est effacée de l'appareil. Fonction pure sur acc (+ clés).
function linkedDetach(acc: AppAccount) {
  if (acc.sync) { linkedKeysDelete(acc.id); delete acc.sync; }
  if (acc.wallets) { delete acc.wallets; delete acc.walletSync; }
  (acc.holdings || []).forEach(h => { delete h.sync; delete h.linkKey; delete h.wallet; });
  return acc;
}
const linkedIsAuto = (acc: AppAccount | null | undefined) => !!(acc && (acc.sync || (acc.wallets || []).length));
function linkedDetachConfirm(acc: AppAccount | null) {
  if (!acc) return;
  const src = linkedService(acc)?.label || 'la blockchain';
  const n = (acc.holdings || []).filter(h => (h.quantity || 0) > 1e-12).length;
  openConfirm(`Passer « ${acc.name} » en saisie manuelle ? Les ${n} position${n > 1 ? 's' : ''} restent avec leur historique. ${src.charAt(0).toUpperCase() + src.slice(1)} ne mettra plus le compte à jour${acc.sync ? ' et la clé est effacée de cet appareil' : ''}.`, () => {
    linkedDetach(acc); saveData(); refreshMain();
    if (S.screen === 'account' && S.accountId === acc.id) renderScreen('account');
    toast(`« ${acc.name} » est maintenant en saisie manuelle`);
  }, 'Passer en saisie manuelle');
}

// Menu ⋯ d'un compte (js/modals/account.ts, sous garde) : « Passer en saisie manuelle » ou « Remplacer par un compte automatique »
function linkedMenuSync(acc: AppAccount | null | undefined) {
  const item = document.getElementById('acc-action-auto'); if (!item) return;
  const auto = linkedIsAuto(acc);
  const lbl = item.querySelector('[data-label]'), sub = item.querySelector('[data-sub]');
  if (lbl) lbl.textContent = auto ? 'Passer en saisie manuelle' : 'Remplacer par un compte automatique';
  if (sub) sub.textContent = auto ? 'Gardez les positions, coupez la mise à jour automatique' : 'Plateforme (eToro, Kraken) ou adresse publique';
}
document.getElementById('acc-action-auto')?.addEventListener('click', () => {
  const id = typeof _menuAccId !== 'undefined' ? _menuAccId : null;
  const acc = S.accounts.find(a => a.id === id); if (!acc) return;
  if (typeof closeAccMenu === 'function') closeAccMenu();
  if (linkedIsAuto(acc)) linkedDetachConfirm(acc);
  else openLinkedSheet({ replaceId: acc.id, parents: [] });
});

// ── Écouteurs de la fenêtre ──
document.getElementById('ls-list').addEventListener('click', e => {
  const target = e.target as HTMLElement;
  if (target.closest('#ls-none')) { closeLinkedSheet(); return; }
  const row = target.closest<HTMLElement>('[data-svc]'); if (!row) return;
  const id = row.dataset.svc || '';
  if (id === '__wallet') {   // adresse publique : sa fenêtre prend le relais (et rend la fiche de création si on renonce)
    const fromForm = _ls.parents.some(el => el.id === 'acc-modal-sheet');
    const old = _ls.replaceId && S.accounts.find(a => a.id === _ls.replaceId);
    const create = { name: old ? old.name + ' (auto)' : fromForm ? (document.getElementById('acc-name')?.value.trim() || '') : '',
      bank: old ? old.bank : fromForm ? (document.getElementById('acc-bank')?.value.trim() || '') : '', parents: _ls.parents, replaceId: _ls.replaceId, back: true };
    closeLinkedSheet({ keepParents: true });
    openWalletSheet(null, create);
    return;
  }
  _ls.svcId = id; _ls.step = 'key'; _lsRender();
  setTimeout(() => document.getElementById('ls-fields').querySelector('input')?.focus(), 50);
});
// « ‹ Autre source » (confirmation si des clés ont été saisies) ; « ‹ Modifier les clés » depuis l'aperçu
document.getElementById('ls-back').addEventListener('click', () => {
  if (_ls.step === 'preview') { _ls.step = 'key'; _ls.tmp = null; _lsRender(); return; }
  const back = () => {
    _ls.svcId = null; _ls.step = 'pick'; _ls.fieldsFor = null; _lsRender();
    if (typeof dgClean === 'function') dgClean(document.getElementById('ls-sheet'));
  };
  if (typeof dirtyGuard === 'function' && dirtyGuard(back)) return;
  back();
});
document.getElementById('ls-fields').addEventListener('keydown', e => { if (e.key === 'Enter') submitLinkedSheet(); });
document.getElementById('ls-fields').addEventListener('input', () => { document.getElementById('ls-err').textContent = ''; });
document.getElementById('ls-ok').addEventListener('click', () => { submitLinkedSheet(); });
document.getElementById('ls-create').addEventListener('click', linkedCreateFromPreview);
document.getElementById('ls-bg').addEventListener('click', () => closeLinkedSheet());
document.getElementById('ls-close').addEventListener('click', () => closeLinkedSheet());
// Synchroniser : même chemin que le bouton rafraîchir (cours + comptes liés : fetchLivePrices)
document.getElementById('ls-sync').addEventListener('click', async () => { closeLinkedSheet(); await fetchLivePrices(); renderScreen('account'); });
// Supprimer la clé : confirmation d'abord (aucune donnée saisie ne disparaît sans question, 16/12/2026)
document.getElementById('ls-del').addEventListener('click', () => {
  const acc = _lsAcc(); if (!acc) return;
  closeLinkedSheet();
  openConfirm(`Supprimer la clé de « ${acc.name} » de cet appareil ? Le compte ne sera plus mis à jour tant que vous ne l'aurez pas saisie à nouveau.`, () => {
    linkedKeysDelete(acc.id);
    acc.sync!.error = 'Clé supprimée de cet appareil : le compte n\'est plus mis à jour'; saveData();
    renderScreen('account');
    toast('Clé supprimée de cet appareil');
  }, 'Supprimer la clé');
});
document.getElementById('ls-unlink').addEventListener('click', () => { const acc = _lsAcc(); closeLinkedSheet(); linkedDetachConfirm(acc); });
registerModal('ls-sheet', closeLinkedSheet);

// ── Fiche « Ajouter un compte » (js/modals/account.ts) : lien discret sous le bouton ──
// Masqué quand la fiche prépare un compte pour un import (brouillon) : relier n'a de sens qu'à une vraie création.
function linkedAccReset() {
  document.getElementById('acc-link-api')?.classList.toggle('hidden', typeof _accDraft !== 'undefined' && !!_accDraft);
}
document.getElementById('acc-link-api').addEventListener('click', () => openLinkedSheet());

// Accueil « À surveiller » (sous garde) : synchro en échec ou de plus de 24 h
if (typeof HOME_WATCH !== 'undefined') HOME_WATCH.linked = () => S.accounts
  .filter(a => linkedService(a) && (a.sync!.error || !a.sync!.lastSync || Date.now() - a.sync!.lastSync > 24 * 3600 * 1000))
  .map(a => ({ level: 'alert', go: 'account', accountId: a.id, text: `« ${a.name} » non mis à jour par ${linkedService(a)!.label}`, sub: esc(a.sync!.error || 'Dernière synchro de plus de 24 h') }));
