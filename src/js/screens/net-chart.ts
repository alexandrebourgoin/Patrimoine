// Carte « Évolution du patrimoine net » (Accueil et Analyse) : périodes 1M 3M 6M 1A YTD Tout, courbe, apports marqués,
// et pour l'Accueil la variation de la période et ce qui l'explique. Calculs : netSeries (js/features/net-history.ts).
// Dépend, À L'APPEL seulement, de S, loadWealth, totalWealth, imRead, crRead, toRefCcy, histSvg, _bindChartCursor, masked, fmtCur.

// Série de la période courante (S.histPeriod, enregistrée avec les réglages)
interface NetCardOptions { range?: boolean; series?: ReturnType<typeof netSeries> }

function netNow(period?: string) {
  return netSeries({
    snaps: S.isDemo ? [] : loadWealth(), live: totalWealth(), estimate: S.isDemo,
    properties: imRead(), credits: crRead(), accounts: S.accounts, conv: (v, c) => toRefCcy(v, c),
    today: _dayKey(Date.now()), period: period || netPeriodOf(S.histPeriod),
  });
}

const _ncDate = (ymd: string) => _nhDate(ymd).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const _ncSigned = (v: number) => S.privacy ? '<span class="prv">● ● ●</span>' : (v > 0.005 ? '+' : v < -0.005 ? '−' : '') + fmtCur(Math.abs(v));
const _ncPct = (p: number) => (p >= 0 ? '+' : '−') + Math.abs(p).toFixed(1).replace('.', ',') + ' %';
// « sur 3 mois », ou « depuis le 12 oct. 2026 » quand l'historique commence après le début de la période
const netPeriodText = (s: ReturnType<typeof netSeries>) => s.cut ? 'depuis le ' + _ncDate(s.start) : NET_PERIOD_LABEL[s.period];

// Variation de la période, sous le montant de l'Accueil
function netVarHTML(s: ReturnType<typeof netSeries>) {
  const up = s.parts.change >= 0;
  return `<div class="nc-var" id="js-net-var"><span class="badge ${up ? 'up' : 'dn'}">${up ? '▲' : '▼'} ${_ncPct(s.parts.pct).slice(1)}</span>
    <span class="nc-var-txt"><b>${_ncSigned(s.parts.change)}</b> ${netPeriodText(s)}</span></div>`;
}

// Courbe : couleur gain / perte (histSvg) + un point orange par apport ou retrait
function netSvg(s: ReturnType<typeof netSeries>, w: number, h: number) {
  const pts = s.net, svg = histSvg(pts, w, h);
  if (!svg) return '';
  const mn = Math.min(...pts), mx = Math.max(...pts), rng = mx - mn || 1, pad = 2;
  const dots = s.flows.map(f => {
    const x = pad + (f.i / (pts.length - 1)) * (w - pad * 2), y = pad + (1 - (pts[f.i] - mn) / rng) * (h - pad * 2);
    return `<circle class="nc-flow" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.5" fill="var(--bg)" stroke="#F59E0B" stroke-width="2"/>`;
  }).join('');
  return svg.replace('<line id="hist-xhair"', dots + '<line id="hist-xhair"');
}
function initNetChart(container: HTMLElement, s: ReturnType<typeof netSeries>) {
  const svg = container && container.querySelector<SVGSVGElement>('#hist-svg');
  if (!svg || s.net.length < 2) return;
  _bindChartCursor(svg, s.net, {
    xhair: svg.querySelector<HTMLElement>('#hist-xhair'), dot: svg.querySelector<HTMLElement>('#hist-dot'), tip: container.querySelector<HTMLDivElement>('.hist-tip'),
    tipW: 170, tipText: (i: number) => _ncDate(s.days[i]) + ' · ' + fmtCur(s.net[i]),
  });
}

// Carte de la courbe. opts.range : ligne « début · % · fin » sous la courbe (Analyse)
function netCardHTML(s: ReturnType<typeof netSeries>, opts: NetCardOptions = {}) {
  const pills = NET_PERIODS.map(p => `<button class="nc-period${p === s.period ? ' on' : ''}" data-nperiod="${p}">${p}</button>`).join('');
  const chip = `<span class="nc-chip ${s.real ? 'real' : ''}" title="${s.real ? 'Comptes : un point par jour d’ouverture de l’appli ; immobilier et crédits recalculés à chaque date' : 'Comptes : courbe estimée, l’historique se construit à chaque ouverture de l’appli'}">${s.real ? '● réel' : '○ estimé'}</span>`;
  const up = s.parts.change >= 0;
  return `<div class="hist-card nc-card${opts.range ? ' nc-an' : ''} anim" id="js-net-card">
    <div class="hist-head"><div class="row gap8" style="align-items:center"><div class="nc-title">Évolution du patrimoine net</div>${chip}</div></div>
    <div class="nc-periods" role="group" aria-label="Période">${pills}</div>
    <div class="hist-wrap" id="js-hist-wrap">${netSvg(s, chartWidth(72), 110)}<div class="hist-tip" id="js-hist-tip"></div></div>
    <div class="nc-axis"><span>${_ncDate(s.days[0])}</span><span>${_ncDate(s.days[s.days.length - 1])}</span></div>
    ${opts.range ? `<div class="hist-range"><span>${masked(s.net[0])}</span><span style="font-weight:700;color:${up ? 'var(--gain)' : 'var(--loss)'}">${_ncPct(s.parts.pct)}</span><span>${masked(s.net[s.net.length - 1])}</span></div>` : ''}
    ${s.flows.length ? '<div class="nc-legend"><span class="nc-dot"></span>Apport ou retrait</div>' : ''}
  </div>`;
}

// « Ce qui a changé » : apports, performance des comptes, capital remboursé, valeur de l'immobilier (lignes non nulles)
function netDecompHTML(s: ReturnType<typeof netSeries>) {
  const P = s.parts;
  const rows = ([
    ['Apports nets', P.apports, '#F59E0B', 'Apports moins retraits sur les comptes'],
    ['Performance des comptes', P.perf, 'var(--accent)', 'Variation de valeur hors apports et retraits'],
    ['Capital de crédit remboursé', P.repaid, 'var(--gain)', ''],
    ["Valeur de l'immobilier", P.property, '#10B981', ''],
  ] as [string, number, string, string][]).filter(r => Math.abs(r[1]) >= 0.5);
  if (!rows.length) return '<div id="js-net-decomp"></div>';
  const tot = rows.reduce((t, r) => t + Math.abs(r[1]), 0) || 1;
  return `<div class="watch-card anim nc-decomp" id="js-net-decomp">
    <div class="watch-head"><div class="t-label" style="font-size:11px">Ce qui a changé ${netPeriodText(s)}</div></div>
    <div class="nc-bar" aria-hidden="true">${rows.map(r => `<span style="flex:${(Math.abs(r[1]) / tot).toFixed(4)};background:${r[2]}"></span>`).join('')}</div>
    ${rows.map(r => `<div class="nc-row"><span class="nc-key" style="background:${r[2]}"></span><div class="flex1"><div>${r[0]}</div>${r[3] ? `<div class="t-sm">${r[3]}</div>` : ''}</div><b class="t-num">${_ncSigned(r[1])}</b></div>`).join('')}
  </div>`;
}

// Changement de période : met à jour, sans re-rendre l'écran, les blocs présents (#js-net-card, #js-net-var, #js-net-decomp)
function bindNetCard(el: HTMLElement, opts: NetCardOptions = {}) {
  const card = el.querySelector<HTMLDivElement>('#js-net-card');
  if (!card) return;
  const s = opts.series || netNow();
  initNetChart(card, s);
  if (typeof attachChartFs === 'function') attachChartFs(card.querySelector<HTMLDivElement>('#js-hist-wrap'), 'hist');
  card.querySelectorAll<HTMLButtonElement>('[data-nperiod]').forEach(b => b.addEventListener('click', () => {
    S.histPeriod = b.dataset.nperiod!;
    if (typeof saveSettings === 'function') saveSettings();
    const n = netNow();
    card.outerHTML = netCardHTML(n, opts);
    const v = el.querySelector<HTMLDivElement>('#js-net-var'); if (v) v.outerHTML = netVarHTML(n);
    const d = el.querySelector<HTMLDivElement>('#js-net-decomp'); if (d) d.outerHTML = netDecompHTML(n);
    bindNetCard(el, { ...opts, series: n });
  }));
}
