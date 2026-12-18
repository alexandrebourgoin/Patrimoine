import { describe, it, expect, vi } from 'vitest';
import { loadClassic } from '../helpers/load-classic.js';
import { appFmt } from '../helpers/app-fmt.js';
import { parseHTML } from '../helpers/mini-dom.js';

// Fiche d'un titre détenu (js/screens/stock.ts) et fiche d'un titre suivi (js/screens/watch.ts) : le HTML réellement produit
// (chiffres, états, confidentialité, échappement) puis les clics attachés par SCREEN_BIND sur ce HTML.
// Graphiques et récupération de cours : doublures qui enregistrent leurs appels (testés ailleurs).

const txCheck = loadClassic('js/features/transaction-check.ts', { globals: { fmtDate: s => globalThis.PU.fmtDate(s) }, exports: ['txCheckDelete'] });
const buy = (qty, price, date = '2024-01-10') => ({ date, type: 'BUY', qty, price });
const sell = (qty, price, date = '2024-06-10') => ({ date, type: 'SELL', qty, price });
const div = (qty, price, date = '2024-09-10') => ({ date, type: 'DIV', qty, price });

function makeStock({ h = {}, S: s = {}, src = null, hist = null, accExtra = {} } = {}) {
  const hold = { id: 'h1', ticker: 'MC', name: 'LVMH', type: 'Action', country: 'France', sector: 'Luxe', currency: 'EUR', quantity: 10, avgBuyPrice: 100, currentPrice: 120,
    value: 1200, transactions: [buy(10, 100)], ...h };
  const acc = { id: 'a1', name: 'Mon PEA', currency: 'EUR', value: 1200, holdings: [hold], ...accExtra };
  const S = { accounts: [acc], accountId: 'a1', holdingId: 'h1', currency: 'EUR', privacy: false, watchlist: [], stockPeriod: undefined, ...s };
  const fm = appFmt(S), calls = [], rec = n => vi.fn((...a) => { calls.push([n, ...a]); });
  const confirms = [];
  const g = {
    S, ...fm, SCREEN_BIND: {}, chartWidth: () => 360, backBarHTML: l => `<div class="back-bar"><div id="js-back">${l}</div></div>`,
    getHistorySeries: () => hist, symbolSourceInfo: () => src, stockChartSvg: vi.fn((hh, w, ch, p) => `<svg data-period="${p}" data-w="${w}"></svg>`),
    txCheckDelete: txCheck.txCheckDelete, haptic: rec('haptic'), toast: rec('toast'), saveAccounts: rec('saveAccounts'), refreshMain: rec('refreshMain'),
    renderScreen: rec('renderScreen'), back: rec('back'), fetchTickerPrice: rec('fetchTickerPrice'), fetchTickerHistory: rec('fetchTickerHistory'),
    openSymbolSheet: rec('openSymbolSheet'), openEditHolding: rec('openEditHolding'), openAddOrder: rec('openAddOrder'), openEditTx: rec('openEditTx'),
    initStockChart: rec('initStockChart'), attachChartFs: rec('attachChartFs'), openConfirm: (msg, fn) => confirms.push({ msg, fn }),
  };
  const m = loadClassic('js/screens/stock.ts', { globals: g, exports: ['renderStock'] });
  const t = { S, acc, h: hold, calls, confirms, g, names: () => calls.map(c => c[0]), ...m };
  t.mount = () => { t.html = m.renderStock(); t.el = parseHTML(t.html); g.SCREEN_BIND.stock(t.el, 'stock'); return t; };
  return t;
}

// ═══════════════════════════════════════════════
describe('fiche d\'un titre : affichage', () => {
  it('compte ou position introuvable : écran vide', () => {
    expect(makeStock({ S: { accountId: 'zz' } }).renderStock()).toBe('');
    expect(makeStock({ S: { holdingId: 'zz' } }).renderStock()).toBe('');
  });
  it('en-tête : nom du compte (échappé) pour le retour, ticker, nom du titre, cours, type · pays · secteur', () => {
    const t = makeStock({ accExtra: { name: 'A<b>' }, h: { name: '<img src=x onerror=1>' } }); const html = t.renderStock();
    expect(html).toContain('A&lt;b&gt;');
    expect(html).not.toContain('<img src=x');
    expect(html).toContain('<div class="stock-ticker-badge">MC</div>');
    expect(html).toContain('Action · France · Luxe');
    expect(html).toContain(t.g.fmtNative(120, 'EUR'));
  });
  it('devise du titre différente de celle de l\'appli : la devise est rappelée sur le badge et un P&L converti s\'ajoute', () => {
    const usd = makeStock({ h: { currency: 'USD', avgBuyPrice: 100, currentPrice: 110, pnlRef: 55.5 } }).renderStock();
    expect(usd).toContain('<span style="font-size:10px;opacity:.7">USD</span>');
    expect(usd.match(/P&amp;L latent \(EUR\)/g)).toHaveLength(1);   // la ligne convertie (S.currency)
    expect(usd.match(/P&amp;L latent \(USD\)/g)).toHaveLength(1);   // la ligne en devise du titre
    expect(usd).toContain('PRU (USD)');
    const eur = makeStock().renderStock();
    expect(eur).not.toContain('opacity:.7');
    expect(eur.match(/P&amp;L latent \(EUR\)/g)).toHaveLength(1);   // seulement la ligne native : pas de doublon converti
  });
  it('P&L converti : valeur calculée (taux de change) quand la position n\'en porte pas', () => {
    const t = makeStock({ h: { currency: 'USD', avgBuyPrice: 100, currentPrice: 110, quantity: 10 } });
    expect(t.renderStock()).toContain('+' + t.g.fmtCur(100 / 1.08));
  });
  it('performance : ▲ gain / ▼ perte avec le pourcentage en valeur absolue ; PRU nul → 0 %', () => {
    expect(makeStock({ h: { value: 1200 } }).renderStock()).toContain('badge up">▲ 20.00%');
    const loss = makeStock({ h: { value: 800 } }).renderStock();
    expect(loss).toContain('badge dn">▼ 20.00%');
    const free = makeStock({ h: { avgBuyPrice: 0, value: 50 } }).renderStock();
    expect(free).toContain('badge up">▲ 0.00%');
  });
  it('indicateurs : quantité, investi, valeur, P&L latent en devise du titre', () => {
    const html = makeStock().renderStock();
    expect(html).toContain('<div class="metric-val">10</div>');
    expect(html).toContain(`Investi (EUR)</div><div class="metric-val t-num">${globalThis.PU.fmtNative(1000, 'EUR')}`);
    expect(html).toMatch(/P&amp;L latent \(EUR\)<\/div><div class="metric-val t-gain t-num">\+/);
    expect(html).toMatch(/Valeur \(EUR\)<\/div><div class="metric-val t-num">[^<]*1[^<]*200/);
  });
  it('P&L réalisé et dividendes : affichés seulement s\'il y en a', () => {
    const none = makeStock().renderStock();
    expect(none).not.toContain('P&amp;L réalisé');
    expect(none).not.toContain('Dividendes perçus');
    const some = makeStock({ h: { quantity: 5, transactions: [buy(10, 100), sell(5, 130), div(5, 2)] } }).renderStock();
    expect(some).toContain('P&amp;L réalisé (EUR)');
    expect(some).toMatch(/Dividendes perçus \(EUR\)<\/div><div class="metric-val t-gain t-num">\+/);
  });
  it('confidentialité : montants masqués partout, pourcentage et quantité restent lisibles', () => {
    const html = makeStock({ S: { privacy: true }, h: { transactions: [buy(10, 100), div(10, 2)] } }).renderStock();
    expect(html).toContain('● ● ●');
    expect(html).not.toContain(globalThis.PU.fmtNative(1000, 'EUR'));
    expect(html).toContain('20.00%');
  });
  it('mouvements : du plus récent au plus ancien, avec leur numéro d\'origine, libellé, signe et montant', () => {
    const t = makeStock({ h: { quantity: 5, transactions: [buy(10, 100, '2024-01-10'), sell(5, 130, '2024-06-10'), div(5, 2, '2024-09-10')] } });
    const dom = parseHTML(t.renderStock());
    const items = dom.querySelectorAll('.tx-item');
    expect(items.map(i => i.dataset.txidx)).toEqual(['2', '1', '0']);
    expect(items.map(i => i.querySelector('.tx-dot').textContent)).toEqual(['DIV', 'VTE', 'ACH']);
    expect(items[0].textContent).toContain('Dividende');
    expect(items[0].textContent).toContain('+');
    expect(items[1].textContent).toMatch(/Vente/);
    expect(items[2].textContent).toMatch(/Achat/);
    expect(items[2].textContent).toContain('-' + t.g.fmtNative(1000, 'EUR'));
    expect(dom.querySelector('#js-add-tx')).toBeTruthy();
  });
  it('favori : étoile « Ajouter » ou « Retirer » selon la liste de suivi', () => {
    expect(makeStock().renderStock()).toContain('title="Ajouter aux favoris"');
    expect(makeStock({ S: { watchlist: [{ ticker: 'MC' }] } }).renderStock()).toContain('title="Retirer des favoris"');
  });
  it('courbe : « ● réel » si l\'historique réel est récupéré, « ○ estimé » sinon ; période MAX par défaut', () => {
    expect(makeStock().renderStock()).toContain('○ estimé');
    expect(makeStock({ hist: { fetchedAt: Date.now() } }).renderStock()).toContain('● réel');
    const t = makeStock({ S: { stockPeriod: '6M' } }); const html = t.renderStock();
    expect(html).toContain('<div class="hperiod on" data-speriod="6M">');
    expect(html).toContain('<div class="hperiod" data-speriod="MAX">');
    expect(t.g.stockChartSvg).toHaveBeenCalledWith(expect.objectContaining({ ticker: 'MC' }), 360, 120, '6M');
    expect(makeStock().renderStock()).toContain('<div class="hperiod on" data-speriod="MAX">');
  });
  it('source du cours : rien si aucune info ; ⚠ pour un cours non synchronisé ; lien d\'action échappé', () => {
    expect(makeStock().renderStock()).not.toContain('sym-src');
    expect(makeStock({ src: { state: 'live', text: 'Cotation : MC.PA', action: 'Changer de titre' } }).renderStock()).toContain('<div class="sym-src live">Cotation : MC.PA · <span id="js-sym-find"');
    const st = makeStock({ src: { state: 'stale', text: 'Cours <non> sync', action: 'Trouver le cours' } }).renderStock();
    expect(st).toContain('sym-src stale">⚠ Cours &lt;non&gt; sync');
  });
});

describe('fiche d\'un titre : actions', () => {
  it('retour, actualiser le cours, récupérer l\'historique, modifier, ajouter un mouvement : appellent les bons services avec les bons identifiants', () => {
    const t = makeStock().mount();
    t.el.querySelector('#js-back').click();
    t.el.querySelector('#js-ticker-refresh').click();
    t.el.querySelector('#js-ticker-history').click();
    t.el.querySelector('#js-edit-holding').click();
    t.el.querySelector('#js-add-tx').click();
    expect(t.calls.filter(c => !['initStockChart', 'attachChartFs'].includes(c[0])).map(c => (c[0] === 'back' ? ['back'] : c))).toEqual([
      ['back'], ['fetchTickerPrice', 'MC', 'a1', 'h1'], ['fetchTickerHistory', 'MC', 'a1', 'h1'], ['openEditHolding', 'a1', 'h1'], ['openAddOrder', 'a1', 'h1']]);
  });
  it('le graphique interactif est branché à l\'ouverture', () => {
    const t = makeStock().mount();
    expect(t.names().slice(0, 2)).toEqual(['initStockChart', 'attachChartFs']);
    expect(t.calls[0][2]).toMatchObject({ id: 'h1' });
    expect(t.calls[1].slice(2)).toEqual(['stock']);
  });
  it('« Trouver le cours » : fenêtre de cotation ; si le titre est déjà synchronisé (live), elle s\'ouvre en mode « changer de titre »', () => {
    const a = makeStock({ src: { state: 'stale', text: 't', action: 'a' } }).mount();
    a.el.querySelector('#js-sym-find').click();
    expect(a.calls.find(c => c[0] === 'openSymbolSheet').slice(1)).toEqual([a.acc, a.h, '']);
    const b = makeStock({ src: { state: 'live', text: 't', action: 'a' } }).mount();
    b.el.querySelector('#js-sym-find').click();
    expect(b.calls.find(c => c[0] === 'openSymbolSheet')[3]).toBe('retitle');
  });
  it('changer de période : mémorisée, courbe redessinée sur la nouvelle période, bouton allumé, graphique ré-attaché', () => {
    const t = makeStock().mount(); t.calls.length = 0;
    t.el.querySelector('[data-speriod="1M"]').click();
    expect(t.S.stockPeriod).toBe('1M');
    const wrap = t.el.querySelector('#js-stock-chart-wrap');
    expect(wrap.innerHTML).toContain('data-period="1M"');
    expect(wrap.innerHTML).toContain('id="js-stock-chart-tip"');
    expect(t.names()).toEqual(['initStockChart', 'attachChartFs']);
    expect(t.el.querySelector('[data-speriod="1M"]').classList.contains('on')).toBe(true);
    expect(t.el.querySelector('[data-speriod="MAX"]').classList.contains('on')).toBe(false);
  });
  it('étoile : ajoute le titre aux favoris (cours, devise, variation du compte), retentit, redessine', () => {
    const t = makeStock({ accExtra: { change1d: 1.5 }, h: { currency: undefined } }).mount(); t.calls.length = 0;
    t.el.querySelector('#js-watch-toggle').click();
    expect(t.S.watchlist).toEqual([{ ticker: 'MC', name: 'LVMH', price: 120, change1d: 1.5, currency: 'EUR' }]);
    expect(t.calls.map(c => c[0])).toEqual(['haptic', 'toast', 'saveAccounts', 'refreshMain', 'renderScreen']);
    expect(t.calls[0][1]).toBe(12);
    expect(t.calls[1][1]).toBe('MC ajouté aux favoris ⭐');
    expect(t.calls.at(-1)[1]).toBe('stock');
  });
  it('étoile : retirer un titre suivi demande confirmation, puis le retire (vibration plus courte), sans toucher aux autres', () => {
    const t = makeStock({ S: { watchlist: [{ ticker: 'AI' }, { ticker: 'MC' }] } }).mount(); t.calls.length = 0;
    t.el.querySelector('#js-watch-toggle').click();
    expect(t.S.watchlist).toHaveLength(2);   // rien avant la confirmation
    expect(t.confirms).toHaveLength(1);
    expect(t.confirms[0].msg).toContain('des favoris ? Son cours ne sera plus suivi');
    t.confirms[0].fn();
    expect(t.S.watchlist).toEqual([{ ticker: 'AI' }]);
    expect(t.calls[0]).toEqual(['haptic', 6]);
    expect(t.calls[1][1]).toBe('MC retiré des favoris');
  });
  it('✏️ d\'un mouvement : ouvre sa modification avec son numéro d\'origine', () => {
    const t = makeStock({ h: { quantity: 5, transactions: [buy(10, 100), sell(5, 130)] } }).mount(); t.calls.length = 0;
    t.el.querySelector('.tx-edit-btn[data-txidx="0"]').click();
    expect(t.calls).toEqual([['openEditTx', 'a1', 'h1', 0]]);
  });
  it('🗑 : demande confirmation avec le type et la date ; confirmé → mouvement retiré, position et compte recalculés, écrans redessinés', () => {
    const t = makeStock({ h: { quantity: 15, transactions: [buy(10, 100), buy(5, 110, '2024-03-01')] } }).mount(); t.calls.length = 0;
    t.el.querySelector('.tx-del-btn[data-txidx="1"]').click();
    expect(t.confirms).toHaveLength(1);
    expect(t.confirms[0].msg).toBe('Supprimer ce achat du ' + globalThis.PU.fmtDate('2024-03-01') + ' ?');
    expect(t.h.transactions).toHaveLength(2);
    t.confirms[0].fn();
    expect(t.h.transactions).toEqual([buy(10, 100)]);
    expect(t.h.quantity).toBe(10);
    expect(t.acc.value).toBeGreaterThan(0);
    expect(t.calls.map(c => c[0])).toEqual(['renderScreen', 'refreshMain', 'toast']);
    expect(t.calls[2][1]).toBe('Mouvement supprimé');
  });
  it('🗑 d\'un achat dont dépend une vente ultérieure : refusé avec le motif, sans confirmation', () => {
    const t = makeStock({ h: { quantity: 5, transactions: [buy(10, 100), sell(5, 130)] } }).mount(); t.calls.length = 0;
    t.el.querySelector('.tx-del-btn[data-txidx="0"]').click();
    expect(t.confirms).toHaveLength(0);
    expect(t.calls[0][1]).toMatch(/^Suppression impossible : la vente du .* dépasserait/);
    expect(t.h.transactions).toHaveLength(2);
  });
  it('libellé de confirmation : vente, dividende', () => {
    const t = makeStock({ h: { quantity: 5, transactions: [buy(10, 100), sell(5, 130), div(5, 2)] } }).mount();
    t.el.querySelector('.tx-del-btn[data-txidx="2"]').click();
    t.el.querySelector('.tx-del-btn[data-txidx="1"]').click();
    expect(t.confirms.map(c => c.msg.split(' du ')[0])).toEqual(['Supprimer ce dividende', 'Supprimer ce vente']);
  });
  it('clic dans la liste hors boutons : rien', () => {
    const t = makeStock().mount(); t.calls.length = 0;
    t.el.querySelector('.tx-item').click();
    expect(t.calls).toEqual([]);
  });
});

// ═══════════════════════════════════════════════
// Série déterministe : monte linéairement d'un point de départ (plus bas pour une période plus longue) jusqu'au cours courant
const DAYS = { '1S': 7, '1M': 30, '3M': 90, '6M': 182, '1A': 365 };
const ramp = (price, days) => { const start = price * (1 - days / 1000); return Array.from({ length: days }, (_, i) => start + (price - start) * i / (days - 1)); };
const W = { ticker: 'NVDA', name: 'Nvidia <Corp>', price: 120, change1d: 2.5, currency: 'USD' };
function makeWatch({ w = {}, S: s = {}, hist = null, DB = {} } = {}) {
  const watch = { ...W, ...w };
  const S = { watchlist: [watch], watchTicker: 'NVDA', currency: 'EUR', watchPeriod: undefined, ...s };
  const fm = appFmt(S), calls = [], rec = n => vi.fn((...a) => { calls.push([n, ...a]); });
  const confirms = [];
  const gen = vi.fn((tk, price, period) => { const days = DAYS[period] || 90; return { pts: ramp(price, days), startDate: new Date(2026, 0, 1), days, real: false }; });
  const g = {
    S, ...fm, SCREEN_BIND: {}, chartWidth: () => 360, backBarHTML: l => `<div class="back-bar"><div id="js-back">${l ?? 'Retour'}</div></div>`,
    getHistorySeries: () => hist, genWatchHistory: gen, watchChartSvg: vi.fn((pts, w, h, cur) => `<svg data-n="${pts.length}" data-cur="${cur}"></svg>`),
    SECURITIES_DB: DB, back: rec('back'), toast: rec('toast'), saveData: rec('saveData'), refreshMain: rec('refreshMain'),
    fetchWatchPrice: rec('fetchWatchPrice'), fetchWatchHistory: rec('fetchWatchHistory'), initWatchChart: rec('initWatchChart'), attachChartFs: rec('attachChartFs'),
    openConfirm: (msg, fn) => confirms.push({ msg, fn }),
  };
  const m = loadClassic('js/screens/watch.ts', { globals: g, exports: ['renderWatchStock'] });
  const t = { S, calls, confirms, g, gen, ...m };
  t.mount = () => { t.html = m.renderWatchStock(); t.el = parseHTML(t.html); g.SCREEN_BIND.watchstock(t.el, 'watchstock'); return t; };
  return t;
}

describe('fiche d\'un titre suivi : affichage', () => {
  it('titre retiré entre-temps : seule la barre de retour s\'affiche', () => {
    const t = makeWatch({ S: { watchTicker: 'ZZ' } });
    expect(t.renderWatchStock()).toContain('id="js-back"');
    expect(t.renderWatchStock()).not.toContain('stock-hero');
  });
  it('en-tête : ticker, nom échappé, cours en devise, variation du jour (▲ vert / ▼ rouge) et son montant', () => {
    const t = makeWatch(); const html = t.renderWatchStock();
    expect(html).toContain('Titres suivis');
    expect(html).toContain('Nvidia &lt;Corp&gt;');
    expect(html).toContain(t.g.fmtNative(120, 'USD'));
    expect(html).toContain('badge up">▲ 2.50%');
    expect(html).toContain('+' + t.g.fmtNative(3, 'USD'));
    const dn = makeWatch({ w: { change1d: -4 } }).renderWatchStock();
    expect(dn).toContain('badge dn">▼ 4.00%');
    expect(dn).toContain('color:var(--loss)">' + globalThis.PU.fmtNative(4.8, 'USD'));
    expect(dn).not.toContain('+' + globalThis.PU.fmtNative(4.8, 'USD'));
  });
  it('devise : celle du titre, sinon celle de la base des titres, sinon EUR', () => {
    expect(makeWatch({ w: { currency: undefined }, DB: { NVDA: { currency: 'USD', type: 'Action', country: 'USA', sector: 'Tech' } } }).renderWatchStock()).toContain(globalThis.PU.fmtNative(120, 'USD'));
    expect(makeWatch({ w: { currency: undefined } }).renderWatchStock()).toContain(globalThis.PU.fmtNative(120, 'EUR'));
  });
  it('fiche de la base des titres : type · pays · secteur ; absente : rien', () => {
    expect(makeWatch({ DB: { NVDA: { type: 'Action', country: 'USA', sector: 'Tech', currency: 'USD' } } }).renderWatchStock()).toContain('Action · USA · Tech');
    expect(makeWatch().renderWatchStock()).not.toContain('t-sm">Action');
  });
  it('périodes : 3 mois par défaut, la période choisie est allumée ; courbe demandée sur cette période', () => {
    const t = makeWatch(); const html = t.renderWatchStock();
    expect(html).toContain('<div class="hperiod on" data-wperiod="3M">');
    expect(parseHTML(html).querySelectorAll('[data-wperiod]').map(e => e.dataset.wperiod)).toEqual(['1S', '1M', '3M', '6M', '1A']);
    expect(t.gen).toHaveBeenCalledWith('NVDA', 120, '3M');
    expect(makeWatch({ S: { watchPeriod: '1A' } }).renderWatchStock()).toContain('<div class="hperiod on" data-wperiod="1A">');
  });
  it('performance de la période : écart premier/dernier point en %, signe et couleur', () => {
    const html = makeWatch().renderWatchStock();
    const p = ramp(120, 90);
    expect(html).toContain('id="js-watch-period-perf" style="font-size:13px;font-weight:800;color:var(--gain)">+' + ((p[89] - p[0]) / p[0] * 100).toFixed(2) + '%');
  });
  it('performances YTD, 1, 3, 6 mois : calculées sur l\'année de points ; 52 semaines haut et bas', () => {
    const html = makeWatch().renderWatchStock();   // 1A : 365 points, 120-364 … 120
    const full = ramp(120, 365);
    const perf = d => ((full[364] - full[Math.max(0, 364 - Math.min(d, 364))]) / full[Math.max(0, 364 - Math.min(d, 364))] * 100);
    expect(html).toContain('+' + perf(30).toFixed(2) + '%');
    expect(html).toContain('+' + perf(90).toFixed(2) + '%');
    expect(html).toContain('+' + perf(182).toFixed(2) + '%');
    const metric = l => parseHTML(html).querySelectorAll('.metric').find(m => m.querySelector('.t-label').textContent === l).querySelector('.metric-val').textContent;
    expect(metric('52 sem. haut')).toBe(globalThis.PU.fmtNative(120, 'USD'));
    expect(metric('52 sem. bas')).toBe(globalThis.PU.fmtNative(full[0], 'USD'));
    expect(metric('1 mois')).toBe('+' + perf(30).toFixed(2) + '%');
  });
  it('performance négative : signe « - » sans « + » et couleur de perte', () => {
    const t = makeWatch();
    t.g.genWatchHistory.mockImplementation((tk, price, period) => ({ pts: [200, 150, 100], startDate: new Date(2026, 0, 1) }));
    const html = t.renderWatchStock();
    expect(html).toContain('color:var(--loss)">-50.00%');
    expect(html).toContain('t-loss t-num">-50.00%');
  });
  it('« ● réel » si l\'historique réel est récupéré, sinon « ○ estimé »', () => {
    expect(makeWatch().renderWatchStock()).toContain('○ estimé');
    expect(makeWatch({ hist: { fetchedAt: Date.now() } }).renderWatchStock()).toContain('● réel');
  });
});

describe('fiche d\'un titre suivi : actions', () => {
  it('retour, actualiser le cours, récupérer l\'historique', () => {
    const t = makeWatch().mount(); t.calls.length = 0;
    t.el.querySelector('#js-back').click();
    t.el.querySelector('#js-watch-ticker-refresh').click();
    t.el.querySelector('#js-watch-ticker-history').click();
    expect(t.calls.map(c => (c[0] === 'back' ? ['back'] : c))).toEqual([['back'], ['fetchWatchPrice', 'NVDA'], ['fetchWatchHistory', 'NVDA']]);
  });
  it('sans titre sélectionné : actualiser et historique ne font rien', () => {
    const t = makeWatch().mount(); t.S.watchTicker = null; t.calls.length = 0;
    t.el.querySelector('#js-watch-ticker-refresh').click();
    t.el.querySelector('#js-watch-ticker-history').click();
    expect(t.calls).toEqual([]);
  });
  it('graphique interactif branché à l\'ouverture sur la période courante', () => {
    const t = makeWatch({ S: { watchPeriod: '1M' } }).mount();
    expect(t.calls.map(c => c[0])).toEqual(['initWatchChart', 'attachChartFs']);
    expect(t.calls[0][2]).toHaveLength(30);
    expect(t.calls[0][4]).toBe('USD');
    expect(t.calls[1].slice(2)).toEqual(['watch']);
  });
  it('changer de période : courbe, performance et date de début remplacées sur place, bouton allumé', () => {
    const t = makeWatch().mount(); t.calls.length = 0;
    t.el.querySelector('[data-wperiod="1M"]').click();
    expect(t.S.watchPeriod).toBe('1M');
    expect(t.el.querySelector('#js-watch-chart-wrap').innerHTML).toContain('data-n="30"');
    expect(t.el.querySelector('#js-watch-chart-wrap').innerHTML).toContain('id="watch-chart-tip"');
    const p = ramp(120, 30), pct = ((p[29] - p[0]) / p[0] * 100).toFixed(2);
    const perf = t.el.querySelector('#js-watch-period-perf');
    expect(perf.textContent).toBe('+' + pct + '%');
    expect(perf.style.color).toBe('var(--gain)');
    expect(t.el.querySelector('#js-watch-date-start').textContent).toMatch(/2026/);
    expect(t.el.querySelector('[data-wperiod="1M"]').classList.contains('on')).toBe(true);
    expect(t.el.querySelector('[data-wperiod="3M"]').classList.contains('on')).toBe(false);
    expect(t.calls.map(c => c[0])).toEqual(['initWatchChart', 'attachChartFs']);
  });
  it('changer de période sur une performance négative : texte sans « + », couleur de perte', () => {
    const t = makeWatch().mount();
    t.g.genWatchHistory.mockImplementation(() => ({ pts: [100, 80], startDate: new Date(2026, 0, 1) }));
    t.el.querySelector('[data-wperiod="1S"]').click();
    expect(t.el.querySelector('#js-watch-period-perf').textContent).toBe('-20.00%');
    expect(t.el.querySelector('#js-watch-period-perf').style.color).toBe('var(--loss)');
  });
  it('titre disparu de la liste pendant l\'écran : changer de période ne plante pas et ne change rien d\'autre', () => {
    const t = makeWatch().mount(); t.S.watchlist = []; t.calls.length = 0;
    expect(() => t.el.querySelector('[data-wperiod="1A"]').click()).not.toThrow();
    expect(t.calls).toEqual([]);
  });
  it('retirer : confirmation nommant le ticker ; confirmé → retiré de la liste, sauvegardé, retour, écrans redessinés, message avec le nom', () => {
    const t = makeWatch({ S: { watchlist: [W, { ticker: 'AI', name: 'Air Liquide', price: 1, change1d: 0 }] } }).mount(); t.calls.length = 0;
    t.el.querySelector('#js-watch-remove').click();
    expect(t.confirms[0].msg).toBe('Retirer NVDA de la liste de suivi ?');
    expect(t.S.watchlist).toHaveLength(2);
    t.confirms[0].fn();
    expect(t.S.watchlist.map(w => w.ticker)).toEqual(['AI']);
    expect(t.calls.map(c => c[0])).toEqual(['saveData', 'back', 'refreshMain', 'toast']);
    expect(t.calls[3][1]).toBe('Nvidia <Corp> retiré de la liste');
  });
});
