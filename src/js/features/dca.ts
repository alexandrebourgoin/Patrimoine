// DCA & objectifs : stockage, écrans (liste, détail), formulaires (DCA, « C'est fait », objectif). La projection du patrimoine
// (hypothèses enregistrées avec les données DCA) est affichée dans l'écran Analyse : renderDcaProjectionNow() + bindDcaProjection().
// Calculs et validations : js/features/dca-calc.ts (purs, testés seuls) ; résolution des ISIN : js/features/dca-isin.ts.
// Dépend, À L'APPEL seulement, de S, masked, toast, recalcHolding, accTotal, refreshMain… (mon-patrimoine.ts).
//
// Données (v2) : S.dca = { v:2, programs:[…], goals:[{id,name,target,date,start,rate}], projection?:{rl,rr} } (DCA : voir dca-calc.ts).
// Plusieurs DCA en parallèle, chacun avec sa fréquence ; chaque ligne vise un titre ET un compte. « C'est fait » ajoute les achats
// réels aux positions du compte (et, au choix, l'apport correspondant) ; « Sauter » marque l'échéance sans achat.

// Un slot par mode (comme les comptes) : le DCA démo ne se mélange pas au DCA réel.
type DcaDraftLine = DcaSecurity & { accId: string; v: number; q?: string };
// Frais d'un mouvement, dans la devise de règlement (même déclaration dans js/features/fees.ts)
interface AppTransaction { fee?: number }
interface DcaDraft {
  id?: string; name: string; freq: DcaFrequency; day: number; from: string;
  mode: 'amt' | 'pct'; budget: number; lines: DcaDraftLine[];
  fees?: DcaFees;
}
interface DcaDue { p: DcaProgram; d: string[] }
interface DcaDoneDraft {
  id: string; date: string; left: number; openedAt: number; used?: boolean; deposit?: boolean;
  rows: (DcaBuy & { name?: string; crypto: boolean; planned: number; feeTouched?: boolean })[];
  exec?: string;   // date d'exécution saisie (par défaut : date de l'échéance)
}
interface DcaSuggestion extends DcaSecurity { src: string; place?: string }
interface DcaSearchRow extends HTMLElement { _dcaList?: DcaSuggestion[] }

const STORE_DCA_DEMO = 'patrimoine-dca-demo';
const STORE_DCA_REAL = 'patrimoine-dca-real';
const STORE_DCA_LEGACY = 'patrimoine-dca'; // v1.11.97 : slot unique → migré vers le mode courant
const dcaKey = () => S.isDemo ? STORE_DCA_DEMO : STORE_DCA_REAL;

// Données illisibles ou invalides : message affiché sur l'écran, et ENREGISTREMENT BLOQUÉ (on n'écrase jamais des données qu'on
// n'a pas pu lire par une liste vide). Une donnée absente est simplement vide. Effacer le DCA : Réglages → Réinitialiser les données.
let _dcaLoadError = '';
function dcaLoadError() { return _dcaLoadError; }
const _dcaEmpty = (): DcaState => ({ v: 2, programs: [], goals: [] });

// Charge le slot du mode courant (à rappeler après chaque bascule démo ↔ réel). L'ancien format (plan unique) est validé puis
// migré en mémoire (dcaMigrate) ; il est réécrit en v2 à la prochaine modification.
function loadDca() {
  S.dca = _dcaEmpty();
  _dcaLoadError = '';
  try {
    const legacy = localStorage.getItem(STORE_DCA_LEGACY);
    if (legacy) {                       // migration unique, vers le mode actif au moment du chargement
      if (!localStorage.getItem(dcaKey())) localStorage.setItem(dcaKey(), legacy);
      localStorage.removeItem(STORE_DCA_LEGACY);
    }
    const raw = localStorage.getItem(dcaKey());
    if (raw === null || raw === undefined) return;
    let d;
    try { d = JSON.parse(raw); } catch (e) { _dcaLoadError = 'JSON invalide'; return; }
    if (d && typeof d === 'object' && !Array.isArray(d) && d.v !== 2) {
      const v1err = dcaV1DataError(d);
      if (v1err) { _dcaLoadError = v1err; return; }
      d = dcaMigrate(d, _dcaToday());
      // Migration écrite AUSSITÔT (retour d'Alexandre #48) : sinon elle était refaite à chaque ouverture avec
      // trackFrom = « demain », et aucune échéance n'apparaissait tant que le DCA n'était pas modifié.
      if (!dcaDataError(d)) { try { localStorage.setItem(dcaKey(), JSON.stringify(d)); } catch (e) { /* reste en mémoire, écrit au prochain enregistrement */ } }
    }
    const err = dcaDataError(d);
    if (err) { _dcaLoadError = err; return; }
    // Un arrêt entre les deux écritures ne valide l'échéance que si les achats
    // et leur identifiant ont été écrits ensemble dans le portefeuille actif.
    if (d?.pendingPurchase != null) {
      const { token, programId, date, result } = d.pendingPurchase;
      const program = d.programs?.find((program: DcaProgram) => program.id === programId);
      if (!program || typeof token !== 'string' || !token || !dcaValidYmd(date) || result?.status !== 'done' || !Array.isArray(result.buys)) {
        _dcaLoadError = 'Validation d’échéance illisible'; return;
      }
      if (token === S.lastDcaBooking) program.done = { ...program.done, [date]: result };
    }
    if (d) S.dca = { v: 2, programs: d.programs || [], goals: d.goals || [], ...(d.projection ? { projection: dcaProjectionSettings(d.projection) } : {}) };
  } catch (e) { _dcaLoadError = (e as Error | null)?.message || 'lecture impossible'; }
}
// Écrit le slot du mode courant. Renvoie false (et prévient) si les données lues étaient illisibles ou si l'écriture échoue (quota plein).
function saveDca() {
  if (_dcaLoadError) { toast('Enregistrement impossible : données des investissements programmés illisibles (' + _dcaLoadError + ')'); return false; }
  try { localStorage.setItem(dcaKey(), JSON.stringify(S.dca)); return true; }
  catch (e) { toast('Enregistrement impossible : ' + ((e && (e as Error).message) || 'erreur')); return false; }
}
// Modification transactionnelle : applique `mutate`, enregistre, et RESTAURE l'état précédent si l'enregistrement échoue
// (jamais de DCA ou d'objectif affiché mais perdu au rechargement). Renvoie true si tout est enregistré.
function dcaCommit(mutate: () => void) {
  if (_dcaLoadError) { saveDca(); return false; }   // prévient sans toucher à rien
  const snap = JSON.stringify(S.dca);
  mutate();
  if (saveDca()) return true;
  S.dca = JSON.parse(snap);
  return false;
}

const _dcaToday = () => dcaYmd(new Date());
function _fmtDate(s: string) { return dcaParseYmd(s).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }); }
function _fmtDay(s: string) { return dcaParseYmd(s).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' }); }
function _numIn(v: unknown) { return parseFloat(String(v).replace(/\s/g, '').replace(',', '.')); }
const _dcaProg = (id: string) => S.dca.programs.find(p => p.id === id);
const _dcaAccName = (id: string) => { const a = S.accounts.find(x => x.id === id); return a ? a.name : 'compte à choisir'; };

// Accueil « À surveiller » : échéances à valider (en retard : alerte), puis prochain investissement dans les 7 jours
HOME_WATCH.dca = () => {
  if (!S.dca || !S.dca.programs.length) return [];
  const today = _dcaToday(), out: HomeWatchItem[] = [];
  for (const p of S.dca.programs) {
    if (dcaStatus(p, today) === 'ended') continue;
    const pend = dcaPending(p, today);
    if (pend.length) out.push({ level: pend[0] < today ? 'alert' : 'soon', when: pend[0], go: 'dca',
      text: `Investissement programmé « ${p.name} » : ${pend.length > 1 ? pend.length + ' échéances' : 'échéance'} à valider`, sub: masked(dcaProgramAmount(p)) + ' par échéance' });
    else {
      const next = dcaStatus(p, today) === 'active' ? dcaNext(p, today) : null;
      if (next && next <= _hwAddDays(today, 7)) out.push({ level: 'info', when: next, go: 'dca', text: `Investissement programmé « ${p.name} » le ${fmtDate(next)}`, sub: masked(dcaProgramAmount(p)) });
    }
  }
  return out;
};

// Cours d'un titre dans la devise de l'appli (estimation du nombre de parts)
function dcaPriceRef(ticker: string) {
  for (const a of S.accounts) for (const h of a.holdings) if (h.ticker === ticker && h.currentPrice) return toRefCcy(h.currentPrice, h.currency || 'EUR');
  const w = S.watchlist.find(w => w.ticker === ticker);
  return w && w.price ? toRefCcy(w.price, w.currency || 'EUR') : null;
}
// Cours et devise de cotation d'une ligne pour « C'est fait » : position du compte visé, sinon toute position du titre,
// sinon favoris, sinon cours relevé au choix du titre ; { price, currency } (price null si inconnu)
function _dcaLineQuote(l: DcaLine) {
  const acc = S.accounts.find(a => a.id === l.accId);
  const own = acc && acc.holdings.find(h => h.ticker === l.ticker && h.currentPrice);
  const any = own || S.accounts.flatMap(a => a.holdings).find(h => h.ticker === l.ticker && h.currentPrice);
  if (any) return { price: any.currentPrice, currency: any.currency || 'EUR' };
  const w = S.watchlist.find(x => x.ticker === l.ticker && x.price);
  if (w) return { price: w.price, currency: w.currency || 'EUR' };
  return { price: (l.price ?? 0) > 0 ? l.price : null, currency: l.currency || (acc && acc.currency) || 'EUR' };
}

// Comptes qui peuvent recevoir ce titre : comptes d'investissement (bourse, crypto, assurance-vie, retraite), ni observés ni
// synchronisés, et règles du compte (crypto, PEA…). Un pays encore inconnu n'écarte pas le PEA : il sera demandé au besoin.
// (lu à l'appel : js/features/account-rules.ts est chargé APRÈS ce fichier)
function dcaLineAccounts(line: DcaSecurity) {
  const types = ACCOUNT_TYPE_GROUPS.filter(g => g.tone !== 'livret' && g.tone !== 'courant').flatMap(g => g.types);
  // exclus : observés, synchronisés par un service (a.sync) ou par une adresse crypto (a.wallets : la blockchain corrigerait l'achat)
  return S.accounts.filter(a => types.includes(a.type) && !a.observer && !a.sync && !(a.wallets || []).length).filter(a => {
    if (!line || !line.type) return true;
    const err = assetTypeError(a, line.type, line.country);
    return !err || err.startsWith('PEA : indiquez le pays');
  });
}
// Compte proposé : celui où le titre est déjà détenu, sinon le compte consulté, sinon le premier compatible
function dcaDefaultAccount(line: DcaSecurity) {
  const ok = dcaLineAccounts(line);
  const holder = ok.find(a => a.holdings.some(h => h.ticker === line.ticker));
  return (holder || ok.find(a => a.id === S.accountId) || ok[0])?.id || '';
}

// ═══════════════════════════════════════════════
// ÉCRANS : liste des DCA, détail d'un DCA
// ═══════════════════════════════════════════════
let _dcaView: string | null = null;   // identifiant du DCA affiché en détail (null : liste)
const _dcaBanner = () => _dcaLoadError
  ? `<div class="oa-banner err" style="margin:10px 20px">Données des investissements programmés illisibles : ${esc(_dcaLoadError)}. Rien n'est modifié ni supprimé ; l'enregistrement est bloqué tant que ces données ne sont pas corrigées (Réglages → Réinitialiser les données les efface).</div>`
  : '';
const _dcaSec = (t: string, extra = '') => `<div class="t-section px" style="padding:20px 20px 8px;display:flex;align-items:center;justify-content:space-between">${t}${extra}</div>`;
const _dcaPct = (n: number) => (Math.round(n * 10) / 10).toString().replace('.', ',');

// Échéances à valider, la plus ancienne d'abord → [{ p, d }] (d : dates en attente). Aussi affichées dans Ordres (js/screens/orders.ts).
function dcaDueList(progs: DcaProgram[], today: string) {
  return (progs || []).filter(x => dcaStatus(x, today) !== 'ended').map(x => ({ p: x, d: dcaPending(x, today) })).filter(x => x.d.length)
    .sort((a, b) => a.d[0] < b.d[0] ? -1 : 1);
}
// Nombre de DCA ayant au moins une échéance à valider (pastille d'Ordres)
function dcaDueCount() { return S.dca ? dcaDueList(S.dca.programs, _dcaToday()).length : 0; }
// Carte d'une échéance à valider ; « C'est fait » (data-done) ouvre la validation (openDcaDone)
function dcaDueCardHTML({ p: x, d }: DcaDue, today: string) {
  return `<div class="dca-due">
    <div class="flex1"><div class="dca-due-t">${d[0] === today ? 'Échéance du jour' : 'Échéance du ' + _fmtDay(d[0])} : ${esc(x.name)}</div>
      <div class="t-sm">${masked(dcaProgramAmount(x))} · ${x.lines.length} titre${x.lines.length > 1 ? 's' : ''}${d.length > 1 ? ` · ${d.length - 1} autre${d.length > 2 ? 's' : ''} ensuite` : ''}</div></div>
    <button class="dca-done-btn" data-done="${esc(x.id)}">C'est fait</button></div>`;
}

function renderDca() {
  const p = _dcaView && _dcaProg(_dcaView);
  if (p) return renderDcaDetail(p);
  _dcaView = null;
  const today = _dcaToday(), progs = S.dca.programs;
  const header = `${moduleBarHTML('dca', "Investir la même somme à date fixe, quel que soit le cours (on dit aussi DCA)")}${_dcaBanner()}`;
  const monthly = dcaMonthlyTotal(progs, today);
  const invested = progs.reduce((s, x) => s + dcaTotals(x).invested, 0);
  const pending = dcaDueList(progs, today);
  const card = (x: DcaProgram) => {
    const st = dcaStatus(x, today), pend = dcaPending(x, today), next = st === 'active' ? dcaNext(x, today) : null;
    const accs = [...new Set(x.lines.map(l => l.accId))].map(_dcaAccName);
    const when = pend.length ? `<div class="dca-when due">${pend.length > 1 ? pend.length + ' échéances à valider' : (pend[0] === today ? "À faire aujourd'hui" : 'À valider · ' + _fmtDay(pend[0]))}</div>`
      : st === 'ended' ? `<div class="dca-when">Terminé le ${_fmtDate(x.until!)}</div>`
      : st === 'paused' ? '<div class="dca-when">En pause</div>'
      : `<div class="dca-when">${next ? 'Prochaine : ' + _fmtDay(next) : 'Aucune échéance prévue'}</div>`;
    return `<div class="dca-card tap" data-dca="${esc(x.id)}">
      <div class="dca-card-top"><div class="dca-card-name">${esc(x.name)}</div><div class="dca-card-amt">${masked(dcaProgramAmount(x))}</div></div>
      <div class="dca-card-meta"><span class="dca-freq">${esc(dcaFreqLabel(x))}</span><span class="t-sm">${x.lines.length} titre${x.lines.length > 1 ? 's' : ''} · ${esc(accs.join(', '))}</span></div>
      ${when}</div>`;
  };
  const group = (title: string, list: DcaProgram[]) => list.length ? _dcaSec(`${title} · ${list.length}`) + `<div class="dca-cards">${list.map(card).join('')}</div>` : '';
  const active = progs.filter(x => dcaStatus(x, today) === 'active'), paused = progs.filter(x => dcaStatus(x, today) === 'paused'), ended = progs.filter(x => dcaStatus(x, today) === 'ended');
  const empty = !progs.length ? `<div style="text-align:center;padding:40px 20px 10px;color:var(--text2)">
      <div style="font-size:15px;font-weight:600;color:var(--text)">Aucun investissement programmé</div>
      <div class="t-sm" style="margin:6px 0 0">Programmez un investissement régulier : titres, comptes, montant et fréquence.</div></div>` : '';
  return header + `
  <div class="px" style="margin-top:12px;display:flex;justify-content:flex-end"><button class="oa-add" id="js-dca-new">+ Nouvel investissement programmé</button></div>
  ${progs.length ? `<div class="dca-sum">
    <div><div class="dca-sum-k">Par mois (équivalent)</div><div class="dca-sum-v">${masked(monthly)}</div></div>
    <div><div class="dca-sum-k">Investi via ces programmes</div><div class="dca-sum-v">${masked(invested)}</div></div></div>` : ''}
  ${pending.map(x => dcaDueCardHTML(x, today)).join('')}
  ${empty}
  ${group('En cours', active)}${group('En pause', paused)}${group('Terminés', ended)}
  <div class="tap px" data-go-synth="1" style="margin-top:16px;color:var(--accent);font-size:13px;font-weight:700;cursor:pointer">Où mènent mes investissements programmés ? Projection et objectifs dans Synthèse →</div>
  <div class="t-sm px" style="padding:14px 20px 30px">« C'est fait » ajoute les achats réels aux positions des comptes. Les données sont stockées sur cet appareil.</div>`;
}

function renderDcaDetail(p: DcaProgram) {
  const today = _dcaToday(), st = dcaStatus(p, today), pend = dcaPending(p, today), next = st === 'active' ? dcaNext(p, today) : null;
  const total = dcaProgramAmount(p), t = dcaTotals(p);
  const noAcc = p.lines.some(l => !S.accounts.some(a => a.id === l.accId));
  const lines = p.lines.map(l => {
    const px = dcaPriceRef(l.ticker);
    return `<div class="s-item" style="cursor:default">
      <div class="flex1 col gap4" style="min-width:0"><div class="s-name">${esc(l.name || l.ticker)}</div>
        <div class="s-sub">${esc(l.ticker)} · ${esc(_dcaAccName(l.accId))}${px ? ` · ≈ ${(l.amount / px).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} part(s)` : ''}</div></div>
      <div style="text-align:right"><div style="font-weight:800">${masked(l.amount)}</div><div class="t-sm">${_dcaPct(total ? l.amount / total * 100 : 0)} %</div></div>
    </div>`;
  }).join('');
  const hist = Object.entries(p.done || {}).sort((a, b) => a[0] < b[0] ? 1 : -1).slice(0, 24).map(([d, x]) => `<div class="s-item${x.status === 'skipped' ? ' tap' : ''}" ${x.status === 'skipped' ? `data-undo="${d}"` : ''} style="cursor:${x.status === 'skipped' ? 'pointer' : 'default'}">
      <span class="dca-dot ${x.status}"></span>
      <div class="flex1 s-name" style="font-size:13px${x.status === 'skipped' ? ';color:var(--text2)' : ''}">${_fmtDate(d)} · ${x.status === 'done' ? 'fait' : 'sautée'}</div>
      <div style="font-size:13px;font-weight:700">${x.status === 'done' ? masked(x.amount!) : '—'}</div></div>`).join('');
  const due = pend[0] || next;
  return `${backBarHTML('Investissements programmés')}${_dcaBanner()}
  <div class="px" style="margin-top:6px;display:flex;align-items:flex-start;gap:10px">
    <div class="flex1"><div style="font-size:22px;font-weight:800;letter-spacing:-.4px">${esc(p.name)}</div>
      <div class="t-sm" style="margin-top:2px">${esc(dcaFreqLabel(p))} · depuis le ${_fmtDate(p.from)}${st === 'paused' ? ' · en pause' : ''}${st === 'ended' ? ` · terminé le ${_fmtDate(p.until!)}` : ''}</div></div>
    <button class="oa-act" id="js-dca-edit" style="flex:0 0 auto;padding:0 14px">Modifier</button>
  </div>
  ${noAcc ? `<div class="oa-banner" style="margin:12px 20px 0">Choisissez le compte de chaque titre (Modifier) pour pouvoir valider les échéances.</div>` : ''}
  ${due ? `<div class="dca-due" style="margin-top:14px">
    <div class="flex1"><div class="t-sm" style="font-weight:700;text-transform:uppercase;letter-spacing:.4px">${pend.length ? (pend.length > 1 ? `${pend.length} échéances à valider · ` : 'À valider · ') : 'Prochaine échéance · '}${_fmtDay(due)}</div>
      <div class="dca-sum-v" style="margin-top:2px">${masked(total)}</div></div>
    ${pend.length ? `<button class="dca-done-btn" data-done="${esc(p.id)}">C'est fait</button>` : ''}</div>` : ''}
  ${_dcaSec('Répartition')}<div class="s-group">${lines}</div>
  <div class="dca-sum" style="margin-top:12px">
    <div><div class="dca-sum-k">Investi</div><div class="dca-sum-v">${masked(t.invested)}</div></div>
    <div><div class="dca-sum-k">Échéances</div><div class="dca-sum-v" style="font-size:16px">${t.done} faite${t.done > 1 ? 's' : ''}${t.skipped ? ` · ${t.skipped} sautée${t.skipped > 1 ? 's' : ''}` : ''}</div></div></div>
  ${hist ? _dcaSec('Historique') + `<div class="s-group">${hist}</div><div class="t-sm px" style="padding:8px 20px 0">Touchez une échéance sautée pour la remettre à faire.</div>` : ''}
  <div class="px" style="display:flex;gap:10px;margin-top:16px">
    ${st === 'ended' ? '' : `<button class="oa-act" id="js-dca-pause">${st === 'paused' ? 'Reprendre' : 'Mettre en pause'}</button>
    <button class="oa-act" id="js-dca-stop" style="color:var(--loss)">Arrêter</button>`}
    <button class="oa-act" id="js-dca-del" style="color:var(--loss)">Supprimer</button>
  </div>
  <div class="t-sm px" style="padding:14px 20px 30px">Arrêter garde l'historique ; supprimer efface l'investissement programmé et son historique (les achats déjà ajoutés aux comptes restent).</div>`;
}

function renderDcaGoals(monthly: number, today: string) {
  const sec = _dcaSec('Objectifs', '<div class="dr-btn" id="js-goal-add" style="font-size:18px">+</div>');
  if (!S.dca.goals.length) return sec + `<div class="t-sm px" style="padding-bottom:8px">Aucun objectif. Ajoutez un montant cible et une date pour savoir si vos investissements programmés y mènent.</div>`;
  return sec + `<div class="s-group">` + S.dca.goals.map(g => {
    const c = dcaGoalCalc(g, monthly, today);
    return `<div class="s-item tap" data-goal="${g.id}" style="flex-wrap:wrap">
      <div class="flex1 col gap4"><div class="s-name">${esc(g.name)}</div>
        <div class="s-sub">Cible ${S.privacy ? '● ● ●' : fmtCur(g.target)} · ${_fmtDate(g.date)} · ${g.rate || 0} %/an</div></div>
      <span class="badge ${c.ok ? 'up' : 'dn'}">${c.ok ? 'Sur la bonne voie' : 'En retard'}</span>
      <div style="flex-basis:100%;height:6px;border-radius:3px;background:var(--card2);overflow:hidden"><div style="width:${c.pct}%;height:100%;background:${c.ok ? 'var(--gain)' : 'var(--accent)'}"></div></div>
      <div class="s-sub" style="flex-basis:100%">Capital actuel ${masked(g.start || 0)} · projeté ${masked(c.proj)}${c.need != null && !c.ok ? ` · il faudrait ${masked(c.need)}/mois` : ''}</div>
    </div>`;
  }).join('') + `</div>`;
}

// Projection du patrimoine FINANCIER à 1, 3, 5, 10, 15 et 20 ans (hypothèses modifiables, enregistrées avec les données DCA).
// Affichée dans l'écran Synthèse (js/screens/analysis.ts), suivie des objectifs de patrimoine ; le versement mensuel = total des DCA actifs ramené au mois.
function renderDcaProjectionNow() { return renderDcaProjection(dcaMonthlyTotal(S.dca.programs, _dcaToday())); }
function renderDcaProjection(monthly: number) {
  const title = '<div class="t-section px" style="padding:20px 20px 8px">Projection du patrimoine</div>';
  const goals = renderDcaGoals(monthly || 0, _dcaToday());
  const set = dcaProjectionSettings(S.dca.projection), has = monthly > 0;
  let base, rows;
  try { base = dcaProjectionBase(S.accounts, a => accCash(a)); rows = dcaProjectionRows(base, monthly || 0, set); }
  catch (error) { return title + `<div class="t-sm px">Projection indisponible : ${esc((error as Error).message)}</div>` + goals; }
  // Tableau : montants compacts (k / M + symbole) pour que les 5 colonnes tiennent et s'alignent à droite, chiffres à chasse fixe
  const sym = (() => { try { return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: S.currency }).formatToParts(0).find(x => x.type === 'currency')!.value; } catch (e) { return S.currency; } })();
  const k = (v: number) => S.privacy ? '● ● ●' : Math.abs(v) >= 1e6
    ? new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2, minimumFractionDigits: 2 }).format(v / 1e6) + ' M' + sym
    : new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1, minimumFractionDigits: 1 }).format(v / 1e3) + ' k' + sym;
  const input = (key: keyof DcaProjection, label: string) => `<label style="flex:1;display:block"><span class="form-label">${label}</span><input class="form-input" id="dca-proj-${key}" data-dca-return="${key}" type="number" min="${DCA_RETURN_MIN}" max="${DCA_RETURN_MAX}" step="0.1" inputmode="decimal" value="${set[key]}"></label>`;
  const line = (a: string, b: string, cls = '') => `<div style="display:flex;justify-content:space-between;font-size:13px;margin-top:6px"><span class="${cls}">${a}</span><span class="t-num ${cls}">${b}</span></div>`;
  return title + `<div class="s-group" style="padding:14px 16px">
    ${line('Patrimoine financier actuel', `<b>${masked(base.total)}</b>`)}
    ${line('dont liquidités', masked(base.liquid), 't-sm')}
    ${line('dont autres actifs', masked(base.risk), 't-sm')}
    <div style="border-top:1px solid var(--border);margin-top:8px"></div>
    ${line('Investi chaque mois (équivalent)', has ? `<b>${masked(monthly)}</b>` : '—')}
    ${has ? '' : '<div class="t-sm" style="margin-top:8px">Aucun investissement programmé actif : projection sans versements.</div>'}
    <div class="tap" data-go-dca="1" style="margin-top:10px;color:var(--accent);font-size:13px;font-weight:700;cursor:pointer">${has ? 'Gérer mes investissements programmés →' : 'Programmer un investissement →'}</div>
  </div>
  <div style="display:flex;gap:10px;margin:12px 20px 0">${input('rl', 'Liquidités (%/an)')}${input('rr', 'Autres actifs (%/an)')}</div>
  <div class="s-group dca-proj" style="margin-top:12px;padding:4px 14px 8px">
    <div class="dca-proj-row head"><span>Horizon</span><span>Versements</span><span>Prudent</span><span>Central</span><span>Optimiste</span></div>
    ${rows.map(r => `<div class="dca-proj-row"><b>${r.years} an${r.years > 1 ? 's' : ''}</b><span class="t-num dim">${k(r.contributions)}</span><span class="t-num">${k(r.prudent)}</span><b class="t-num">${k(r.central)}</b><span class="t-num">${k(r.optimistic)}</span></div>`).join('')}
  </div>
  <div class="t-sm px" style="padding:12px 20px">Rendements annuels effectifs. Liquidités : ${set.rl} %. Autres actifs : prudent ${Math.max(DCA_RETURN_MIN, set.rr - 3)} %, central ${set.rr} %, optimiste ${set.rr + 3} %.
  Les liquidités comprennent le cash non investi et les positions de type Cash. Les comptes observateurs et l'immobilier sont exclus.
  Les investissements programmés actifs aujourd'hui, ramenés au mois, restent constants et investis dans les autres actifs en fin de mois.
  Ni frais, ni fiscalité, ni inflation : simulation, pas prévision. Hypothèses enregistrées sur cet appareil, séparément en démo et en réel.</div>
  ${goals}<div style="height:24px"></div>`;
}

// ═══════════════════════════════════════════════
// FENÊTRE (une seule à la fois) : DCA, « C'est fait », objectif
// ═══════════════════════════════════════════════
let _dcaDraft: DcaDraft | null = null;
let _dcaGoalDraft: (DcaGoal & { isNew?: boolean }) | null = null;
let _dcaDoneDraft: DcaDoneDraft | null = null;
function openDcaModal(html: string) {
  document.getElementById('dca-modal-body')!.innerHTML = html;
  document.getElementById('dca-modal-bg')!.classList.add('show');
  document.getElementById('dca-modal-sheet')!.classList.add('show');
}
function closeDcaModal() {
  document.getElementById('dca-modal-bg')!.classList.remove('show');
  document.getElementById('dca-modal-sheet')!.classList.remove('show');
  _dcaDraft = _dcaGoalDraft = _dcaDoneDraft = null;
}
const _dcaHead = (t: string) => `<div class="oa-head" style="margin-bottom:16px">
  <div class="modal-title" style="margin-bottom:0">${t}</div>
  <div id="dca-close" class="oa-x">✕</div></div>`;

// ── DCA : création / modification ──
// Brouillon : { id?, name, freq, day, from, mode:'amt'|'pct', budget, lines:[{ ticker, name, accId, v (montant ou %), type?, … }] }
function openDcaForm(id?: string) {
  const p = id && _dcaProg(id);
  _dcaDraft = p
    ? { id: p.id, name: p.name, freq: p.freq, day: p.day, from: p.from, mode: p.mode || 'amt', budget: p.budget || dcaProgramAmount(p), ...(p.fees ? { fees: { ...p.fees } } : {}),
        lines: p.lines.map(l => ({ ...l, v: p.mode === 'pct' ? (l.pct ?? Math.round(l.amount / dcaProgramAmount(p) * 1e4) / 100) : l.amount })) }
    : { name: '', freq: 'month', day: 5, from: _dcaToday(), mode: 'amt', budget: 0, lines: [{ ticker: '', name: '', accId: '', v: NaN }] };
  if (p) _dcaDraft.lines.forEach(l => { if (!l.accId) l.accId = dcaDefaultAccount(l); });   // reprise de l'ancien plan : compte proposé
  _dcaRenderForm();
}
function _dcaFormHTML() {
  const d = _dcaDraft!, weekly = d.freq === 'week' || d.freq === '2weeks', cur = esc(S.currency || 'EUR'), pct = d.mode === 'pct';
  const accOpts = (l: DcaDraftLine) => {
    const list = dcaLineAccounts(l);
    if (l.accId && !list.some(a => a.id === l.accId)) { const a = S.accounts.find(x => x.id === l.accId); if (a) list.push(a); }
    return `<option value="">Compte…</option>` + list.map(a => `<option value="${esc(a.id)}"${a.id === l.accId ? ' selected' : ''}>${esc(a.name)}</option>`).join('');
  };
  return _dcaHead(d.id ? "Modifier l'investissement programmé" : 'Nouvel investissement programmé') + `
    <div class="form-row"><div class="form-field"><div class="form-label">Nom</div><input class="form-input" id="dca-name" value="${esc(d.name)}" placeholder="ETF Monde" autocomplete="off"></div></div>
    <div class="form-label" style="margin-bottom:6px">Fréquence</div>
    <div class="type-btns" style="margin-bottom:12px">${Object.entries(DCA_FREQS).map(([k, f]) => `<div class="type-btn${d.freq === k ? ' on' : ''}" data-dfreq="${k}">${f.short}</div>`).join('')}</div>
    <div class="form-row">
      <div class="form-field"><div class="form-label">${weekly ? 'Jour de la semaine' : 'Jour du mois'}</div>
        ${weekly ? `<select class="form-input" id="dca-day">${DCA_WEEKDAYS.map((w, i) => `<option value="${i + 1}"${d.day === i + 1 ? ' selected' : ''}>${w}</option>`).join('')}</select>`
          : `<input class="form-input" id="dca-day" type="number" min="1" max="31" inputmode="numeric" value="${Number.isInteger(d.day) ? d.day : ''}">`}</div>
      <div class="form-field"><div class="form-label">À partir du</div><input class="form-input" id="dca-from" type="date" value="${d.from}"></div>
    </div>
    <div style="display:flex;align-items:center;gap:8px;margin:4px 0 8px">
      <div class="form-label flex1" style="margin:0">Titres</div>
      <div class="type-btns" style="flex:0 0 auto;width:110px;margin:0"><div class="type-btn${pct ? '' : ' on'}" data-dmode="amt">${cur}</div><div class="type-btn${pct ? ' on' : ''}" data-dmode="pct">%</div></div>
    </div>
    ${pct ? `<div class="form-row"><div class="form-field"><div class="form-label">Montant par échéance</div><input class="form-input" id="dca-budget" type="number" min="0" step="any" inputmode="decimal" value="${d.budget || ''}" placeholder="200"></div></div>` : ''}
    ${d.lines.map((l, i) => `<div class="dca-line" data-i="${i}">
      <div class="ac-wrap" style="display:flex;gap:8px;align-items:center">
        <input class="form-input dl-q" placeholder="Nom, ticker ou ISIN" value="${esc(l.ticker ? `${l.ticker} · ${l.name || l.ticker}` : (l.q || ''))}" autocomplete="off" style="flex:1;min-width:0">
        <div class="dr-btn${d.lines.length <= 1 ? ' off' : ''}" data-ldel="${i}" aria-label="Retirer la ligne">✕</div>
        <div class="ac-list hidden dl-ac"></div>
      </div>
      <div style="display:flex;gap:8px;margin-top:8px">
        <select class="form-input dl-acc" style="flex:1;min-width:0">${accOpts(l)}</select>
        <input class="form-input dl-v" type="number" min="0" step="any" inputmode="decimal" placeholder="${pct ? '%' : cur}" value="${Number.isFinite(l.v) ? l.v : ''}" style="width:96px;text-align:right">
      </div></div>`).join('')}
    <div style="display:flex;align-items:center;justify-content:space-between;margin:6px 0 14px">
      <div class="dr-row" id="dca-ladd" style="padding:6px 0;color:var(--accent)">+ Ajouter un titre</div>
      <div id="dca-total" class="t-sm" style="font-weight:700"></div></div>
    ${_dcaFeesFormHTML(d)}
    <button class="form-submit" id="dca-save">Enregistrer</button>`;
}
function _dcaRenderForm() { openDcaModal(_dcaFormHTML()); dcaUpdateTotal(); }
// ── Frais par achat (demande de Julien, 15/12/2026) ──
// Proposés à chaque échéance (« C'est fait »), modifiables ligne par ligne. Ils ne comptent que si la branche des frais
// (accFeeEstimate, txFeeOf : js/features/fees.ts) est chargée : sans elle, ni le choix ni le champ ne s'affichent.
// Lu sur globalThis : la fonction vient d'une autre branche (frais des mouvements), absente tant qu'elle n'est pas fusionnée.
type DcaFeeEstimator = (acc: AppAccount, amount: number, opt: { ccy: string }) => number | null;
const _dcaFeeEstimator = (): DcaFeeEstimator | null => {
  const f = (globalThis as { accFeeEstimate?: unknown }).accFeeEstimate;
  return typeof f === 'function' ? f as DcaFeeEstimator : null;
};
const _dcaFeesOn = () => !!_dcaFeeEstimator();
const _DCA_FEE_MODES: [DcaFees['mode'], string][] = [['account', 'Tarification du compte'], ['fixed', 'Montant fixe'], ['pct', 'Pourcentage']];
function _dcaFeesFormHTML(d: DcaDraft) {
  if (!_dcaFeesOn()) return '';
  const f = d.fees || { mode: 'account' as const };
  const val = f.mode !== 'account' ? `<div class="form-row"><div class="form-field"><div class="form-label">${f.mode === 'pct' ? 'Frais (% du montant acheté)' : 'Frais par achat (devise du titre)'}</div>
    <input class="form-input" id="dca-fee" type="text" inputmode="decimal" value="${Number.isFinite(f.value) ? String(f.value).replace('.', ',') : ''}" placeholder="${f.mode === 'pct' ? '0,5' : '1,00'}"></div></div>` : '';
  return `<div class="form-label" style="margin:2px 0 6px">Frais par achat</div>
    <div class="type-btns" style="margin-bottom:8px">${_DCA_FEE_MODES.map(([k, l]) => `<div class="type-btn${f.mode === k ? ' on' : ''}" data-dfee="${k}">${l}</div>`).join('')}</div>
    ${val}<div class="t-sm" style="margin:0 0 14px">Proposés à chaque échéance ; vous les corrigez quand vous confirmez l'achat.</div>`;
}
// Frais proposés pour un achat de l'échéance (dans la devise du titre ; 0 si rien n'est connu)
function _dcaFeeFor(p: DcaProgram, r: DcaBuy) {
  const amount = (r.qty > 0 && r.price > 0) ? r.qty * r.price : 0;
  if (!amount || !_dcaFeesOn()) return 0;
  const f = p.fees;
  if (f && f.mode === 'fixed') return Number.isFinite(f.value) ? f.value! : 0;
  if (f && f.mode === 'pct') return Number.isFinite(f.value) ? Math.round(amount * f.value! / 100 * 100) / 100 : 0;
  const acc = S.accounts.find(a => a.id === r.accId);
  const est = acc ? _dcaFeeEstimator()!(acc, amount, { ccy: r.currency }) : null;
  return est != null && est > 0 ? est : 0;
}
// Frais encore non retouchés : recalculés d'après la quantité et le cours saisis
function _dcaFeesPrefill(dd: DcaDoneDraft, p: DcaProgram) {
  if (!_dcaFeesOn()) return;
  dd.rows.forEach(r => { if (!r.feeTouched) r.fee = _dcaFeeFor(p, r); });
}
// Lit le formulaire dans le brouillon : un champ vide ou illisible donne NaN, refusé ensuite (jamais remplacé en silence)
function readDcaForm() {
  const b = document.getElementById('dca-modal-body')!, d = _dcaDraft!;
  d.name = b.querySelector<HTMLInputElement>('#dca-name')!.value.trim();
  d.day = Number(b.querySelector<HTMLInputElement>('#dca-day')!.value);
  d.from = b.querySelector<HTMLInputElement>('#dca-from')!.value;
  const bud = b.querySelector<HTMLInputElement>('#dca-budget')!; if (bud) d.budget = _numIn(bud.value);
  const fee = b.querySelector<HTMLInputElement>('#dca-fee'); if (fee && d.fees) d.fees.value = _numIn(fee.value);
  b.querySelectorAll<HTMLElement>('.dca-line').forEach(r => {
    const l = d.lines[+r.dataset.i!]; if (!l) return;
    l.accId = r.querySelector<HTMLInputElement>('.dl-acc')!.value;
    l.v = _numIn(r.querySelector<HTMLInputElement>('.dl-v')!.value);
    if (!l.ticker) l.q = r.querySelector<HTMLInputElement>('.dl-q')!.value;
  });
}
function dcaUpdateTotal() {
  const b = document.getElementById('dca-modal-body')!, el = b && b.querySelector<HTMLElement>('#dca-total')!;
  if (!el || !_dcaDraft) return;
  const vals = [...b.querySelectorAll<HTMLInputElement>('.dl-v')].map(i => _numIn(i.value)), tot = vals.reduce((s, v) => s + (Number.isFinite(v) ? v : 0), 0);
  if (_dcaDraft.mode === 'pct') {
    const ok = Math.abs(tot - 100) <= 0.01;
    el.textContent = `Total : ${_dcaPct(tot)} %`; el.style.color = ok ? 'var(--gain)' : 'var(--loss)';
  } else {
    el.textContent = `Total par échéance : ${fmtCur(tot)}`; el.style.color = tot > 0 ? 'var(--gain)' : 'var(--text2)';
  }
}
// Bascule montants ↔ % : conversion au centime (dca-calc.ts) ; sans total valide, on ne convertit pas (rien n'est effacé)
function switchDcaMode(mode: 'amt' | 'pct') {
  readDcaForm();
  const d = _dcaDraft!, vals = d.lines.map(l => l.v);
  try {
    if (mode === 'pct') {
      const total = vals.reduce((s, v) => s + v, 0);
      if (!(total > 0)) return toast('Indiquez les montants avant de passer en %');
      const w = dcaAmountsToWeights(vals, total);
      d.budget = Math.round(total * 100) / 100;
      d.lines.forEach((l, i) => { l.v = Math.round(w[i] * 100) / 100; });
    } else {
      if (!(d.budget > 0)) return toast('Indiquez le montant par échéance avant de passer en montants');
      const a = dcaWeightsToAmounts(dcaNormalizeWeights(vals), d.budget);
      d.lines.forEach((l, i) => { l.v = a[i]; });
    }
    d.mode = mode;
  } catch (error) { return toast((error as Error).message); }
  _dcaRenderForm();
}
function saveDcaForm() {
  readDcaForm();
  const d = _dcaDraft!;
  let amounts: number[];
  try {
    if (d.mode === 'pct') {
      if (!(d.budget > 0)) return toast('Indiquez le montant par échéance');
      amounts = dcaWeightsToAmounts(dcaNormalizeWeights(d.lines.map(l => l.v)), d.budget);
    } else amounts = d.lines.map(l => (Number.isFinite(l.v) ? Math.round(l.v * 100) / 100 : NaN));
  } catch (error) { return toast((error as Error).message); }
  const total = amounts.reduce((s, v) => s + (v || 0), 0);
  const lines = d.lines.map((l, i) => {
    const { v, q, ...rest } = l;
    return { ...rest, amount: amounts[i], pct: total ? Math.round(amounts[i] / total * 1e4) / 100 : 0 };
  });
  // Frais par achat : montant fixe ou % saisis et positifs ; « tarification du compte » = rien à enregistrer
  if (d.fees && d.fees.mode !== 'account' && !(Number.isFinite(d.fees.value) && d.fees.value! >= 0)) return toast('Indiquez les frais par achat (0 si aucun)');
  const fees: DcaFees | undefined = d.fees && d.fees.mode !== 'account' ? { mode: d.fees.mode, value: d.fees.value } : undefined;
  const prog = { name: d.name, freq: d.freq, day: d.day, from: d.from, mode: d.mode, ...(d.mode === 'pct' ? { budget: d.budget } : {}), lines, fees };
  const err = dcaProgramError(prog, S.accounts);
  if (err) return toast(err);
  const old = d.id && _dcaProg(d.id);
  const saved = old ? { ...old, ...prog } : { id: 'dca_' + Date.now().toString(36), ...prog, done: {}, trackFrom: prog.from };
  if (d.mode !== 'pct') delete saved.budget;
  if (!dcaCommit(() => { S.dca.programs = old ? S.dca.programs.map(x => x.id === old.id ? saved : x) : [...S.dca.programs, saved]; })) return;
  closeDcaModal(); _dcaView = saved.id; renderScreen('dca'); toast('Investissement programmé enregistré ✓');
  if (!S.isDemo) void dcaResolveIsins();
}

// ── Choix du titre d'une ligne : tes positions, la base des titres, tes favoris, puis la recherche en ligne ──
function dcaSuggest(q: string) {
  const s = String(q || '').trim(), u = s.toUpperCase(), low = s.toLowerCase();
  if (!s) return [];
  const out: DcaSuggestion[] = [], seen = new Set<string>();
  const add = (x: DcaSecurity, src: string) => { if (!x.ticker || seen.has(x.ticker)) return; seen.add(x.ticker); out.push({ ...x, src }); };
  const hit = (t: string, n?: string) => t.toUpperCase().startsWith(u) || String(n || '').toLowerCase().includes(low);
  for (const a of S.accounts) for (const h of a.holdings || []) if (h.type !== 'Cash' && hit(h.ticker, h.name))
    add({ ticker: h.ticker, name: h.name, type: h.type, currency: h.currency, country: h.country, sector: h.sector, ...(h.yahooSymbol ? { yahooSymbol: h.yahooSymbol } : {}), price: h.currentPrice }, 'pos');
  for (const [t, x] of Object.entries(SECURITIES_DB)) if (out.length < 9 && hit(t, x.name)) add({ ticker: t, name: x.name, type: x.type, currency: x.currency, country: x.country, sector: x.sector }, 'db');
  for (const w of S.watchlist || []) if (hit(w.ticker, w.name)) add({ ticker: w.ticker, name: w.name, currency: w.currency, price: w.price }, 'fav');
  return out.slice(0, 8);
}
function _dcaAcHTML(q: string, list: DcaSuggestion[]) {
  const tag: Record<string, string> = { pos: 'en portefeuille', db: 'base', fav: 'favori' };
  return list.map((x, k) => `<div class="ac-item" data-pick="${k}"><span class="ac-tick">${esc(x.ticker)}</span><span class="ac-name">${esc(x.name || x.ticker)}</span><span class="ac-sub">${esc(x.src === 'web' ? [x.place, x.currency].filter(Boolean).join(' · ') : tag[x.src])}</span></div>`).join('')
    + (q ? `<div class="ac-item ac-empty" data-online="1"><span class="ac-tick">🔍</span><span class="ac-name">Chercher « ${esc(q)} » en ligne</span></div>` : '');
}
function _dcaShowAc(row: DcaSearchRow, q: string, list: DcaSuggestion[]) {
  const ac = row.querySelector<HTMLElement>('.dl-ac')!;
  row._dcaList = list;
  ac.innerHTML = _dcaAcHTML(q, list);
  ac.classList.toggle('hidden', !q && !list.length);
}
// Recherche en ligne : celle de « Trouver le cours » si l'appli l'a (bourse + cryptos, place et devise) ; sinon le proxy des cours
// directement : ?search= (nom, ticker ou ISIN) puis ?symbols= (cours, devise, nom complet) pour les cotations trouvées.
const _DCA_YAHOO_TYPES: Record<string, string> = { EQUITY: 'Action', ETF: 'ETF', MUTUALFUND: 'Fonds', CRYPTOCURRENCY: 'Crypto' };
async function dcaSearchOnline(q: string): Promise<DcaSuggestion[]> {
  const s = String(q || '').trim();
  if (typeof symbolSearchAll === 'function') {
    const res = await symbolSearchAll(s);
    return (res || []).map(c => ({ ticker: c.ticker, name: c.name, type: c.type, currency: c.currency, place: c.place, price: c.price,
      ...(c.kind === 'yahoo' && c.id !== c.ticker ? { yahooSymbol: c.id } : {}), src: 'web',
      country: (SECURITIES_DB[c.ticker] || {}).country || (typeof symbolCountryOf === 'function' ? symbolCountryOf(c) : '') }));
  }
  const get = async (route: string): Promise<{ quotes?: YahooSearchHit[]; quoteResponse?: { result: YahooQuoteRecord[] } } | null> => { const r = await fetch(PROXY_URL + route, { signal: AbortSignal.timeout(12000) }); return r.ok ? r.json() : null; };
  const found = ((await get('?search=' + encodeURIComponent(s)))?.quotes || []).filter(x => x.symbol && _DCA_YAHOO_TYPES[x.quoteType]).slice(0, 6);
  if (!found.length) return [];
  let quotes: YahooQuoteRecord[] = [];
  try { quotes = (await get('?symbols=' + found.map(x => encodeURIComponent(x.symbol)).join(',')))?.quoteResponse?.result || []; } catch (e) { quotes = []; }
  return found.map(x => {
    const qt = quotes.find(y => y.symbol === x.symbol) || {}, crypto = x.quoteType === 'CRYPTOCURRENCY';
    const ticker = (crypto ? x.symbol.split('-')[0] : x.symbol.split('.')[0]).toUpperCase();
    return { ticker, name: qt.longName || qt.shortName || x.longname || x.shortname || x.symbol, type: _DCA_YAHOO_TYPES[x.quoteType],
      currency: (qt.currency || '').toUpperCase() || undefined, price: qt.regularMarketPrice, place: x.exchDisp || qt.fullExchangeName, src: 'web',
      ...(x.symbol.toUpperCase() !== ticker ? { yahooSymbol: x.symbol } : {}), ...(dcaIsIsin(s.toUpperCase()) ? { isin: s.toUpperCase(), resolved: true } : {}) };
  });
}
const _DCA_LINE_INFO = ['type', 'currency', 'country', 'sector', 'yahooSymbol', 'isin', 'resolved', 'price'] as const;
function dcaPickLine(i: number, x: DcaSuggestion) {
  readDcaForm();
  const l = _dcaDraft!.lines[i];
  Object.assign(l, { ticker: String(x.ticker).toUpperCase(), name: x.name || x.ticker, q: '' });
  _DCA_LINE_INFO.forEach(k => { if (x[k] !== undefined && x[k] !== '' && x[k] !== null) Object.assign(l, { [k]: x[k] }); else delete l[k]; });
  if (!l.accId || !dcaLineAccounts(l).some(a => a.id === l.accId)) l.accId = dcaDefaultAccount(l);
  _dcaRenderForm();
}

// ── « C'est fait » : achats réels d'une échéance ajoutés aux positions des comptes ──
function openDcaDone(id: string) {
  const p = _dcaProg(id), today = _dcaToday();
  if (!p) return;
  const pend = dcaPending(p, today);
  if (!pend.length) return toast('Aucune échéance à valider');
  if (p.lines.some(l => !S.accounts.some(a => a.id === l.accId))) { _dcaView = p.id; if (S.screen === 'dca') renderScreen('dca'); else go('dca'); return toast('Choisissez d\'abord le compte de chaque titre (Modifier)'); }
  _dcaDoneDraft = { id, date: pend[0], left: pend.length - 1, openedAt: Date.now(), rows: p.lines.map(l => {
    const q = _dcaLineQuote(l), crypto = l.type === 'Crypto';
    const budget = q.price ? l.amount / toRefCcy(1, q.currency) : 0;   // montant prévu dans la devise de cotation
    return { ticker: l.ticker, name: l.name, accId: l.accId, currency: q.currency, crypto, planned: l.amount,
      price: q.price ? Math.round(q.price * 100) / 100 : NaN, qty: q.price ? dcaSuggestQty(budget, q.price, crypto) : NaN };
  }) };
  // Un DCA = un virement puis un achat : la case « apport » est toujours proposée, cochée d'office SAUF si un compte concerné a déjà
  // des achats sans aucun apport : son premier apport (cette échéance seule) lancerait le suivi des liquidités et ferait baisser son
  // solde des achats précédents. Dans ce cas elle reste décochée, avec l'explication sous la case (l'utilisateur la coche s'il veut).
  _dcaDoneDraft.deposit = !_dcaUncovered(_dcaDoneDraft).length;
  openDcaModal(_dcaDoneHTML());
  _dcaDoneTotals();
}
const _dcaTracksCash = (a: AppAccount) => !!((a.cashflows && a.cashflows.length) || (a.cashAdjust && a.cashAdjust.length));
// Achats nets déjà saisis (achats − ventes − dividendes, devise appli) d'un compte qui ne suit pas encore ses liquidités :
// son premier apport les fera apparaître en liquidités négatives (on le signale sous la case « apport »).
function _dcaUncoveredBuys(a: AppAccount) {
  if (_dcaTracksCash(a)) return 0;
  return (a.holdings || []).reduce((t, h) => t + (h.transactions || []).reduce((u, tx) => {
    const v = toRefCcy((+tx.qty || 0) * (+tx.price || 0), h.currency || 'EUR');
    return u + (tx.type === 'BUY' ? v : (tx.type === 'SELL' || tx.type === 'DIV') ? -v : 0);
  }, 0), 0);
}
// Comptes de l'échéance sans apport saisi mais avec des achats : l'apport de cette échéance ne couvrira pas les achats précédents
function _dcaUncovered(dd: DcaDoneDraft) {
  return [...new Set(dd.rows.map(r => r.accId))].map(id => S.accounts.find(x => x.id === id)).filter(a => a !== undefined)
    .map(a => ({ a, v: _dcaUncoveredBuys(a) })).filter(x => x.v > 0.005);
}
function _dcaDoneHTML() {
  const dd = _dcaDoneDraft!, p = _dcaProg(dd.id)!, num = (v: number) => Number.isFinite(v) ? String(v).replace('.', ',') : '';
  const uncovered = _dcaUncovered(dd);
  _dcaFeesPrefill(dd, p);
  const feeIn = (r: DcaDoneDraft['rows'][number]) => _dcaFeesOn() ? `<label style="flex:.8"><span class="form-label">Frais</span><input class="form-input dd-f" type="text" inputmode="decimal" value="${num(r.fee ?? 0)}"></label>` : '';
  return _dcaHead(`C'est fait : ${esc(p.name)}`) + `
    <div class="t-sm" style="margin:-8px 0 12px">Échéance du ${_fmtDate(dd.date)}${dd.left ? ` · encore ${dd.left} ensuite` : ''} · vérifiez ce que vous avez réellement acheté</div>
    ${dd.rows.map((r, i) => `<div class="dca-line" data-r="${i}">
      <div style="display:flex;align-items:center;gap:8px"><div class="flex1 s-name" style="font-size:14px;min-width:0">${esc(r.name || r.ticker)} <span class="t-sm">· ${esc(r.ticker)}</span></div><span class="t-sm" style="font-weight:700">${esc(_dcaAccName(r.accId))}</span></div>
      <div style="display:flex;gap:8px;margin-top:8px;align-items:flex-end">
        <label style="flex:1"><span class="form-label">Quantité</span><input class="form-input dd-q" type="text" inputmode="decimal" value="${num(r.qty)}"></label>
        <label style="flex:1"><span class="form-label">Cours (${esc(r.currency)})</span><input class="form-input dd-p" type="text" inputmode="decimal" value="${num(r.price)}" placeholder="à saisir"></label>
        ${feeIn(r)}
        <div style="flex:.8;text-align:right"><span class="form-label">Montant</span><div class="dd-amt" style="font-weight:800;padding:10px 0">—</div></div>
      </div>
      ${r.qty === 0 ? `<div class="t-sm" style="margin-top:6px">Prévu ${masked(r.planned)} : moins d'une part au cours connu. Saisissez la quantité réelle (0 = pas d'achat).</div>` : ''}
    </div>`).join('')}
    <div class="t-sm" style="margin:4px 0 10px">Quantité arrondie à l'entier (fractionnée pour les cryptos) d'après le cours connu ; corrigez-la si votre courtier a acheté autrement. Chaque achat s'ajoute à la position du compte (PRU et historique mis à jour).</div>
    <label class="dca-check"><input type="checkbox" id="dd-dep"${dd.deposit ? ' checked' : ''}> Ajouter aussi l'apport correspondant (virement vers le compte)</label>
    ${uncovered.map(({ a, v }) => `<div class="t-sm" style="margin:-4px 0 10px">« ${esc(a.name)} » n'a encore aucun apport : ses achats déjà saisis (${masked(v)}) apparaîtraient en liquidités négatives dès cet apport (le solde baisserait d'autant) : la case reste décochée. Pour la cocher sans cet effet, ajoutez d'abord un apport de départ du même montant (Mouvements) si cet argent venait de l'extérieur.</div>`).join('')}
    <div style="display:flex;align-items:center;margin:6px 0 12px"><span class="flex1 t-sm" style="font-weight:600">Total acheté</span><b id="dd-total" style="font-size:16px">—</b></div>
    <label style="display:block;margin:0 0 4px"><span class="form-label">Date d'exécution</span><input class="form-input" id="dd-exec" type="date" value="${dd.exec || dd.date}" max="${_dcaToday()}"></label>
    <div class="t-sm" id="dd-exec-hint" style="margin:0 0 12px">Date de l'échéance proposée. Mettez celle de votre relevé : elle sert pour les achats et l'apport.</div>
    <button class="form-submit" id="dd-save" style="background:var(--gain)">Ajouter les achats aux comptes</button>
    <button class="form-submit" id="dd-skip" style="background:transparent;color:var(--text2);border:1px solid var(--border);margin-top:10px">Sauter cette échéance</button>`;
}
function _dcaReadDone() {
  const b = document.getElementById('dca-modal-body')!, dd = _dcaDoneDraft!;
  b.querySelectorAll<HTMLElement>('[data-r]').forEach(row => {
    const r = dd.rows[+row.dataset.r!];
    r.qty = _numIn(row.querySelector<HTMLInputElement>('.dd-q')!.value);
    r.price = _numIn(row.querySelector<HTMLInputElement>('.dd-p')!.value);
    const f = row.querySelector<HTMLInputElement>('.dd-f'); if (f) r.fee = f.value.trim() === '' ? 0 : _numIn(f.value);
  });
  const ex = b.querySelector<HTMLInputElement>('#dd-exec'); if (ex && ex.value) dd.exec = ex.value;
  const dep = b.querySelector<HTMLInputElement>('#dd-dep')!; dd.deposit = !!(dep && dep.checked);
}
function _dcaDoneTotals() {
  const b = document.getElementById('dca-modal-body')!; if (!b || !_dcaDoneDraft) return;
  _dcaReadDone();
  let tot = 0, fees = 0;
  const p = _dcaProg(_dcaDoneDraft.id);
  b.querySelectorAll<HTMLElement>('[data-r]').forEach(row => {
    const r = _dcaDoneDraft!.rows[+row.dataset.r!], ok = r.qty > 0 && r.price > 0;
    const f = row.querySelector<HTMLInputElement>('.dd-f');
    if (f && p && !r.feeTouched) { r.fee = _dcaFeeFor(p, r); f.value = String(r.fee).replace('.', ','); }
    const fee = ok && Number.isFinite(r.fee) ? r.fee! : 0;
    row.querySelector<HTMLElement>('.dd-amt')!.innerHTML = ok ? maskedNative(r.qty * r.price + fee, r.currency) : (r.qty === 0 ? 'aucun' : '—');
    if (ok) { tot += toRefCcy(r.qty * r.price + fee, r.currency); fees += toRefCcy(fee, r.currency); }
  });
  b.querySelector<HTMLElement>('#dd-total')!.innerHTML = masked(tot) + (fees > 0.004 ? `<span class="t-sm" style="font-weight:500"> · dont ${masked(fees)} de frais</span>` : '');
  // Date d'exécution loin de l'échéance : signalée, jamais bloquante
  const hint = b.querySelector<HTMLElement>('#dd-exec-hint'), ex = _dcaDoneDraft.exec;
  if (hint) hint.textContent = ex && ex !== _dcaDoneDraft.date && Math.abs(dcaParseYmd(ex).getTime() - dcaParseYmd(_dcaDoneDraft.date).getTime()) > 31 * 864e5
    ? `Plus d'un mois d'écart avec l'échéance du ${_fmtDate(_dcaDoneDraft.date)} : vérifiez la date.`
    : "Date de l'échéance proposée. Mettez celle de votre relevé : elle sert pour les achats et l'apport.";
}
// Prépare l'échéance dans le DCA sans la marquer faite. L'écriture du portefeuille
// engage tous les achats et apports à la fois. Une reprise relit le même reçu.
function commitDcaPurchase(program: DcaProgram, date: string, result: DcaResult, accounts: AppAccount[]) {
  if (_dcaLoadError) { saveDca(); return false; }
  const token = Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-');
  const pendingPurchase = { token, programId: program.id, date, result };
  try {
    const portfolio = JSON.stringify({ ...activeAccountsRecord(), accounts, lastDcaBooking: token });
    localStorage.setItem(dcaKey(), JSON.stringify({ ...S.dca, pendingPurchase }));
    localStorage.setItem(STORE_ACCOUNTS, portfolio);
  } catch (e) { toast('Échéance non enregistrée : ' + ((e as Error | null)?.message || e)); return false; }
  // Les écrans et les requêtes de cours peuvent encore référencer le compte
  // ou le titre affiché. Publier les changements sur ces mêmes objets.
  accounts.forEach((next, index) => {
    const acc = S.accounts[index];
    if (acc === next) return;
    next.holdings.forEach((h, i) => {
      if (i < acc.holdings.length) Object.assign(acc.holdings[i], h);
      else acc.holdings.push(h);
    });
    if (next.cashflows) {
      const flows = acc.cashflows ??= [];
      next.cashflows.forEach((flow, i) => { flows[i] = flow; });
      flows.length = next.cashflows.length;
    }
    acc.value = next.value;
  });
  S.lastDcaBooking = token;
  S.accountsSavePending = false;
  program.done = { ...program.done, [date]: result };
  // Le reçu suffit déjà au rechargement. Revenir au format habituel si possible.
  try { localStorage.setItem(dcaKey(), JSON.stringify(S.dca)); } catch (e) {}
  return true;
}

// Double tap (retour d'Alexandre #48) : la fenêtre enchaîne sur l'échéance suivante, qu'un 2e appui validerait aussi.
// → une fenêtre « C'est fait » ne sert qu'une fois, et ignore les appuis pendant DCA_TAP_GUARD ms après son ouverture.
const DCA_TAP_GUARD = 700;
function _dcaDoneUsable(dd: DcaDoneDraft | null): dd is DcaDoneDraft {
  if (!dd || dd.used || Date.now() - (dd.openedAt || 0) < DCA_TAP_GUARD) return false;
  const p = _dcaProg(dd.id);
  return !!p && !(p.done && p.done[dd.date]);   // échéance déjà traitée
}
function saveDcaDone() {
  if (!_dcaDoneUsable(_dcaDoneDraft)) return;
  _dcaReadDone();
  const dd = _dcaDoneDraft!, p = _dcaProg(dd.id);
  if (!p) return;
  const buys = dd.rows.filter(r => r.qty !== 0);
  if (buys.some(r => !(r.qty > 0) || !(r.price > 0))) return toast('Quantité et cours requis pour chaque achat (0 = pas d\'achat)');
  if (!buys.length) return toast('Aucun achat saisi : « Sauter cette échéance » si rien n\'a été acheté');
  if (buys.some(r => r.fee !== undefined && !(Number.isFinite(r.fee) && r.fee >= 0))) return toast('Frais illisibles : saisissez un montant (0 si aucun)');
  const exec = dd.exec || dd.date;
  if (!dcaValidYmd(exec)) return toast("Date d'exécution illisible");
  if (exec > _dcaToday()) return toast("La date d'exécution ne peut pas être dans le futur");
  const lineOf = (r: DcaBuy): Partial<DcaLine> => p.lines.find(l => l.ticker === r.ticker && l.accId === r.accId) || {};
  for (const r of buys) {
    const acc = S.accounts.find(a => a.id === r.accId);
    if (!acc) return toast('Compte introuvable : ' + _dcaAccName(r.accId));
    if (!acc.holdings.some(h => h.ticker === r.ticker)) {
      const l = lineOf(r), db = SECURITIES_DB[r.ticker] || {};
      const err = assetTypeError(acc, l.type || db.type || 'Action', l.country || db.country || 'Inconnu');
      if (err) return toast(`${r.ticker} sur ${acc.name} : ${err}`);
    }
  }
  const feeOf = (r: DcaBuy) => (r.fee && r.fee > 0 ? r.fee : 0);
  const amount = Math.round(buys.reduce((s, r) => s + toRefCcy(r.qty * r.price + feeOf(r), r.currency), 0) * 100) / 100;
  const at = Date.now();
  const result: DcaResult = { status: 'done', amount, at, ...(exec !== dd.date ? { date: exec } : {}),
    buys: buys.map(({ accId, ticker, qty, price, currency, fee }) => ({ accId, ticker, qty, price, currency, ...(fee && fee > 0 ? { fee } : {}) })) };
  const affected = new Map<string, AppAccount>();
  const accounts = S.accounts.map(a => {
    if (!buys.some(r => r.accId === a.id)) return a;
    const copy = { ...a, holdings: a.holdings.map(h => ({ ...h })), cashflows: a.cashflows?.slice() };
    affected.set(a.id, copy);
    return copy;
  });
  const deposits: Record<string, number> = {};
  for (const r of buys) {
    const acc = affected.get(r.accId)!, l = lineOf(r), db = SECURITIES_DB[r.ticker] || {};
    let h = acc.holdings.find(x => x.ticker === r.ticker);
    const tx: AppTransaction = { date: exec, type: 'BUY', qty: r.qty, price: r.price, ...(feeOf(r) ? { fee: feeOf(r) } : {}) };
    if (h) h.transactions = [...(h.transactions || []), tx];
    else {
      h = { id: r.ticker + '_' + at.toString(36), ticker: r.ticker, name: l.name || db.name || r.ticker, quantity: 0, avgBuyPrice: r.price, currentPrice: r.price,
        type: l.type || db.type || 'Action', country: l.country || db.country || 'Inconnu', sector: l.sector || db.sector || 'Autre', currency: r.currency,
        ...(l.yahooSymbol ? { yahooSymbol: l.yahooSymbol } : {}), transactions: [tx], value: 0, pnl: 0, pnlPct: 0, pnlRef: 0, valueRef: 0 };
      acc.holdings.push(h);
    }
    recalcHolding(h);
    if (dd.deposit) { const k = acc.id + '|' + r.currency; deposits[k] = (deposits[k] || 0) + r.qty * r.price + feeOf(r); }
  }
  Object.entries(deposits).forEach(([k, v], n) => {
    const [accId, ccy] = k.split('|'), acc = affected.get(accId)!;
    if (!acc.cashflows) acc.cashflows = [];
    acc.cashflows.push({ id: 'cf_' + at.toString(36) + n, date: exec, type: 'DEP', amount: Math.round(v * 100) / 100, ccy, note: 'Investissement programmé ' + p.name });
    acc.cashflows.sort((a, b) => a.date.localeCompare(b.date));
  });
  for (const a of affected.values()) a.value = accTotal(a);
  if (!commitDcaPurchase(p, dd.date, result, accounts)) return;
  dd.used = true;
  refreshMain();
  toast(`${buys.length} achat${buys.length > 1 ? 's' : ''} ajouté${buys.length > 1 ? 's' : ''} aux comptes ✓`);
  _dcaAfterDone(p);
}
function skipDcaDone() {
  if (!_dcaDoneUsable(_dcaDoneDraft)) return;
  const dd = _dcaDoneDraft!, p = _dcaProg(dd.id);
  dd.used = true;
  if (!p || !dcaCommit(() => { p.done = { ...(p.done || {}), [dd.date]: { status: 'skipped', at: Date.now() } }; })) { dd.used = false; return; }
  toast('Échéance sautée');
  _dcaAfterDone(p);
}
// Échéance suivante encore à valider : la fenêtre enchaîne ; sinon retour à l'écran
function _dcaAfterDone(p: DcaProgram) {
  closeDcaModal();
  _dcaRerender();
  if (dcaPending(p, _dcaToday()).length) openDcaDone(p.id);
}

// ── Objectifs ──
function openDcaGoalModal(id?: string) {
  const g = S.dca.goals.find(x => x.id === id);
  const y = new Date(); y.setFullYear(y.getFullYear() + 5);
  const invested = S.dca.programs.reduce((s, p) => s + dcaTotals(p).invested, 0);
  _dcaGoalDraft = g ? { ...g } : { id: 'g' + Date.now(), name: '', target: 0, date: dcaYmd(y), start: Math.round(invested), rate: 4, isNew: true };
  const d = _dcaGoalDraft!;
  openDcaModal(_dcaHead(g ? "Modifier l'objectif" : 'Nouvel objectif') + `
    <div class="form-row"><div class="form-field"><div class="form-label">Nom</div><input class="form-input" id="dg-name" value="${esc(d.name)}" placeholder="Apport immobilier"></div></div>
    <div class="form-row">
      <div class="form-field"><div class="form-label">Montant cible</div><input class="form-input" id="dg-target" type="number" min="0" step="any" inputmode="decimal" value="${d.target || ''}"></div>
      <div class="form-field"><div class="form-label">Date cible</div><input class="form-input" id="dg-date" type="date" value="${d.date}"></div>
    </div>
    <div class="form-row">
      <div class="form-field"><div class="form-label">Capital actuel</div><input class="form-input" id="dg-start" type="number" min="0" step="any" inputmode="decimal" value="${d.start}"></div>
      <div class="form-field"><div class="form-label">Rendement annuel (%)</div><input class="form-input" id="dg-rate" type="number" step="any" inputmode="decimal" value="${d.rate}"></div>
    </div>
    <div class="t-sm" style="margin-bottom:12px">Projection : capital actuel + versements des investissements programmés actifs ramenés au mois, capitalisés au rendement hypothétique nominal réparti sur douze mois. Rendement 0 = sans intérêts.</div>
    <button class="form-submit" id="dg-save">Enregistrer</button>
    ${g ? '<button class="form-submit" id="dg-del" style="background:var(--loss);margin-top:10px">Supprimer</button>' : ''}`);
}
// Les objectifs s'éditent depuis la Synthèse (tout en bas) ou le DCA : l'écran affiché est redessiné sans remonter en haut
function _dcaRerender() { return typeof renderKeepScroll === 'function' ? renderKeepScroll(S.screen) : renderScreen(S.screen); }
function saveDcaGoal() {
  const b = document.getElementById('dca-modal-body')!, d = _dcaGoalDraft!;
  d.name = b.querySelector<HTMLInputElement>('#dg-name')!.value.trim();
  d.target = _numIn(b.querySelector<HTMLInputElement>('#dg-target')!.value);
  d.date = b.querySelector<HTMLInputElement>('#dg-date')!.value;
  d.start = _numIn(b.querySelector<HTMLInputElement>('#dg-start')!.value) || 0;
  d.rate = _numIn(b.querySelector<HTMLInputElement>('#dg-rate')!.value) || 0;
  const err = dcaGoalError(d);
  if (err) return toast(err);
  const isNew = d.isNew; delete d.isNew;
  if (!dcaCommit(() => { S.dca.goals = isNew ? [...S.dca.goals, d] : S.dca.goals.map(x => x.id === d.id ? d : x); })) return;
  closeDcaModal(); _dcaRerender(); toast('Objectif enregistré ✓');
}

// ── Événements de la fenêtre ──
document.getElementById('dca-modal-bg')!.addEventListener('click', closeDcaModal);
document.getElementById('dca-modal-body')!.addEventListener('click', async e => {
  const t = e.target as HTMLInputElement;
  if (t.closest('#dca-close')) return closeDcaModal();
  if (t.closest('#dca-save')) return saveDcaForm();
  if (t.closest('#dd-save')) return saveDcaDone();
  if (t.closest('#dd-skip')) return skipDcaDone();
  if (t.closest('#dg-save')) return saveDcaGoal();
  if (t.closest('#dg-del')) {
    const id = _dcaGoalDraft!.id;
    closeDcaModal();
    return openConfirm('Supprimer cet objectif ?', () => { if (dcaCommit(() => { S.dca.goals = S.dca.goals.filter(x => x.id !== id); })) _dcaRerender(); });
  }
  if (!_dcaDraft) return;
  const freq = t.closest<HTMLElement>('[data-dfreq]');
  if (freq && DCA_FREQS[freq.dataset.dfreq as DcaFrequency]) {
    readDcaForm();
    const wk = (f?: string) => f === 'week' || f === '2weeks';
    if (wk(_dcaDraft.freq) !== wk(freq.dataset.dfreq as DcaFrequency)) _dcaDraft.day = wk(freq.dataset.dfreq as DcaFrequency) ? 1 : 5;   // jour de la semaine ↔ jour du mois
    _dcaDraft.freq = freq.dataset.dfreq as DcaFrequency;
    return _dcaRenderForm();
  }
  const feeMode = t.closest<HTMLElement>('[data-dfee]');
  if (feeMode && _DCA_FEE_MODES.some(([k]) => k === feeMode.dataset.dfee)) {
    readDcaForm();
    const m = feeMode.dataset.dfee as DcaFees['mode'];
    _dcaDraft.fees = m === 'account' ? { mode: m } : { mode: m, value: _dcaDraft.fees && _dcaDraft.fees.mode === m ? _dcaDraft.fees.value : NaN };
    return _dcaRenderForm();
  }
  const mode = t.closest<HTMLElement>('[data-dmode]');
  if (mode && ['pct', 'amt'].includes(mode.dataset.dmode as 'amt' | 'pct')) { if (mode.dataset.dmode as 'amt' | 'pct' !== _dcaDraft.mode) switchDcaMode(mode.dataset.dmode as 'amt' | 'pct'); return; }
  if (t.closest('#dca-ladd')) {
    readDcaForm();
    if (_dcaDraft.lines.length < 12) _dcaDraft.lines.push({ ticker: '', name: '', accId: '', v: NaN });
    return _dcaRenderForm();
  }
  const del = t.closest<HTMLElement>('[data-ldel]');
  if (del && !del.classList.contains('off')) {
    readDcaForm();
    const i = +del.dataset.ldel!, line = _dcaDraft.lines[i];
    const drop = () => { if (!_dcaDraft) return; _dcaDraft.lines.splice(i, 1); _dcaRenderForm(); };
    // Ligne d'un programme déjà enregistré : confirmation (toute suppression d'une donnée saisie, 15/12/2026)
    if (_dcaDraft.id && line && line.ticker) return openConfirm(`Retirer ${line.name || line.ticker} du programme ? La ligne sera supprimée à l'enregistrement.`, drop, 'Retirer');
    return drop();
  }
  const row = t.closest<DcaSearchRow>('.dca-line')!;
  if (!row) return;
  const pick = t.closest<HTMLElement>('[data-pick]');
  if (pick && row._dcaList) return dcaPickLine(+row.dataset.i!, row._dcaList[+pick.dataset.pick!]);
  if (t.closest<HTMLElement>('[data-online]')) {
    const q = row.querySelector<HTMLInputElement>('.dl-q')!.value.trim(), ac = row.querySelector<HTMLElement>('.dl-ac')!;
    ac.innerHTML = '<div class="ac-item ac-empty"><span class="ac-tick">…</span><span class="ac-name">Recherche en ligne…</span></div>';
    let res: DcaSuggestion[] = [];
    try { res = await dcaSearchOnline(q); } catch (err) { res = []; }
    if (!_dcaDraft || !row.isConnected) return;
    if (!res.length) { ac.innerHTML = `<div class="ac-item ac-empty"><span class="ac-tick">✕</span><span class="ac-name">« ${esc(q)} » introuvable en ligne</span></div>`; return; }
    _dcaShowAc(row, '', res);
  }
});
document.getElementById('dca-modal-body')!.addEventListener('input', e => {
  const t = e.target as HTMLInputElement;
  if (_dcaDoneDraft && t.classList.contains('dd-f')) { const row = t.closest<HTMLElement>('[data-r]'); if (row) _dcaDoneDraft.rows[+row.dataset.r!].feeTouched = true; return _dcaDoneTotals(); }
  if (_dcaDoneDraft && (t.classList.contains('dd-q') || t.classList.contains('dd-p') || t.id === 'dd-exec')) return _dcaDoneTotals();
  if (!_dcaDraft) return;
  if (t.classList.contains('dl-v') || t.id === 'dca-budget') return dcaUpdateTotal();
  if (t.classList.contains('dl-q')) {
    const row = t.closest<DcaSearchRow>('.dca-line')!, l = _dcaDraft.lines[+row.dataset.i!];
    if (l && l.ticker) { l.ticker = ''; l.name = ''; _DCA_LINE_INFO.forEach(k => delete l[k]); }   // frappe : le titre choisi est abandonné
    const q = t.value.trim();
    _dcaShowAc(row, q, dcaSuggest(q));
  }
});
document.getElementById('dca-modal-body')!.addEventListener('change', e => { if ((e.target as HTMLElement).id === 'dd-dep') _dcaReadDone(); });

// Hypothèses de rendement : enregistrées avec les données DCA, puis l'écran (Analyse) est redessiné ; lien vers le DCA
function bindDcaProjection(el: HTMLElement) {
  el.querySelectorAll<HTMLElement>('[data-go-dca]').forEach(b => b.addEventListener('click', () => go('dca')));
  // Objectifs de patrimoine : affichés avec la projection (écran Synthèse), plus dans la liste des DCA
  el.querySelector('#js-goal-add')?.addEventListener('click', () => openDcaGoalModal());
  el.querySelectorAll<HTMLElement>('[data-goal]').forEach(i => i.addEventListener('click', () => openDcaGoalModal(i.dataset.goal)));
  el.querySelectorAll<HTMLInputElement>('[data-dca-return]').forEach(input => input.addEventListener('change', () => {
    const key = input.dataset.dcaReturn;
    if (key !== 'rl' && key !== 'rr') return;
    const text = input.value.trim(), value = Number(text.replace(',', '.'));
    const set = dcaProjectionSettings(S.dca.projection);
    if (!text || !Number.isFinite(value) || value < DCA_RETURN_MIN || value > DCA_RETURN_MAX) {
      input.value = String(set[key]);
      return toast(`Rendement entre ${DCA_RETURN_MIN} et ${DCA_RETURN_MAX} %`);
    }
    if (dcaCommit(() => { S.dca.projection = { ...set, [key]: value }; })) renderScreen(S.screen);
    else input.value = String(set[key]);
  }));
}

SCREEN_BIND.dca = function (el: HTMLElement) {
  // Détail d'un DCA : « retour » revient à la liste ; sinon retour habituel
  el.querySelector('#js-back')?.addEventListener('click', () => { if (_dcaView) { _dcaView = null; renderScreen('dca'); } else back(); });
  el.querySelector('#js-dca-new')?.addEventListener('click', () => openDcaForm());
  el.querySelectorAll<HTMLElement>('[data-dca]').forEach(c => c.addEventListener('click', () => { _dcaView = c.dataset.dca!; renderScreen('dca'); el.scrollTop = 0; }));
  el.querySelectorAll<HTMLElement>('[data-done]').forEach(b => b.addEventListener('click', ev => { ev.stopPropagation(); openDcaDone(b.dataset.done!); }));
  el.querySelectorAll<HTMLElement>('[data-go-synth]').forEach(b => b.addEventListener('click', () => go('analysis')));
  const p = _dcaView && _dcaProg(_dcaView), today = _dcaToday();
  if (p) {
    el.querySelector('#js-dca-edit')?.addEventListener('click', () => openDcaForm(p.id));
    el.querySelector('#js-dca-pause')?.addEventListener('click', () => {
      const paused = dcaStatus(p, today) === 'paused';
      if (dcaCommit(() => {
        p.pauses = (p.pauses || []).map(x => x.to ? x : (paused ? { ...x, to: today } : x));
        if (!paused) p.pauses.push({ from: today });
      })) { renderScreen('dca'); toast(paused ? 'Investissement programmé repris ✓' : 'Investissement programmé en pause'); }
    });
    el.querySelector('#js-dca-stop')?.addEventListener('click', () => openConfirm(`Arrêter « ${p.name} » aujourd'hui ? L'historique est conservé ; plus aucune échéance ensuite.`, () => {
      if (dcaCommit(() => { p.until = today; p.pauses = (p.pauses || []).map(x => x.to ? x : { ...x, to: today }); })) renderScreen('dca');
    }));
    el.querySelector('#js-dca-del')?.addEventListener('click', () => openConfirm(`Supprimer « ${p.name} » et son historique ? Les achats déjà ajoutés aux comptes restent.`, () => {
      if (dcaCommit(() => { S.dca.programs = S.dca.programs.filter(x => x.id !== p.id); })) { _dcaView = null; renderScreen('dca'); }
    }));
    el.querySelectorAll<HTMLElement>('[data-undo]').forEach(r => r.addEventListener('click', () => {
      const d = r.dataset.undo!;
      openConfirm(`Remettre l'échéance du ${_fmtDate(d)} à faire ?`, () => {
        if (dcaCommit(() => { const done = { ...(p.done || {}) }; delete done[d]; p.done = done; })) renderScreen('dca');
      });
    }));
  }
  if (!S.isDemo) void dcaResolveIsins();
};

// Fermée par le bouton retour Android et la touche Échap (voir js/core/modals.ts).
registerModal('dca-modal-sheet', closeDcaModal);
