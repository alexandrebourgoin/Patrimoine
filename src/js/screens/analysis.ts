// Écran Synthèse (ex-Analyse) : patrimoine (net, financier, immobilier, crédits), « Où est ton argent » (carte en blocs par classe
// ou par compte), exposition (pays, secteurs, devises), profil investisseur, allocation cible, projection et objectifs (repliée) + binding.
// Dépend, À L APPEL seulement, de S et des helpers de mon-patrimoine.ts ; enregistre son binding dans SCREEN_BIND (js/core/screens.ts, chargé avant).
// Calculs : analysisData() (js/features/wealth.ts, pur). Ici : rendu uniquement. Couleurs : js/features/charts.js.

// hors sauvegarde : état d'affichage de l'écran (vue choisie, mode édition, sections ouvertes), remis à zéro au rechargement
// prefill : valeurs proposées à l'ouverture de la saisie (allocation conseillée par le profil, js/screens/profile.ts)
const _syn: { map: string; expo: string; edit: boolean; proj: boolean; tgt: boolean; prefill: Record<string, number> | null } = { map: 'Classes', expo: 'Pays', edit: false, proj: false, tgt: false, prefill: null };
// Forme de la carte « Où est ton argent » : Blocs (carte proportionnelle d'origine), Camembert ou Barres.
// Mémorisée dans les réglages (S.synChart) ; toute autre valeur enregistrée donne les blocs.
const SYN_CHARTS = ['Blocs', 'Camembert', 'Barres'];
const synChartKind = () => SYN_CHARTS.includes(S.synChart as string) ? S.synChart as string : 'Blocs';
// Bouton de la barre du haut, à côté du menu : passe à la forme suivante (Blocs → Camembert → Barres → Blocs).
// Comme les boutons de l'écran Comptes, l'icône et l'info-bulle annoncent ce que le clic va afficher.
const _synSvg = (d: string) => `<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="${d}"/></svg>`;
const SYN_CHART_ICON: Record<string, string> = {
  Blocs: _synSvg('M3 3h10v18H3zm12 0h6v8h-6zm0 10h6v8h-6z'),
  Camembert: _synSvg('M11 2v20c-5.07-.5-9-4.79-9-10s3.93-9.5 9-10zm2.03 0v8.99H22c-.47-4.74-4.24-8.52-8.97-8.99zm0 11.01V22c4.74-.47 8.5-4.25 8.97-8.99h-8.97z'),
  Barres: _synSvg('M3 5h12v3H3zm0 5.5h18v3H3zM3 16h8v3H3z'),
};
const SYN_CHART_LABEL: Record<string, string> = { Blocs: 'Afficher en blocs', Camembert: 'Afficher en camembert', Barres: 'Afficher en barres' };
const synChartNext = (kind: string) => SYN_CHARTS[(SYN_CHARTS.indexOf(kind) + 1) % SYN_CHARTS.length];
function synChartBtnHTML() {
  const next = synChartNext(synChartKind());
  return `<div class="top-btn tap" id="js-syn-chart" role="button" title="${SYN_CHART_LABEL[next]}" aria-label="${SYN_CHART_LABEL[next]}" data-next="${next}">${SYN_CHART_ICON[next]}</div>`;
}

// ── Allocation cible ──
// Clés de S.targets (inchangées pour Action, ETF, Obligation, Cash : compatibles avec les sauvegardes et l'assistant),
// libellé affiché = clé de analysisData().byAsset. S.targets.immo (booléen) : l'immobilier net entre dans la base de l'allocation cible.
const SYN_TARGETS = [['Action', 'Actions'], ['ETF', 'ETF / Fonds'], ['Obligation', 'Obligations'], ['Fonds euros', 'Fonds euros'], ['Cash', 'Cash'], ['Crypto', 'Crypto'], ['Immobilier', 'Immobilier']];
// Base : toutes les classes positives (Autres compris), l'immobilier seulement s'il est inclus. → { base, rows:[{ key, label, value, pct, target, gap }] }
function synTargetsData(byAsset: WealthAllocation, targets: AppState["targets"]) {
  const t = targets || {}, withImmo = !!t.immo;
  const base = Object.entries(byAsset).filter(([k, v]) => v > 0 && (withImmo || k !== 'Immobilier')).reduce((s, [, v]) => s + v, 0);
  const rows = SYN_TARGETS.filter(([key]) => withImmo || key !== 'Immobilier').map(([key, label]) => {
    const value = Math.max(0, byAsset[label] || 0), pct = base > 0 ? value / base * 100 : 0, target = +t[key] || 0;
    return { key, label, value, pct, target, gap: base * target / 100 - value };
  });
  return { base, rows };
}
// Allocation cible définie : enregistrée depuis la Synthèse ou le profil (t.set), ou différente des valeurs par défaut d'origine
// (60/25/10/5, jamais choisies par l'utilisateur). Sinon la carte des écarts n'est pas affichée, seulement un lien pour en définir une.
const _SYN_OLD_DEFAULT: Record<string, number> = { Action: 60, ETF: 25, Obligation: 10, Cash: 5 };
function synTargetsDefined(t: AppState["targets"]) {
  if (!t) return false;
  if (t.set) return true;
  const keys = SYN_TARGETS.map(([k]) => k);
  if (!keys.some(k => +t[k] > 0)) return false;
  return !keys.every(k => (+t[k] || 0) === (_SYN_OLD_DEFAULT[k] || 0));
}
// Valeurs proposées à la première saisie : la répartition actuelle, arrondie, total ramené à 100
function synTargetsSuggest(byAsset: WealthAllocation, withImmo: boolean) {
  const { rows } = synTargetsData(byAsset, { immo: withImmo });
  const out: Record<string, number> = {}; rows.forEach(r => { out[r.key] = Math.round(r.pct); });
  const tot = Object.values(out).reduce((a, b) => a + b, 0), big = rows.slice().sort((a, b) => b.pct - a.pct)[0];
  if (big && tot && tot !== 100) out[big.key] += 100 - tot;
  return out;
}
function synTargetsTotal(targets: AppState["targets"]) { return SYN_TARGETS.reduce((s, [k]) => s + (k === 'Immobilier' && !(targets || {}).immo ? 0 : (+(targets || {})[k] || 0)), 0); }

// Profil investisseur enregistré (js/screens/profile.ts), ou null
function _synProfile() {
  const r = S.user && S.user.risk;
  return r && typeof riskProfileById === 'function' ? riskProfileById(r.id) : null;
}
// Avertissement de saisie : allocation plus risquée que le profil (texte vide sinon)
function _synRiskWarn(t: Record<string, number | boolean>) {
  const p = _synProfile();
  if (!p) return '';
  const risky = riskTargetRisky(t);
  return p && risky > p.risky ? `${risky} % d'actifs risqués, plus que votre profil ${p.label} (${p.risky} %). C'est votre choix : la Synthèse comparera votre patrimoine à cette cible.` : '';
}
// Section repliable « Mon profil » (comme l'allocation cible et la projection) : le résumé donne le profil et la part
// risquée face à la cible ; dépliée : la jauge, « Revoir mon profil » et les règles de base.
// hors sauvegarde : section ouverte ou non (session), comme les autres sections repliables
const _synProf = { open: false };
function synProfileHTML(d: ReturnType<typeof analysisNow>) {
  if (typeof riskCurrentRisky !== 'function') return '';   // js/features/risk-profile.ts absent (tests de l'écran seul)
  const p = _synProfile(), cur = riskCurrentRisky(d.byAsset);
  if (!p) return `<button class="syn-fold syn-fold-btn" id="syn-profile"><span><b>Mon profil investisseur</b><br><span class="t-sm">5 questions pour savoir quelle part de risque vous convient</span></span></button>`;
  const res = riskProfileResult(S.user.risk!, _dayKey(Date.now()));
  const tgt = synTargetsDefined(S.targets) ? riskTargetRisky(S.targets) : p.risky;
  const pos = (x: number) => Math.max(1, Math.min(99, x)).toFixed(1);
  const gauge = cur == null ? '' : `<div class="syn-risk" aria-hidden="true"><i class="syn-risk-mark tgt" style="left:${pos(tgt)}%"></i><i class="syn-risk-mark you" style="left:${pos(cur)}%"></i></div>
    <div class="syn-risk-lbl"><span>0 %</span><span>Part d'actifs risqués</span><span>100 %</span></div>
    <p class="syn-risk-txt">Vous avez <b>${cur.toFixed(0)} %</b> d'actifs risqués pour une cible de <b>${tgt} %</b>${Math.abs(cur - tgt) < 5 ? ' : cohérent avec votre cible.' : cur > tgt ? ' : plus de risque que votre cible.' : ' : moins de risque que votre cible.'}</p>`;
  const why = res.reason === 'age' ? ' (ajusté pour votre âge)' : res.reason === 'horizon' ? ' (horizon court)' : '';
  const sub = cur == null ? `Cible : ${tgt} % d'actifs risqués` : `${cur.toFixed(0)} % d'actifs risqués pour une cible de ${tgt} %`;
  // L'âge a fait baisser le profil depuis qu'il a été enregistré (plafond 110 − âge) : signalé, à revoir
  const drift = typeof riskProfileDrift === 'function' ? riskProfileDrift(S.user.risk, _dayKey(Date.now())) : null;
  const driftTxt = drift ? `Avec votre âge, le profil conseillé passe de ${drift.from.label} à ${drift.to.label} (${drift.to.risky} % d'actifs risqués au plus).` : '';
  return `<details class="syn-fold" id="syn-prof-fold"${_synProf.open ? ' open' : ''}><summary><span><b>Mon profil : ${p.label}</b>${why ? `<span class="t-sm">${why}</span>` : ''}<br><span class="t-sm">${sub}</span>${drift ? `<br><span class="t-sm" style="color:#F59E0B;font-weight:700">À revoir : ${drift.to.label} conseillé avec votre âge</span>` : ''}</span></summary>
    <div class="syn-fold-body">${driftTxt ? `<p class="t-sm" style="margin:0 0 8px;color:#F59E0B">${driftTxt} « Revoir mon profil » met à jour le profil et, si vous le souhaitez, l'allocation cible.</p>` : ''}${gauge}
      <div class="syn-prof" style="margin-top:10px"><button class="syn-link" id="syn-profile">Revoir mon profil ›</button><button class="syn-link" id="syn-basics">Règles de base ›</button></div>
    </div></details>`;
}

function _synGapLabel(gap: number, dev: number) {
  if (Math.abs(dev) < 2) return '≈';
  const v = S.privacy ? '● ● ●' : new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 }).format(Math.abs(gap) / 1000) + ' k';
  return (gap > 0 ? '+ ' : '− ') + v;
}
// Section repliable (comme la projection) : le résumé dit s'il y a une allocation cible et combien d'écarts dépassent 2 points
function synTargetsHTML(d: ReturnType<typeof analysisNow>) {
  const defined = synTargetsDefined(S.targets);
  const { base, rows } = synTargetsData(d.byAsset, S.targets);
  const total = synTargetsTotal(S.targets), totOk = Math.abs(total - 100) < 0.5;
  let body, sub;
  if (_syn.edit) {
    const val: Record<string, number | boolean> = _syn.prefill || (defined ? S.targets : synTargetsSuggest(d.byAsset, !!S.targets.immo));
    const vt = synTargetsTotal({ ...val, immo: S.targets.immo });
    const prof = _synProfile(), sug = prof ? riskAllocation(prof.id) : null;
    sub = defined ? 'Modification en cours' : 'Nouvelle allocation cible';
    body = `<label class="syn-check"><input type="checkbox" id="syn-tgt-immo" ${S.targets.immo ? 'checked' : ''}> Inclure l'immobilier net</label>
      ${SYN_TARGETS.map(([key, label]) => {
        const r = rows.find(x => x.key === key), cur = r ? r.pct : null;
        return `<div class="syn-edit-row"${key === 'Immobilier' && !S.targets.immo ? ' hidden' : ''} data-tgt-row="${esc(key)}">
          <span class="flex1">${esc(label)}<br><span class="t-sm">${cur == null ? 'non compté' : `actuel ${cur.toFixed(0)} %`}${sug && key !== 'Immobilier' ? ` · conseillé ${sug[key] || 0} %` : ''}</span></span>
          <input class="form-input syn-tgt-inp" data-tgt="${esc(key)}" type="number" min="0" max="100" step="1" inputmode="numeric" value="${+val[key] || 0}"><span class="t-sm">%</span></div>`;
      }).join('')}
      <div class="syn-edit-row"><span class="flex1">Total</span><b id="syn-tgt-total" style="color:${Math.abs(vt - 100) < 0.5 ? 'var(--gain)' : 'var(--loss)'}">${vt} %</b></div>
      <div class="t-sm" id="syn-tgt-warn" style="margin-top:6px;color:#F5A524">${_synRiskWarn(val)}</div>
      ${_syn.prefill ? `<div class="t-sm" style="margin-top:6px">Proposition : l'allocation conseillée pour votre profil. Ajustez-la puis enregistrez.</div>` : defined ? '' : '<div class="t-sm" style="margin-top:6px">Proposition : votre répartition actuelle. Ajustez-la puis enregistrez.</div>'}
      <div style="display:flex;gap:10px;margin-top:12px"><button class="oa-act" id="syn-tgt-cancel">Annuler</button><button class="oa-act" id="syn-tgt-save" style="color:var(--accent)">Enregistrer</button></div>
      ${defined ? '<button class="syn-link" id="syn-tgt-clear" style="color:var(--loss);margin-top:8px">Supprimer l\'allocation cible</button>' : ''}`;
  } else if (!defined) {
    sub = 'Aucune : définissez la répartition que vous visez';
    body = `<div class="t-sm" style="margin-bottom:10px">Indiquez la part visée pour chaque type d'actif : la Synthèse montrera alors l'écart et le montant à renforcer ou alléger. Votre profil investisseur peut vous la proposer.</div>
      <div style="display:flex;gap:10px"><button class="oa-act" id="syn-tgt-profile" style="color:var(--accent)">Via mon profil</button><button class="oa-act" id="syn-tgt-edit">La saisir moi-même</button></div>`;
  } else {
    const shown = rows.filter(r => r.pct >= 0.5 || r.target > 0);
    const off = shown.filter(r => Math.abs(r.pct - r.target) >= 2).length;
    sub = off ? `${off} écart${off > 1 ? 's' : ''} de plus de 2 points` : 'Votre patrimoine suit votre allocation cible';
    const lines = shown.map(r => {
      const dev = r.pct - r.target, col = Math.abs(dev) < 2 ? 'var(--text2)' : dev > 0 ? '#F5A524' : 'var(--accent)';
      const pos = 50 + Math.max(-46, Math.min(46, dev * 2.3)), from = Math.min(pos, 50), w = Math.abs(pos - 50);
      return `<div class="syn-gap-row">
      <span class="syn-gap-name">${esc(r.label)}<br><span class="t-sm">${r.pct.toFixed(0)} % → ${r.target} %</span></span>
      <span class="syn-gap-track" aria-hidden="true"><i class="syn-gap-mid"></i><i class="syn-gap-line" style="left:${from.toFixed(1)}%;width:${w.toFixed(1)}%;background:${col}"></i><i class="syn-gap-dot" style="left:${pos.toFixed(1)}%;background:${col}"></i></span>
      <span class="syn-gap-amt t-num" style="color:${col}">${_synGapLabel(r.gap, dev)}</span></div>`;
    }).join('');
    body = `${base > 0 ? lines : '<div class="t-sm">Aucun actif financier.</div>'}
    ${totOk ? '' : `<div class="t-sm" style="color:var(--loss);margin-top:6px">Total de l'allocation cible : ${total} % (100 % attendu)</div>`}
    <div class="syn-foot"><span class="t-sm">Centre = cible · <span style="color:var(--accent)">à renforcer</span> · <span style="color:#F5A524">à alléger</span>${S.targets.immo ? '' : ' · hors immobilier'}</span><button class="syn-link" id="syn-tgt-edit">Modifier</button></div>`;
  }
  const open = _syn.edit || _syn.tgt;
  return `<details class="syn-fold" id="syn-tgt-fold"${open ? ' open' : ''}><summary><span><b>Allocation cible</b><br><span class="t-sm">${sub}</span></span></summary>
    <div class="syn-fold-body" id="syn-tgt">${body}</div></details>`;
}

// ── Carte « Où est ton argent » : blocs proportionnels (squarified), en % de la carte pour s'adapter à la largeur ──
// items : [{ name, value, color, acc? }] (valeurs > 0). Renvoie des rectangles { x, y, w, h } en % de la carte (H = ratio hauteur/largeur).
interface AllocationTile { name: string; value: number; color: string; acc?: string }
function synSquarify(items: AllocationTile[], H = 0.62) {
  const tot = items.reduce((s, i) => s + i.value, 0), out: (AllocationTile & {x: number; y: number; w: number; h: number})[] = [];
  if (!(tot > 0)) return out;
  let rect = { x: 0, y: 0, w: 1, h: H }, rest = items.map(i => ({ ...i, area: i.value / tot * H }));
  const worst = (row: { area: number }[], side: number) => { const s = row.reduce((a, r) => a + r.area, 0), mx = Math.max(...row.map(r => r.area)), mn = Math.min(...row.map(r => r.area)); return Math.max(side * side * mx / (s * s), s * s / (side * side * mn)); };
  while (rest.length) {
    const side = Math.min(rect.w, rect.h); let row = [rest[0]], i = 1;
    while (i < rest.length && worst([...row, rest[i]], side) <= worst(row, side)) row.push(rest[i++]);
    rest = rest.slice(i);
    const s = row.reduce((a, r) => a + r.area, 0);
    if (rect.w >= rect.h) {   // colonne à gauche
      const cw = s / rect.h; let y = rect.y;
      row.forEach(r => { const h = r.area / cw; out.push({ ...r, x: rect.x, y, w: cw, h }); y += h; });
      rect = { x: rect.x + cw, y: rect.y, w: rect.w - cw, h: rect.h };
    } else {                  // rangée en haut
      const rh = s / rect.w; let x = rect.x;
      row.forEach(r => { const w = r.area / rh; out.push({ ...r, x, y: rect.y, w, h: rh }); x += w; });
      rect = { x: rect.x, y: rect.y + rh, w: rect.w, h: rect.h - rh };
    }
  }
  return out.map(r => ({ ...r, x: r.x * 100, y: r.y / H * 100, w: r.w * 100, h: r.h / H * 100 }));
}
function synMapItems(d: ReturnType<typeof analysisNow>, view: string): AllocationTile[] {
  if (view === 'Comptes') {
    const pal = ACCTYPE_C.filter(c => c !== '#00D68F');   // le vert reste à l'immobilier
    const list: AllocationTile[] = d.accs.map((a, i) => ({ name: a.name || a.type || 'Compte', value: (+a.value || 0) * accShare(a), color: pal[i % pal.length], acc: a.id }));
    const immo = d.wealth.property - d.wealth.debt;
    if (d.wealth.count) list.push({ name: 'Immobilier net', value: immo, color: ASSET_C.Immobilier });
    return list.filter(x => x.value > 0).sort((a, b) => b.value - a.value);
  }
  return Object.entries(d.byAsset).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ name: k === 'Immobilier' ? 'Immobilier net' : k, value: v, color: ASSET_C[k as keyof typeof ASSET_C] || '#8A94A6' }));
}
// Camembert plein : le donut commun (js/features/charts.ts) avec un trait aussi épais que le rayon, donc sans trou central
function synPieHTML(items: AllocationTile[]) {
  return `<div class="syn-pie" role="img" aria-label="Répartition ${_syn.map === 'Comptes' ? 'par compte' : 'par classe'}">${donutSvg(items, 200, 100)}</div>`;
}
// Barres horizontales : une par élément, triées comme la légende ; nom, % et montant sur la ligne, comptes cliquables
function synBarsHTML(items: AllocationTile[], tot: number) {
  return `<div class="syn-bars">${items.map(i => {
    const p = tot > 0 ? i.value / tot * 100 : 0;
    return `<div class="bar-item${i.acc ? ' tap' : ''}" ${i.acc ? `data-syn-acc="${esc(i.acc)}"` : ''}>
      <div class="bar-line"><span class="bar-name">${esc(i.name)}</span><span class="t-num" style="flex-shrink:0"><b>${p.toFixed(1)} %</b> <span class="t-sm">· ${masked(i.value)}</span></span></div>
      <div class="bar-track"><div style="width:${p.toFixed(1)}%;background:${i.color}"></div></div>
    </div>`;
  }).join('')}</div>`;
}
function synMapHTML(d: ReturnType<typeof analysisNow>) {
  const items = synMapItems(d, _syn.map), tot = items.reduce((s, i) => s + i.value, 0);
  const rects = synSquarify(items);
  // Dans un bloc : le nom (sur 2 lignes au plus) et le %, jamais le montant ; un bloc étroit ne montre que le %.
  // Tous les montants sont dans la légende sous la carte : rien n'est tronqué.
  const blocks = rects.map(r => {
    const p = tot > 0 ? r.value / tot * 100 : 0, named = r.w >= 18 && r.h >= 22, pct = !named && r.w >= 9 && r.h >= 10;
    return `<div class="syn-tm-b${r.acc ? ' tap' : ''}" ${r.acc ? `data-syn-acc="${esc(r.acc)}"` : ''} title="${esc(r.name)} · ${p.toFixed(1)} %" style="left:${r.x.toFixed(2)}%;top:${r.y.toFixed(2)}%;width:${r.w.toFixed(2)}%;height:${r.h.toFixed(2)}%;background:${r.color}">
      ${named ? `<b>${esc(r.name)}</b><span>${p.toFixed(0)} %</span>` : pct ? `<span>${p.toFixed(0)} %</span>` : ''}</div>`;
  }).join('');
  const legend = items.map(i => `<div class="syn-leg${i.acc ? ' tap' : ''}" ${i.acc ? `data-syn-acc="${esc(i.acc)}"` : ''}>
      <i style="background:${i.color}"></i><span class="syn-leg-n">${esc(i.name)}</span><span class="t-num"><b>${(tot > 0 ? i.value / tot * 100 : 0).toFixed(0)} %</b> <span class="t-sm">· ${masked(i.value)}</span></span></div>`).join('');
  const kind = synChartKind();
  // Barres : nom, % et montant sont déjà sur chaque ligne, pas de légende en plus
  const chart = !items.length && kind !== 'Blocs' ? '<div class="t-sm" style="padding:6px 0">Aucune donnée</div>'
    : kind === 'Camembert' ? synPieHTML(items) + `<div class="syn-legend">${legend}</div>`
    : kind === 'Barres' ? synBarsHTML(items, tot)
    : `<div class="syn-tm" role="img" aria-label="Répartition ${_syn.map === 'Comptes' ? 'par compte' : 'par classe'}">${blocks}</div><div class="syn-legend">${legend}</div>`;
  return `<div class="syn-card">
    <div class="syn-label">Où est votre argent</div>
    ${_synChips('map', ['Classes', 'Comptes'])}
    ${chart}
    ${_syn.map === 'Classes' ? pocketNotesHTML(d, '') : '<div class="t-sm" style="margin-top:6px">Touchez un compte pour l\'ouvrir.</div>'}
  </div>`;
}

// ── Exposition : pays, secteurs, devises (comptes financiers) ──
const _SYN_CCY: Record<string, string> = { EUR: 'Euro', USD: 'Dollar US', CHF: 'Franc suisse', GBP: 'Livre sterling', JPY: 'Yen', CAD: 'Dollar canadien' };
// Liste en barres : 7 premières lignes + « Autres », pourcentage et montant alignés à droite
function barList(obj: WealthAllocation) {
  const entries=Object.entries(obj).filter(([,v])=>v>0).sort((a,b)=>b[1]-a[1]);
  const tot=entries.reduce((s,[,v])=>s+v,0);
  if(!(tot>0)) return `<div class="t-sm" style="padding:6px 0">Aucune donnée</div>`;
  const top=entries.slice(0,7), rest=entries.slice(7).reduce((s,[,v])=>s+v,0);
  if(rest>0) top.push(['Autres',rest]);
  return top.map(([n,v],i)=>{
    const p=v/tot*100;
    return `<div class="bar-item">
      <div class="bar-line"><span class="bar-name">${esc(n)}</span><span class="t-num" style="flex-shrink:0"><b>${p.toFixed(1)} %</b> <span class="t-sm">· ${masked(v)}</span></span></div>
      <div class="bar-track"><div style="width:${p.toFixed(1)}%;background:${SEC_C[i%SEC_C.length]}"></div></div>
    </div>`;
  }).join('');
}
// Section repliable (demande de Julien, 12/12), comme l'allocation cible et la projection : repliée, le résumé donne les deux
// premières lignes de la vue choisie (Pays, Secteurs ou Devises) ; dépliée : les boutons, les barres et la note.
// hors sauvegarde : section ouverte ou non (session), comme les autres sections repliables
const _synExpo = { open: false };
function synExpoHTML(d: ReturnType<typeof analysisNow>) {
  const v = _syn.expo;
  const data = v === 'Devises' ? Object.fromEntries(Object.entries(d.byCcy || {}).map(([k, x]) => [_SYN_CCY[k] ? `${_SYN_CCY[k]} (${k})` : k, x])) : v === 'Secteurs' ? d.bySec : d.byGeo;
  const note = v === 'Devises' ? 'Titres dans leur devise de cotation, liquidités dans la devise du compte. Immobilier exclu.' : "Titres seulement : les liquidités n'ont ni pays ni secteur, les cryptos sont regroupées.";
  const pos = Object.entries(data || {}).filter(([, x]) => x > 0).sort((a, b) => b[1] - a[1]);
  const tot = pos.reduce((s, [, x]) => s + x, 0);
  const sub = tot > 0 ? `${esc(v)} : ${pos.slice(0, 2).map(([n, x]) => `${esc(n)} ${Math.round(x / tot * 100)} %`).join(' · ')}` : 'Aucun titre';
  return `<details class="syn-fold" id="syn-expo-fold"${_synExpo.open ? ' open' : ''}><summary><span><b>Exposition</b><br><span class="t-sm">${sub}</span></span></summary>
    <div class="syn-fold-body">
    ${_synChips('expo', ['Pays', 'Secteurs', 'Devises'])}
    ${barList(data)}
    <div class="t-sm">${note}</div>
    </div></details>`;
}

function _synChips(group: 'map' | 'expo', labels: string[]) {
  return `<div class="syn-chips" role="tablist">${labels.map(l => `<button role="tab" class="syn-chip${_syn[group] === l ? ' on' : ''}" aria-selected="${_syn[group] === l}" data-syn-${group}="${esc(l)}">${esc(l)}</button>`).join('')}</div>`;
}

// ── Patrimoine : net, puis financier / immobilier / crédits ──
function wealthCardHTML(d: ReturnType<typeof analysisNow>) {
  const w = d.wealth, debt = w.debt + w.otherDebt;
  // Une ligne par composante (libellé + détail à gauche, montant à droite) : aucun montant tronqué, même à 6 chiffres
  const cell = (k: string, v: string, sub: string, cls = '') => `<div class="syn-cell"><span>${k}<br><span class="t-sm">${sub}</span></span><span class="syn-cell-v t-num ${cls}">${v}</span></div>`;
  const nAcc = d.accs.length;
  // Part des actifs (brut = financier + immobilier) : affichée dès qu'il y a de l'immobilier ou des dettes
  const pctOf = (v: number) => (w.count || debt > 0) && w.gross > 0 ? `<b>${Math.round(v / w.gross * 100)} %</b> des actifs · ` : '';
  return `<div class="wl-card">
    <div class="t-label">Patrimoine net</div>
    <div class="wl-amount t-num">${masked(d.tot)}</div>
    <div class="t-sm">${debt > 0 ? 'dettes déduites' : 'aucune dette'}</div>
    ${typeof householdChipsHTML === 'function' ? householdChipsHTML() : ''}
    <div class="syn-cells">
      ${cell('Financier', masked(w.financial), `${pctOf(w.financial)}${nAcc} compte${nAcc === 1 ? '' : 's'}`)}
      ${w.count ? cell('Immobilier', masked(w.property), `${pctOf(w.property)}${w.count} bien${w.count === 1 ? '' : 's'}`) : ''}
      ${debt > 0 ? cell('Crédits', '− ' + masked(debt), w.gross > 0 ? `<b>${Math.round(debt / w.gross * 100)} %</b> des actifs` : '', 'loss') : ''}
    </div>
    ${homeReadWarnings().map(x=>`<div class="t-sm" style="margin-top:6px;color:var(--loss)">⚠ ${esc(x.text)}</div>`).join('')}
  </div>`;
}

function renderAnalysis() {
  // Vue Foyer : tout le haut de la Synthèse à 100 % (js/features/household.ts) ; sinon ma part
  const d = typeof householdActive === 'function' && householdActive() ? withFullShares(analysisNow) : analysisNow();
  // Vide seulement sans aucun actif : un patrimoine net négatif (crédits supérieurs aux actifs) s'analyse quand même
  if(!(d.wealth.gross>0)) return `<div class="analysis-top anim">${renderTopBar('', navLabel('analysis'))}</div>
    <div style="text-align:center;padding:60px 20px;color:var(--text2)">
      <div style="font-size:40px;margin-bottom:12px">📈</div>
      <div style="font-size:15px;font-weight:600">Aucune donnée</div>
    </div>`;
  const goals = (S.dca && S.dca.goals) || [];
  const projSub = goals.length ? `${goals.length} objectif${goals.length > 1 ? 's' : ''} · horizons 1 à 20 ans` : 'Horizons 1 à 20 ans · ajoutez un objectif';
  // La projection (js/features/dca.ts) a son propre titre : retiré ici, le résumé de la section repliée le remplace
  const proj = renderDcaProjectionNow().replace(/<div class="t-section px"[^>]*>Projection du patrimoine<\/div>/, '');
  return `<div class="analysis-top anim">${renderTopBar(synChartBtnHTML(), navLabel('analysis'))}</div>
  ${wealthCardHTML(d)}
  ${synMapHTML(d)}
  ${typeof synDividendsHTML === 'function' ? synDividendsHTML() : ''}
  ${synExpoHTML(d)}
  ${synProfileHTML(d)}
  ${synTargetsHTML(d)}
  <details class="syn-fold" id="syn-proj"${_syn.proj ? ' open' : ''}><summary><span><b>Projection et objectifs</b><br><span class="t-sm">${projSub}</span></span></summary>${proj}</details>
  ${typeof synFireHTML === 'function' ? synFireHTML(d) : ''}`;
}

function _synReadTargets(el: HTMLElement) {
  const t = { ...S.targets };
  el.querySelectorAll<HTMLInputElement>('.syn-tgt-inp').forEach(i => { const v = Number(String(i.value).replace(',', '.')); t[i.dataset.tgt!] = Number.isFinite(v) ? Math.max(0, Math.min(100, v)) : 0; });
  t.immo = !!el.querySelector<HTMLInputElement>('#syn-tgt-immo')?.checked;
  return t;
}

SCREEN_BIND.analysis = function (el, id) {
    el.querySelector<HTMLElement>('#js-settings-btn')?.addEventListener('click', ()=>go('settings'));
    el.querySelector<HTMLElement>('#js-assistant-btn')?.addEventListener('click', ()=>go('assistant'));
    bindDcaProjection(el);   // projection du patrimoine et objectifs (js/features/dca.js)
    const rer = () => typeof renderKeepScroll === 'function' ? renderKeepScroll('analysis') : renderScreen('analysis');
    el.querySelectorAll<HTMLElement>('[data-syn-map]').forEach(b => b.addEventListener('click', () => { _syn.map = b.dataset.synMap!; rer(); }));
    el.querySelector<HTMLElement>('#js-syn-chart')?.addEventListener('click', () => { S.synChart = synChartNext(synChartKind()); saveSettings(); rer(); });
    el.querySelectorAll<HTMLElement>('[data-syn-expo]').forEach(b => b.addEventListener('click', () => { _syn.expo = b.dataset.synExpo!; rer(); }));
    if (typeof bindHousehold === 'function') bindHousehold(el, rer);   // bascule Ma part / Foyer (js/screens/household.ts)
    el.querySelectorAll<HTMLDivElement>('[data-syn-acc]').forEach(b => b.addEventListener('click', () => { S.accountId = b.dataset.synAcc!; go('account'); }));
    if (typeof bindFire === 'function') bindFire(el, rer);   // indépendance financière (js/screens/fire.ts)
    el.querySelector<HTMLDetailsElement>('#syn-proj')?.addEventListener('toggle', e => { _syn.proj = (e.target as HTMLDetailsElement).open; });
    el.querySelector<HTMLDetailsElement>('#syn-expo-fold')?.addEventListener('toggle', e => { _synExpo.open = (e.target as HTMLDetailsElement).open; });
    el.querySelector<HTMLDetailsElement>('#syn-tgt-fold')?.addEventListener('toggle', e => { _syn.tgt = (e.target as HTMLDetailsElement).open; if (!(e.target as HTMLDetailsElement).open && _syn.edit) { _syn.edit = false; rer(); } });
    el.querySelector<HTMLButtonElement>('#syn-tgt-edit')?.addEventListener('click', () => { _syn.edit = true; _syn.tgt = true; rer(); });
    // Allocation cible en cours de modification : « Annuler » ou replier demande confirmation si une valeur a changé (16/12/2026).
    // Repli : intercepté avant le gestionnaire ci-dessus (phase de capture), qui n'est appelé qu'une fois l'abandon confirmé.
    let tgtDirty = false;
    const leaveTgt = (keepOpen: () => void, go2: () => void) => {
      if (!tgtDirty) return go2();
      openConfirm('Vous avez commencé une saisie. Abandonner sans enregistrer ?', go2, 'Abandonner', keepOpen);
    };
    el.addEventListener('toggle', e => {
      const d = e.target as HTMLDetailsElement;
      if (!d || d.id !== 'syn-tgt-fold' || d.open || !_syn.edit || !tgtDirty) return;
      e.stopPropagation();
      leaveTgt(() => { d.open = true; }, () => { _syn.edit = false; _syn.tgt = false; rer(); });
    }, true);
    el.querySelector<HTMLButtonElement>('#syn-tgt-cancel')?.addEventListener('click', () => leaveTgt(() => {}, () => { _syn.edit = false; _syn.prefill = null; rer(); }));
    el.querySelectorAll<HTMLButtonElement>('#syn-profile, #syn-tgt-profile').forEach(b => b.addEventListener('click', () => go('profile')));
    el.querySelector<HTMLButtonElement>('#syn-basics')?.addEventListener('click', () => go('basics'));
    el.querySelector<HTMLDetailsElement>('#syn-prof-fold')?.addEventListener('toggle', e => { _synProf.open = (e.target as HTMLDetailsElement).open; });
    const box = el.querySelector<HTMLDivElement>('#syn-tgt');
    if (box && _syn.edit) {
      const upd = () => {
        const t = _synReadTargets(box), tot = synTargetsTotal(t), out = box.querySelector<HTMLElement>('#syn-tgt-total');
        box.querySelector<HTMLDivElement>('[data-tgt-row="Immobilier"]')?.toggleAttribute('hidden', !t.immo);
        if (out) { out.textContent = tot + ' %'; out.style.color = Math.abs(tot - 100) < 0.5 ? 'var(--gain)' : 'var(--loss)'; }
        const w = box.querySelector<HTMLElement>('#syn-tgt-warn'); if (w) w.textContent = _synRiskWarn(t);
      };
      box.addEventListener('input', () => { tgtDirty = true; upd(); }); box.addEventListener('change', () => { tgtDirty = true; upd(); });
      box.querySelector<HTMLButtonElement>('#syn-tgt-save')?.addEventListener('click', () => {
        const t = _synReadTargets(box), tot = synTargetsTotal(t);
        if (Math.abs(tot - 100) >= 0.5) return toast(`Le total fait ${tot} % : il doit faire 100 %`);
        S.targets = { ...t, set: true }; saveData(); _syn.edit = false; _syn.prefill = null; rer(); toast('Allocation cible enregistrée ✓');
      });
      box.querySelector<HTMLButtonElement>('#syn-tgt-clear')?.addEventListener('click', () => openConfirm('Supprimer votre allocation cible ?', () => {
        S.targets = {}; saveData(); _syn.edit = false; _syn.prefill = null; rer(); toast('Allocation cible supprimée');
      }, 'Supprimer'));
    }
};
