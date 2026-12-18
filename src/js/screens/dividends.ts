// Carte « Dividendes reçus » de la Synthèse : 12 derniers mois, année en cours mois par mois, années passées,
// lignes qui versent le plus. Calcul : dividendsData() (js/features/dividends.ts, pur). Ici : rendu seulement.
// Dépend, À L APPEL seulement, de S, masked, esc, toRefCcy, _dayKey et accShare (js/features/wealth.ts).

const _DIV_MONTHS = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];

function synDividendsHTML() {
  const today = _dayKey(Date.now());
  const d = dividendsData(S.accounts, today, (v, c) => toRefCcy(v, c), a => typeof accShare === 'function' ? accShare(a as AppAccount) : 1);
  if (!d.count) return '';   // aucun dividende saisi : pas de carte vide
  const curMonth = +today.slice(5, 7) - 1;
  const max = Math.max(...d.months, 0);
  const bars = d.months.map((v, i) => {
    const h = max > 0 ? Math.max(v > 0 ? 6 : 0, Math.round(v / max * 56)) : 0;
    return `<div class="col" style="flex:1;align-items:center;gap:4px" title="${esc(_DIV_MONTHS[i])} : ${S.privacy ? '●' : esc(String(Math.round(v)))}">
      <div style="height:56px;width:100%;display:flex;align-items:flex-end;justify-content:center"><div style="width:70%;height:${h}px;border-radius:4px 4px 0 0;background:${i > curMonth ? 'var(--border)' : 'var(--gain)'}"></div></div>
      <span class="t-sm" style="font-size:10px;${i === curMonth ? 'font-weight:800;color:var(--text)' : ''}">${_DIV_MONTHS[i]}</span></div>`;
  }).join('');
  const past = d.years.filter(y => y.year !== d.year).map(y => `<div class="row" style="justify-content:space-between;font-size:13px;padding:3px 0"><span>${y.year}</span><span class="t-num" style="font-weight:700">${masked(y.amount)}</span></div>`).join('');
  const top = d.top.map(t => `<div class="row" style="justify-content:space-between;gap:10px;font-size:13px;padding:3px 0"><span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(t.name)}</span><span class="t-num" style="font-weight:700;flex-shrink:0">${masked(t.amount)}</span></div>`).join('');
  const vs = d.lastYear > 0 ? ` · ${masked(d.lastYear)} en ${d.year - 1}` : '';
  // Rien depuis un an : pas de « 0,00 € » au-dessus de barres vides, on dit quand date le dernier versement
  const lastYearPaid = d.years.length ? d.years[0].year : null;
  const head = d.last12 > 0
    ? `<div class="wl-amount t-num" style="font-size:26px">${masked(d.last12)}</div>
    <div class="t-sm">sur les 12 derniers mois · ${masked(d.thisYear)} en ${d.year}${vs}</div>`
    : `<div class="t-sm" style="margin-top:2px">Aucun dividende depuis 12 mois${lastYearPaid ? ` : le dernier date de ${lastYearPaid}` : ''}.</div>`;
  return `<div class="syn-card" id="syn-div">
    <div class="syn-label">Dividendes reçus</div>
    ${head}
    ${d.thisYear > 0 ? `<div class="row" style="gap:2px;margin-top:12px" role="img" aria-label="Dividendes ${d.year} par mois">${bars}</div>` : ''}
    ${top ? `<div class="t-label" style="margin-top:12px">Qui verse le plus (12 mois)</div>${top}` : ''}
    ${past ? `<div class="t-label" style="margin-top:12px">Années passées</div>${past}` : ''}
    <div class="t-sm" style="margin-top:8px;color:var(--text3)">Dividendes saisis ou importés (mouvement « Dividende »), convertis au cours du jour.</div>
  </div>`;
}
