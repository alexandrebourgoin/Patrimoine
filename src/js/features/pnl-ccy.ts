// +/- values en devise du compte : un titre en dollars sur un compte en euros, vu en euros (effet du titre + effet de change).
// Bascule mémorisée (patrimoine-pnl-view) « Devise du titre / Devise du compte » : écran du compte, fiche titre, liste des comptes.
// Coût en devise du compte : chaque achat au taux de change de son jour (historique EUR{devise}=X, gardé comme les cours sous 'FX:EUR{devise}'),
// ou au montant réellement débité quand il a été saisi dans cette devise (tx.settle). Sans historique : taux du jour, affiché « ≈ ».
// Dépend, À L'APPEL seulement, de S, FX_RATES et des helpers de mon-patrimoine.ts (getHistorySeries, saveHistory, _fetchYahooHistory).

type PnlView = 'asset' | 'account';
const PNL_VIEW_KEY = 'patrimoine-pnl-view';
function pnlView(): PnlView {
  try { return localStorage.getItem(PNL_VIEW_KEY) === 'account' ? 'account' : 'asset'; } catch (e) { return 'asset'; }
}
function pnlSetView(v: PnlView) { try { localStorage.setItem(PNL_VIEW_KEY, v); } catch (e) {} }

// ── Calcul (pur) ──
interface PnlInCcy { ccy: string; qty: number; cost: number; pru: number; value: number; pnl: number; pct: number | null; asset: number; fx: number; approx: boolean }
type FxRateOn = (from: string, to: string, day: string) => number | null;
// h : position (devise h.currency) ; ccy : devise cible ; rateOn : taux d'un jour (null si inconnu) ; today : taux du jour (1 h.currency = today ccy)
function pnlInCcy(h: Pick<AppHolding, 'currency' | 'quantity' | 'currentPrice' | 'avgBuyPrice' | 'transactions'>, ccy: string, rateOn: FxRateOn, today: number): PnlInCcy {
  const hc = h.currency || 'EUR';
  let qty = 0, cost = 0, approx = false;
  PU.sortTx(h.transactions || []).forEach(tx => {
    const t = tx as AppTransaction & { fee?: number; settle?: { ccy: string; amount: number } };
    if (t.type === 'BUY') {
      const native = t.qty * t.price + (+t.fee! > 0 ? +t.fee! : 0);
      let amt: number;
      if (t.settle && t.settle.ccy === ccy && +t.settle.amount > 0) amt = +t.settle.amount;   // montant réellement débité
      else if (hc === ccy) amt = native;
      else { const r = rateOn(hc, ccy, t.date); if (r == null) { approx = true; amt = native * today; } else amt = native * r; }
      cost += amt; qty += t.qty;
    } else if (t.type === 'SELL' && qty > 0) {
      const left = Math.max(0, qty - t.qty);
      cost = cost * left / qty; qty = left;
    }
  });
  const value = (h.quantity || 0) * (h.currentPrice || 0) * today;
  const pnl = value - cost;
  const asset = ((h.currentPrice || 0) - (h.avgBuyPrice || 0)) * (h.quantity || 0) * today;   // effet du titre, au taux du jour
  return { ccy, qty, cost, pru: qty > 0 ? cost / qty : 0, value, pnl, pct: cost > 0 ? pnl / cost * 100 : null, asset, fx: pnl - asset, approx };
}

// ── Taux de change historiques ──
const _pnlFxId = (c: string) => 'FX:EUR' + c;
// Unités de `c` pour 1 euro le jour `day` (dernier cours connu à cette date) ; null sans historique couvrant ce jour
function _pnlPerEur(c: string, day: string): number | null {
  if (c === 'EUR') return 1;
  const hist = typeof getHistorySeries === 'function' ? getHistorySeries(_pnlFxId(c)) : null;
  if (!hist) return null;
  let best: number | null = null;
  for (const p of hist.series) { if (p.d <= day) best = p.c; else break; }
  return best != null && best > 0 ? best : null;
}
const pnlFxRateOn: FxRateOn = (from, to, day) => {
  const a = _pnlPerEur(from, day), b = _pnlPerEur(to, day);
  return a != null && b != null ? b / a : null;
};
function _pnlToday(from: string, to: string) { return (FX_RATES[to] || 1) / (FX_RATES[from] || 1); }

// Historiques de change manquants : chargés une fois par devise et par session, puis l'écran est redessiné
const _pnlFxTried: Record<string, boolean> = {};
function pnlFxEnsure(pairs: readonly { hc: string; ccy: string; since: string }[]) {
  if (typeof _fetchYahooHistory !== 'function' || typeof saveHistory !== 'function') return;
  const need = new Map<string, string>();
  pairs.forEach(({ hc, ccy, since }) => [hc, ccy].forEach(c => {
    if (c === 'EUR' || _pnlFxTried[c]) return;
    const hist = getHistorySeries(_pnlFxId(c));
    if (hist && hist.series[0].d <= since) return;
    if (!need.has(c) || since < need.get(c)!) need.set(c, since);
  }));
  if (!need.size) return;
  const jobs = [...need].map(async ([c, since]) => {
    _pnlFxTried[c] = true;
    const years = (Date.now() - new Date(since + 'T00:00:00').getTime()) / (365.25 * 86400000);
    const range = years <= 0.9 ? '1y' : years <= 1.9 ? '2y' : years <= 4.9 ? '5y' : years <= 9.9 ? '10y' : 'max';
    try { const s = await _fetchYahooHistory(`EUR${c}=X`, range); if (s && s.length >= 2) { saveHistory(_pnlFxId(c), s, c); return true; } }
    catch (e) { if (typeof dbgLog === 'function') dbgLog('[ERR]', 'Change EUR' + c + ' : ' + ((e as { message?: string } | null)?.message || e)); }
    return false;
  });
  void Promise.all(jobs).then(r => { if (r.some(Boolean) && ['account', 'stock', 'comptes'].includes(S.screen)) renderScreen(S.screen); });
}

// ── Pour les écrans ──
function _pnlFirstBuy(h: AppHolding) { return PU.sortTx(h.transactions || []).find(t => t.type === 'BUY')?.date || PU.dayKey(Date.now()); }
// Position d'un compte dont la devise diffère de celle du compte
function pnlForeign(acc: AppAccount, h: AppHolding) { return (h.currency || 'EUR') !== (acc.currency || S.currency || 'EUR') && h.type !== 'Cash'; }
function pnlAccountHasForeign(acc: AppAccount) { return (acc.holdings || []).some(h => pnlForeign(acc, h) && h.quantity > 0); }
// Plus-value d'une position dans la devise de son compte (null si même devise) ; lance le chargement des taux manquants
function pnlOfHolding(acc: AppAccount, h: AppHolding): PnlInCcy | null {
  if (!pnlForeign(acc, h)) return null;
  const ccy = acc.currency || S.currency || 'EUR', hc = h.currency || 'EUR';
  pnlFxEnsure([{ hc, ccy, since: _pnlFirstBuy(h) }]);
  return pnlInCcy(h, ccy, pnlFxRateOn, _pnlToday(hc, ccy));
}
// Performance d'un compte en devise du compte (liste des comptes, vue « devise du compte ») : null si rien à convertir
function pnlAccountPct(acc: AppAccount): number | null {
  if (pnlView() !== 'account' || !pnlAccountHasForeign(acc)) return null;
  const ccy = acc.currency || S.currency || 'EUR';
  let cost = 0, pnl = 0;
  (acc.holdings || []).filter(h => h.quantity > 0 && h.type !== 'Cash').forEach(h => {
    const r = pnlOfHolding(acc, h) || pnlInCcy(h, ccy, pnlFxRateOn, 1);
    cost += r.cost; pnl += r.pnl;
  });
  return cost > 0 ? pnl / cost * 100 : null;
}

// Bascule « Devise du titre / Devise du compte » (gérée ici pour tous les écrans : clic délégué au document)
function pnlToggleHTML(accCcy?: string) {
  const v = pnlView(), b = (k: PnlView, l: string) => `<span data-pnlview="${k}" class="tap pnl-seg${v === k ? ' on' : ''}" role="button" aria-pressed="${v === k}">${l}</span>`;
  return `<div class="pnl-toggle" title="Plus-values des titres cotés dans une autre devise que le compte">${b('asset', 'Devise du titre')}${b('account', accCcy ? `Devise du compte (${esc(accCcy)})` : 'Devise du compte')}</div>`;
}
document.addEventListener('click', e => {
  const b = (e.target as HTMLElement | null)?.closest?.<HTMLElement>('[data-pnlview]');
  if (!b) return;
  const v: PnlView = b.dataset.pnlview === 'account' ? 'account' : 'asset';
  if (v === pnlView()) return;
  pnlSetView(v);
  if (['account', 'stock', 'comptes'].includes(S.screen)) renderScreen(S.screen);
});

// Ligne d'une position (écran du compte) : % de plus-value dans la vue choisie
function pnlRowPctHTML(acc: AppAccount, h: AppHolding) {
  const r = pnlView() === 'account' ? pnlOfHolding(acc, h) : null;
  const pct = r && r.pct != null ? r.pct : h.pnlPct;
  return `<div style="font-size:12px;font-weight:700;flex-shrink:0" class="${pctClass(pct)}"${r ? ` title="En ${esc(r.ccy)}, change compris"` : ''}>${r && r.approx ? '≈ ' : ''}${fmtPct(pct)}</div>`;
}
// Écran du compte : bascule au-dessus des positions, s'il y a un titre coté dans une autre devise
function pnlHoldsToggleMount(el: HTMLElement, acc: AppAccount) {
  if (!pnlAccountHasForeign(acc) || el.querySelector('.pnl-toggle')) return;
  el.insertAdjacentHTML('afterbegin', `<div class="pnl-toggle-row">${pnlToggleHTML(acc.currency || S.currency)}</div>`);
}
// Fiche titre : plus-value en devise du compte, décomposée en effet du titre et effet de change
function pnlStockHTML(acc: AppAccount, h: AppHolding) {
  if (!pnlForeign(acc, h) || !(h.quantity > 0)) return '';
  const ccy = acc.currency || S.currency || 'EUR';
  if (pnlView() !== 'account') return `<div class="pnl-stock" style="grid-column:1/-1">${pnlToggleHTML(ccy)}</div>`;
  const r = pnlOfHolding(acc, h)!, ap = r.approx ? '≈ ' : '';
  const m = (v: number) => maskedNative(v, ccy), sg = (v: number) => (v >= 0 ? '+' : '');
  return `<div class="pnl-stock" style="grid-column:1/-1">
    ${pnlToggleHTML(ccy)}
    <div class="pnl-grid">
      <div><div class="t-label">PRU (${esc(ccy)})</div><div class="metric-val t-num">${ap}${maskedNative(r.pru, ccy)}</div></div>
      <div><div class="t-label">Investi (${esc(ccy)})</div><div class="metric-val t-num">${ap}${m(r.cost)}</div></div>
      <div><div class="t-label">P&amp;L latent (${esc(ccy)})</div><div class="metric-val t-num ${r.pnl >= 0 ? 't-gain' : 't-loss'}">${ap}${sg(r.pnl)}${m(r.pnl)}${r.pct != null ? ` <span style="font-size:12px">${fmtPct(r.pct)}</span>` : ''}</div></div>
    </div>
    <div class="t-sm" style="margin-top:6px">dont titre ${sg(r.asset)}${m(r.asset)} · dont change ${sg(r.fx)}${m(r.fx)}</div>
    ${r.approx ? '<div class="t-sm" style="margin-top:4px">≈ Historique des taux de change incomplet : taux du jour pour certains achats.</div>' : ''}
  </div>`;
}
