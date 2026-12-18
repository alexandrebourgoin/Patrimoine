import { describe, it, expect, vi, afterEach } from 'vitest';
import { loadClassic } from '../helpers/load-classic.js';
import { appFmt } from '../helpers/app-fmt.js';
import { parseHTML, El } from '../helpers/mini-dom.js';

// Écran « Non synchro » (liste, actualisation, ouverture d'une position) et fenêtre « Trouver le cours » / « Changer de titre » :
// js/screens/stale.ts. Règles pures (priceStale, symbolRetitle, symboles mémorisés) : les VRAIS fichiers ; réseau, fenêtres et
// écrans : doublures. Complète stale.test.js (règles de péremption, libellés) sans le dupliquer.

const sec = loadClassic('js/data/securities.ts', { exports: ['SECURITIES_DB'] });
const rules = loadClassic('js/features/account-rules.ts', { exports: ['assetTypeError'] });
const PEA = "Plan d'Épargne en Actions (PEA)", CTO = 'Compte-Titres Ordinaire';
const NOW = new Date(2026, 5, 15, 12).getTime();
const DAY = 86400000;
const hold = (o = {}) => ({ id: 'h1', ticker: 'ZZUS', name: 'Zed Corp', type: 'Action', currency: 'EUR', country: 'France', sector: 'Tech', quantity: 4, avgBuyPrice: 10, currentPrice: 12,
  value: 48, transactions: [{ date: '2025-01-01', type: 'BUY', qty: 4, price: 10 }], ...o });

function make({ accounts, S: s = {}, hidden = false, extra = {} } = {}) {
  const accs = accounts ?? [{ id: 'a1', name: 'CTO <ibkr>', type: CTO, currency: 'EUR', value: 48, holdings: [hold({ _stale: true, quoteAt: NOW - 9 * DAY }), hold({ id: 'h2', ticker: 'FUND', name: 'Fonds 3P', manualPrice: true, manualAt: NOW - 40 * DAY, currentPrice: 100 })] },
    { id: 'a2', name: 'PEA', type: PEA, currency: 'EUR', value: 48, holdings: [hold({ id: 'h3', _stale: true })] }];
  const S = { accounts: accs, screen: 'stale', currency: 'EUR', privacy: false, isDemo: false, watchlist: [], ...s };
  const fm = appFmt(S), calls = [], rec = n => vi.fn((...a) => { calls.push([n, ...a]); });
  const store = {}; const localStorage = { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } };
  const symbols = loadClassic('js/features/symbols.ts', { globals: { S, localStorage, ...sec }, exports: ['symbolEntry', 'symbolRetitle', 'symbolUser', 'symbolSet', 'symbolQuery', 'manualPriceDue', 'manualAgeLabel'] });
  const els = {}; const el = id => (els[id] ??= new El('div', { id }));
  ['sym-bg', 'sym-sheet', 'sym-title', 'sym-sub', 'sym-q', 'sym-manual', 'sym-manual-ccy', 'sym-manual-box', 'sym-list', 'sym-go', 'sym-manual-ok', 'sym-open', 'sym-close'].forEach(el);
  const doc = { getElementById: el, hidden, addEventListener: vi.fn((t, f) => { doc.handlers[t] = f; }), handlers: {} };
  const confirms = [], registered = [], intervals = [], NAV_BADGES = {}, HOME_WATCH = {}, SCREEN_BIND = {};
  const g = {
    S, ...fm, ...sec, ...symbols, assetTypeError: rules.assetTypeError, document: doc, NAV_BADGES, HOME_WATCH, SCREEN_BIND, setInterval: (f, ms) => intervals.push([f, ms]),
    priceStale: h => !!h._stale, staleHoldings: () => S.accounts.flatMap(acc => acc.holdings.filter(h => h._stale).map(h => ({ acc, h }))),
    priceAgeLabel: ts => (ts ? 'il y a ' + Math.round((NOW - ts) / DAY) + ' j' : 'Date de cotation inconnue'),
    symbolSearch: vi.fn(async () => []), symbolSearchAll: vi.fn(async () => []), fetchLivePrices: vi.fn(async () => {}),
    // cours d'un titre demandé directement (symbolRefreshNow) : réponse réglable par test
    _fetchSinglePrice: vi.fn(async () => ({ price: null, quoteAt: null })), yahooSymbolFor: (t, y) => y || t + '.PA', cgIdFor: () => null,
    isManualPrice: h => h.manualPrice === true, recalcHolding: h => { h.value = (h.quantity || 0) * h.currentPrice; }, accTotal: a => a.holdings.reduce((x, h) => x + (h.value || 0), 0),
    back: rec('back'), go: rec('go'), toast: rec('toast'), saveAccounts: rec('saveAccounts'), refreshMain: rec('refreshMain'), renderNav: rec('renderNav'), renderScreen: rec('renderScreen'),
    openConfirm: (m, f, label, cancel) => confirms.push({ m, f, label, cancel }), registerModal: (id, fn) => registered.push([id, fn]),
  };
  const m = loadClassic('js/screens/stale.ts', { globals: { ...g, ...extra }, exports: ['renderStale', 'manualDueHoldings', 'refreshStaleBadge', 'staleSymbolHint', 'staleRowHTML', 'openSymbolSheet', 'closeSymbolSheet',
    'symbolResultsHTML', 'symbolSheetSearch', 'symbolSheetPick', 'symbolSheetManual', 'cur: () => _sym'] });
  const t = { S, calls, els, confirms, registered, intervals, doc, NAV_BADGES, HOME_WATCH, SCREEN_BIND, g, symbols, store, ...m, names: () => calls.map(c => c[0]), lookup: id => accs.flatMap(a => a.holdings).find(h => h.id === id) };
  t.open = (accId = 'a1', holdId = 'h1', mode) => { const a = S.accounts.find(x => x.id === accId); t.openSymbolSheet(a, a.holdings.find(h => h.id === holdId), mode); };
  t.shown = () => els['sym-sheet'].classList.contains('show');
  t.mount = () => { t.html = m.renderStale(); t.el = parseHTML(t.html); SCREEN_BIND.stale(t.el); return t; };
  return t;
}
const settle = () => new Promise(r => setTimeout(r, 0));
afterEach(() => { vi.useRealTimers(); });
const fake = () => { vi.useFakeTimers({ toFake: ['Date', 'setTimeout'] }); vi.setSystemTime(NOW); };
const cand = (o = {}) => ({ kind: 'yahoo', id: 'ZZUS.PA', ticker: 'ZZUS', name: 'Zed Corp (ZZUS)', place: 'Paris', currency: 'EUR', type: 'Action', price: 15, quoteAt: 1700000000000, ...o });

// ═══════════════════════════════════════════════
describe('Non synchro : pastille, accueil, rafraîchissement', () => {
  it('pastille : positions non synchronisées + cours manuels à mettre à jour (hors démo)', () => {
    fake(); const t = make();
    expect(t.NAV_BADGES.stale()).toBe(3);   // 2 non synchro + 1 manuel de plus de 30 jours
    expect(t.manualDueHoldings().map(x => x.h.id)).toEqual(['h2']);
    const d = make({ S: { isDemo: true } });
    expect(d.manualDueHoldings()).toEqual([]);
  });
  it('« À surveiller » : alerte de positions non synchronisées, puis rappel des cours saisis (pluriels)', () => {
    fake(); const t = make();
    expect(t.HOME_WATCH.stale()).toEqual([
      { level: 'alert', go: 'stale', text: '2 positions non synchronisées', sub: 'Cours inconnu ou trop ancien' },
      { level: 'soon', go: 'stale', text: '1 cours saisi à la main à mettre à jour', sub: 'Dernière saisie il y a plus d\'un mois' }]);
    const one = make({ accounts: [{ id: 'a', name: 'A', type: CTO, holdings: [hold({ _stale: true })] }] });
    expect(one.HOME_WATCH.stale()).toEqual([{ level: 'alert', go: 'stale', text: '1 position non synchronisée', sub: 'Cours inconnu ou trop ancien' }]);
    expect(make({ accounts: [{ id: 'a', name: 'A', type: CTO, holdings: [hold()] }] }).HOME_WATCH.stale()).toEqual([]);
  });
  it('retour dans l\'appli et toutes les 10 min : barre recalculée ; écran « Non synchro » redessiné seulement s\'il est ouvert ; rien en arrière-plan', () => {
    const t = make();
    expect(t.intervals.map(i => i[1])).toEqual([600000]);
    expect(t.doc.handlers.visibilitychange).toBe(t.refreshStaleBadge);
    t.refreshStaleBadge();
    expect(t.calls).toEqual([['renderNav'], ['renderScreen', 'stale']]);
    t.calls.length = 0; t.S.screen = 'dashboard'; t.intervals[0][0]();
    expect(t.calls).toEqual([['renderNav']]);
    t.calls.length = 0; t.doc.hidden = true; t.refreshStaleBadge();
    expect(t.calls).toEqual([]);
  });
});

describe('Non synchro : écran', () => {
  it('indication de cotation : choisie (échappée) ou à trouver', () => {
    const t = make();
    expect(t.staleSymbolHint('NOPE')).toBe('Trouver le cours ›');
    t.symbols.symbolSet('ZZUS', { yahoo: 'ZZUS.PA', label: '<b>ZZUS.PA</b> · Paris' });
    expect(t.staleSymbolHint('ZZUS')).toBe('Cotation choisie : &lt;b&gt;ZZUS.PA&lt;/b&gt; · Paris · changer');
  });
  it('lignes : ticker, nom, compte · type, action, âge et cours ; positions manuelles dans leur propre section', () => {
    fake(); const t = make(); const dom = parseHTML(t.renderStale());
    const rows = dom.querySelectorAll('[data-shold]');
    expect(rows.map(r => r.dataset.shold)).toEqual(['h1', 'h3', 'h2']);
    expect(rows[0].textContent).toContain('CTO <ibkr> · Action');
    expect(rows[0].textContent).toContain('Trouver le cours ›');
    expect(rows[0].textContent).toContain('il y a 9 j');
    expect(rows[2].textContent).toContain('Mettre à jour le cours ›');
    expect(rows[2].textContent).toContain('Saisi à la main il y a 40 j');
    expect(dom.textContent).toContain('Cours saisis à la main depuis plus d\'un mois');
    expect(dom.querySelector('[data-srefresh]').textContent).toBe('Actualiser les cours');
  });
  it('seulement des cours manuels : pas de message « à jour » ; rien du tout : « Tous les cours sont à jour ✓ »', () => {
    fake();
    const only = make({ accounts: [{ id: 'a', name: 'A', type: CTO, holdings: [hold({ manualPrice: true, manualAt: NOW - 40 * DAY })] }] });
    expect(only.renderStale()).not.toContain('Tous les cours sont à jour');
    const none = make({ accounts: [{ id: 'a', name: 'A', type: CTO, holdings: [hold()] }] });
    expect(none.renderStale()).toContain('Tous les cours sont à jour ✓');
  });
  it('« Actualiser les cours » : lancez l\'actualisation puis redessine l\'écran et la barre', async () => {
    const t = make().mount();
    t.el.querySelector('[data-srefresh]').click();
    await settle();
    expect(t.g.fetchLivePrices).toHaveBeenCalledTimes(1);
    expect(t.calls).toEqual([['renderScreen', 'stale'], ['renderNav']]);
  });
  it('actualisation échouée : écran quand même redessiné et message d\'erreur ; écran quitté entre-temps : pas de redessin', async () => {
    const t = make().mount(); t.g.fetchLivePrices.mockRejectedValueOnce(new Error('réseau'));
    t.el.querySelector('[data-srefresh]').click(); await settle();
    expect(t.calls).toEqual([['renderScreen', 'stale'], ['renderNav'], ['toast', 'Actualisation impossible']]);
    const u = make().mount(); u.g.fetchLivePrices.mockImplementationOnce(async () => { u.S.screen = 'dashboard'; });
    u.el.querySelector('[data-srefresh]').click(); await settle();
    expect(u.calls).toEqual([['renderNav']]);
  });
  it('retour ; toucher une ligne : ouvrez la fenêtre « Trouver le cours » de cette position', () => {
    const t = make().mount();
    t.el.querySelector('#js-back')?.click();
    t.el.querySelector('[data-shold="h3"]').click();
    expect(t.cur().holdingId).toBe('h3');
    expect(t.cur().accId).toBe('a2');
    expect(t.shown()).toBe(true);
    t.el.fire('click', { target: t.el });                         // clic ailleurs : rien de plus
    t.el.querySelector('[data-shold="h1"]').click();
    expect(t.cur().holdingId).toBe('h1');
  });
  it('ligne dont la position a disparu : rien', () => {
    const t = make().mount(); t.S.accounts[0].holdings = [];
    t.el.querySelector('[data-shold="h1"]').click();
    expect(t.cur()).toBeNull();
  });
});

describe('Fenêtre « Trouver le cours »', () => {
  it('ouverture : titre, nombre de positions du ticker (tous comptes), recherche préremplie et lancée', async () => {
    const t = make({ S: {} }); t.S.accounts[1].holdings[0].ticker = 'ZZUS';
    t.g.symbolSearch.mockResolvedValue([cand()]);
    t.open();
    expect(t.els['sym-title'].textContent).toBe('Zed Corp');
    expect(t.els['sym-sub'].textContent).toBe('ZZUS · 2 positions · le choix vaut pour toute l\'app');
    expect(t.els['sym-q'].value).toBe('Zed Corp');
    expect(t.shown()).toBe(true); expect(t.els['sym-bg'].classList.contains('show')).toBe(true);
    expect(t.els['sym-list'].innerHTML).toContain('Recherche…');
    await settle();
    expect(t.g.symbolSearch).toHaveBeenCalledWith('Zed Corp', false, 'EUR');
    expect(t.els['sym-list'].innerHTML).toContain('data-sym="ZZUS.PA"');
  });
  it('une seule position : « 1 position » ; cours manuel présent : champ prérempli ; devise rappelée', () => {
    const t = make(); t.open('a1', 'h2');
    expect(t.els['sym-sub'].textContent).toBe('FUND · 1 position · le choix vaut pour toute l\'app');
    expect(t.els['sym-manual'].value).toBe('100');
    expect(t.els['sym-manual-ccy'].textContent).toBe('EUR');
    const u = make(); u.open();
    expect(u.els['sym-manual'].value).toBe('');
  });
  it('crypto : recherche CoinGecko, pas de cours manuel ; ticker en requête', async () => {
    const t = make({ accounts: [{ id: 'a', name: 'C', type: CTO, holdings: [hold({ id: 'c1', ticker: 'btc', name: 'Bitcoin', type: 'Crypto', currency: 'USD' })] }] });
    t.open('a', 'c1'); await settle();
    expect(t.g.symbolSearch).toHaveBeenCalledWith('BTC', true, 'USD');
    expect(t.els['sym-manual-box'].classList.contains('hidden')).toBe(true);
    expect(t.els['sym-manual-ccy'].textContent).toBe('USD');
  });
  it('mode « Changer de titre » : libellés dédiés, saisie vide, pas de cours manuel, pas de recherche, focus après l\'animation', async () => {
    fake(); const t = make(); t.els['sym-q'].focus = vi.fn();
    t.open('a1', 'h1', 'retitle');
    expect(t.els['sym-title'].textContent).toBe('Changer de titre');
    expect(t.els['sym-sub'].textContent).toContain('Remplace « Zed Corp » dans cette position');
    expect(t.els['sym-q'].value).toBe('');
    expect(t.els['sym-manual-box'].classList.contains('hidden')).toBe(true);
    expect(t.els['sym-list'].innerHTML).toContain('nom, ticker ou ISIN');
    expect(t.g.symbolSearch).not.toHaveBeenCalled();
    vi.advanceTimersByTime(330);
    expect(t.els['sym-q'].focus).toHaveBeenCalled();
  });
  it('fermer : masquez, oubliez l\'état ; choisir ensuite ne fait rien', async () => {
    const t = make(); t.g.symbolSearch.mockResolvedValue([cand()]); t.open(); await settle();
    t.closeSymbolSheet();
    expect(t.shown()).toBe(false); expect(t.cur()).toBeNull();
    await t.symbolSheetPick('ZZUS.PA');
    expect(t.calls).toEqual([]);
    t.open(); t.els['sym-close'].fire('click'); expect(t.shown()).toBe(false);
    t.open(); t.els['sym-bg'].fire('click'); expect(t.shown()).toBe(false);
    expect(t.registered.map(r => r[0])).toEqual(['sym-sheet']);
  });
  it('résultats : devise de la position d\'abord, puis ceux avec cours ; alerte autre devise ; texte échappé ; « — » sans cours', () => {
    const t = make();
    const list = [cand({ id: 'B', name: 'B <b>', currency: 'USD', price: 9 }), cand({ id: 'C', name: 'C', price: null }), cand({ id: 'A', name: 'A', price: 3 })];
    const dom = parseHTML(t.symbolResultsHTML(list, 'EUR'));
    expect(dom.querySelectorAll('.sym-res').map(b => b.dataset.sym)).toEqual(['A', 'C', 'B']);
    expect(dom.querySelector('[data-sym="B"] .sym-warn').textContent).toBe('Coté en USD, votre position est en EUR');
    expect(dom.querySelector('[data-sym="A"] .sym-warn')).toBeNull();
    expect(dom.querySelector('[data-sym="C"] .sym-price').textContent).toBe('—');
    expect(t.symbolResultsHTML(list, 'EUR')).not.toContain('<b>');
    expect(t.symbolResultsHTML([], 'EUR')).toContain('Aucun résultat');
  });
  it('recherche : vide → liste vidée sans appel ; Entrée ou bouton → relancez ; résultat périmé ignoré (fenêtre rouverte)', async () => {
    const t = make(); t.open(); await settle(); t.g.symbolSearch.mockClear();
    t.els['sym-q'].value = '  '; await t.symbolSheetSearch();
    expect(t.els['sym-list'].innerHTML).toBe(''); expect(t.g.symbolSearch).not.toHaveBeenCalled();
    t.els['sym-q'].value = 'zed'; const e = { key: 'Enter', preventDefault: vi.fn() };
    t.els['sym-q'].fire('keydown', e); await settle();
    expect(e.preventDefault).toHaveBeenCalled(); expect(t.g.symbolSearch).toHaveBeenCalledWith('zed', false, 'EUR');
    t.els['sym-q'].fire('keydown', { key: 'a', preventDefault: vi.fn() });
    t.els['sym-go'].fire('click'); await settle();
    expect(t.g.symbolSearch).toHaveBeenCalledTimes(2);
    const releases = []; t.g.symbolSearch.mockImplementation(() => new Promise(r => { releases.push(r); }));
    const pending = t.symbolSheetSearch(); t.closeSymbolSheet(); t.open('a2', 'h3'); t.els['sym-list'].innerHTML = 'neuf';
    releases[0]([cand()]); await pending;
    expect(t.els['sym-list'].innerHTML).toBe('neuf');
  });
  it('recherche en erreur : message (échappé) ou texte par défaut ; titre synchronisé : recherche tous marchés', async () => {
    const t = make(); t.open(); await settle();
    t.g.symbolSearch.mockRejectedValue(new Error('<i>Proxy</i> indisponible'));
    await t.symbolSheetSearch();
    expect(t.els['sym-list'].innerHTML).toContain('&lt;i&gt;Proxy&lt;/i&gt; indisponible');
    t.g.symbolSearch.mockRejectedValue({});
    await t.symbolSheetSearch();
    expect(t.els['sym-list'].innerHTML).toContain('Recherche impossible');
    const r = make(); r.g.symbolSearchAll.mockResolvedValue([cand()]); r.open('a1', 'h1', 'retitle'); r.els['sym-q'].value = 'zed';
    await r.symbolSheetSearch();
    expect(r.g.symbolSearchAll).toHaveBeenCalledWith('zed', 'EUR');
    expect(r.els['sym-list'].innerHTML).toContain('data-sym="ZZUS.PA"');
  });
});

describe('Fenêtre « Trouver le cours » : choisir une cotation', () => {
  const choose = async (t, c, opt = {}) => { t.g.symbolSearch.mockResolvedValue([c]); t.open(opt.acc || 'a1', opt.hold || 'h1'); await settle(); return t.symbolSheetPick(c.id); };
  it('mémorise la cotation pour le ticker, lève le cours manuel de toutes ses positions, applique le cours trouvé, enregistrez, fermez, redessine', async () => {
    const t = make(); t.symbols; t.S.accounts[1].holdings[0].ticker = 'ZZUS'; Object.assign(t.S.accounts[1].holdings[0], { manualPrice: true, manualAt: 5 });
    await choose(t, cand());
    expect(t.symbols.symbolUser('ZZUS')).toMatchObject({ yahoo: 'ZZUS.PA' });
    expect(t.S.accounts[1].holdings[0].manualPrice).toBeUndefined();
    expect(t.S.accounts[1].holdings[0].manualAt).toBeUndefined();
    // le cours de la recherche (même devise) est posé tout de suite : la position quitte « Non synchro » sans attendre
    expect(t.lookup('h1')).toMatchObject({ currentPrice: 15, quoteAt: 1700000000000, value: 60 });
    expect(t.names().slice(0, 5)).toEqual(['saveAccounts', 'toast', 'refreshMain', 'renderScreen', 'renderNav']);
    expect(t.calls[1][1]).toBe('ZZUS : cotation ZZUS.PA retenue, actualisation…');
    // puis le cours de CE titre est demandé directement (l'actualisation générale pouvait déjà tourner et ne rien faire)
    expect(t.g._fetchSinglePrice).toHaveBeenCalledWith('ZZUS.PA', null, 'EUR');
    expect(t.g.fetchLivePrices).not.toHaveBeenCalled();
    expect(t.shown()).toBe(false);
  });
  it('cours demandé à la source : appliqué à chaque position du titre, dans sa devise ; un cours dans une autre devise n\'est pas posé', async () => {
    const t = make({ accounts: [{ id: 'a', name: 'A', type: CTO, holdings: [hold(), hold({ id: 'h2', currency: 'USD', currentPrice: 7 })] }] });
    t.g._fetchSinglePrice.mockImplementation(async (y, cg, ccy) => ({ price: ccy === 'USD' ? 20 : 16, quoteAt: 42 }));
    await choose(t, cand({ currency: 'GBP', price: 999 }), { acc: 'a' });
    expect(t.S.accounts[0].holdings.map(h => [h.currency, h.currentPrice, h.quoteAt])).toEqual([['EUR', 16, 42], ['USD', 20, 42]]);
    expect(t.g._fetchSinglePrice).toHaveBeenCalledTimes(2);
  });
  it('position importée sans nom : prend le nom de la cotation (suffixe retiré) ; nom existant conservé', async () => {
    const t = make({ accounts: [{ id: 'a', name: 'A', type: CTO, holdings: [hold({ name: '' }), hold({ id: 'h2', ticker: 'ZZUS', name: 'Mon nom' })] }] });
    await choose(t, cand(), { acc: 'a' });
    expect(t.S.accounts[0].holdings.map(h => h.name)).toEqual(['Zed Corp', 'Mon nom']);
  });
  it('cotation CoinGecko : message avec le nom ; écran de titre redessiné ; autre écran : rafraîchi par refreshMain seulement', async () => {
    const t = make({ S: { screen: 'stock' } });
    await choose(t, cand({ kind: 'cg', id: 'bitcoin', name: 'Bitcoin' }));
    expect(t.calls[1][1]).toBe('ZZUS : cotation Bitcoin retenue, actualisation…');
    expect(t.calls.filter(c => c[0] === 'renderScreen').map(c => c[1])).toEqual(['stock', 'stock']);
    const u = make({ S: { screen: 'dashboard' } }); await choose(u, cand());
    expect(u.names().filter(n => n === 'renderScreen')).toEqual([]);
  });
  it('écran de détail déjà géré par refreshMain (DETAIL_SCREENS) : pas de second rendu ; sinon rendu qui garde le défilement', async () => {
    const keep = vi.fn();
    const t = make({ S: { screen: 'stock' }, extra: { DETAIL_SCREENS: ['stock', 'account'], renderKeepScroll: keep } });
    await choose(t, cand());
    expect(t.calls.filter(c => c[0] === 'renderScreen')).toEqual([]);
    expect(keep).not.toHaveBeenCalled();
    const k2 = vi.fn();
    const u = make({ S: { screen: 'stale' }, extra: { DETAIL_SCREENS: ['stock', 'account'], renderKeepScroll: k2 } });
    await choose(u, cand());
    expect(k2).toHaveBeenCalledWith('stale');
    expect(u.calls.filter(c => c[0] === 'renderScreen')).toEqual([]);
  });
  it('source en panne : écran quand même redessiné ; identifiant inconnu : rien', async () => {
    const t = make(); t.g._fetchSinglePrice.mockRejectedValueOnce(new Error('x'));
    await choose(t, cand({ price: null }));
    expect(t.names().at(-1)).toBe('renderNav');
    expect(t.names().filter(n => n === 'renderScreen')).toHaveLength(2);
    const u = make(); u.g.symbolSearch.mockResolvedValue([cand()]); u.open(); await settle();
    await u.symbolSheetPick('INCONNU'); expect(u.calls).toEqual([]);
  });
  it('clic sur un résultat de la liste : le choisit', async () => {
    const t = make(); t.g.symbolSearch.mockResolvedValue([cand()]); t.open(); await settle();
    t.els['sym-list'].fire('click', { target: { closest: s => (s === '[data-sym]' ? { dataset: { sym: 'ZZUS.PA' } } : null) } });
    await settle();
    expect(t.symbols.symbolUser('ZZUS')).toBeTruthy();
    t.els['sym-list'].fire('click', { target: { closest: () => null } });
  });
});

describe('Fenêtre « Changer de titre »', () => {
  const retitle = async (t, c, accId = 'a1', holdId = 'h1') => { t.g.symbolSearchAll.mockResolvedValue([c]); t.open(accId, holdId, 'retitle'); t.els['sym-q'].value = 'x'; await t.symbolSheetSearch(); return t.symbolSheetPick(c.id); };
  const air = () => cand({ id: 'AIR.PA', ticker: 'AIR', name: 'Airbus SE (AIR)', place: 'Paris', price: 160, quoteAt: 123456 });

  it('remplacez le titre de cette position seulement : fiche de la base, symboles Yahoo / ISIN / cours manuel retirés, cours posé, valeur recalculée', async () => {
    const t = make(); Object.assign(t.lookup('h1'), { yahooSymbol: 'OLD.PA', isin: 'FR0000000000', manualPrice: true, manualAt: 1 });
    await retitle(t, air());
    const h = t.lookup('h1');
    expect(h).toMatchObject({ ticker: 'AIR', name: 'Airbus SE', type: 'Action', country: sec.SECURITIES_DB.AIR.country, sector: sec.SECURITIES_DB.AIR.sector, currentPrice: 160, quoteAt: 123456 });
    expect(h.yahooSymbol).toBeUndefined(); expect(h.isin).toBeUndefined(); expect(h.manualPrice).toBeUndefined();
    expect(h.value).toBe(4 * 160);
    expect(h.quantity).toBe(4); expect(h.transactions).toHaveLength(1);                       // mouvements intacts
    expect(t.lookup('h3').ticker).toBe('ZZUS');                                                // autres positions de l'ancien ticker intactes
    expect(t.symbols.symbolUser('AIR')).toMatchObject({ yahoo: 'AIR.PA' });
    expect(t.names()).toEqual(['saveAccounts', 'toast', 'refreshMain', 'renderScreen', 'renderNav']);
    expect(t.calls[1][1]).toBe('Zed Corp → Airbus SE (AIR)');
    expect(t.g.fetchLivePrices).toHaveBeenCalledTimes(1);
    expect(t.shown()).toBe(false);
  });
  it('pays non déterminable : conservé et signalé « à vérifier »', async () => {
    const t = make();
    await retitle(t, cand({ id: 'QQ', ticker: 'QQQQ', name: 'Inconnu', place: '', currency: 'EUR', price: null }));
    expect(t.lookup('h1').country).toBe('France');
    expect(t.calls[1][1]).toContain('pays conservé (France) : à vérifier dans « Modifier »');
    expect(t.lookup('h1').currentPrice).toBe(12);          // pas de cours → l'ancien reste
  });
  it('ticker déjà présent dans le compte : refusé avec le motif, position inchangée', async () => {
    const t = make({ accounts: [{ id: 'a', name: 'A', type: CTO, holdings: [hold(), hold({ id: 'h9', ticker: 'AIR', name: 'Autre' })] }] });
    await retitle(t, air(), 'a', 'h1');
    expect(t.calls[0][1]).toMatch(/AIR existe déjà dans ce compte/);
    expect(t.lookup('h1').ticker).toBe('ZZUS');
    expect(t.shown()).toBe(true);
  });
  it('règle du compte (PEA : titre américain refusé) ; position disparue : « Position introuvable »', async () => {
    const t = make(); await retitle(t, cand({ id: 'NVDA', ticker: 'NVDA', name: 'Nvidia', place: '', currency: 'EUR', price: 1 }), 'a2', 'h3');
    expect(t.calls[0][1]).toMatch(/PEA/);
    expect(t.lookup('h3').ticker).toBe('ZZUS');
    const u = make(); u.g.symbolSearchAll.mockResolvedValue([air()]); u.open('a1', 'h1', 'retitle'); u.els['sym-q'].value = 'x'; await u.symbolSheetSearch();
    u.S.accounts[0].holdings = [];
    await u.symbolSheetPick('AIR.PA');
    expect(u.calls).toEqual([['toast', 'Position introuvable']]);
  });
  it('autre devise : confirmation (fenêtre masquée pendant celle-ci) ; confirmée → appliquée et position passée dans la devise du titre', async () => {
    const t = make();
    await retitle(t, cand({ id: 'AIR', ticker: 'AIR', name: 'Airbus', currency: 'USD', price: 100 }));
    expect(t.confirms).toHaveLength(1);
    expect(t.confirms[0].m).toContain('Airbus est coté en USD, cette position est en EUR');
    expect(t.confirms[0].label).toBe('Changer');
    expect(t.shown()).toBe(false);
    expect(t.lookup('h1').ticker).toBe('ZZUS');                  // rien d'appliqué avant la réponse
    await t.confirms[0].f();
    expect(t.lookup('h1')).toMatchObject({ ticker: 'AIR', currency: 'USD', currentPrice: 100 });
  });
  it('autre devise annulée : la fenêtre « Trouver le cours » revient, rien n\'est changé', async () => {
    const t = make();
    await retitle(t, cand({ id: 'AIR', ticker: 'AIR', name: 'Airbus', currency: 'USD', price: 100 }));
    t.confirms[0].cancel();
    expect(t.shown()).toBe(true);
    expect(t.lookup('h1').ticker).toBe('ZZUS');
    t.closeSymbolSheet(); t.confirms[0].cancel();               // fenêtre déjà fermée : rien à rouvrir
    expect(t.shown()).toBe(false);
  });
});

describe('Fenêtre « Trouver le cours » : cours saisi à la main', () => {
  it('cours invalide : message, rien ne change', () => {
    const t = make(); t.open();
    for (const v of ['', '0', '-3', 'abc']) { t.calls.length = 0; t.els['sym-manual'].value = v; t.symbolSheetManual(); expect(t.calls).toEqual([['toast', 'Saisissez un cours supérieur à 0']]); }
    expect(t.lookup('h1').manualPrice).toBeUndefined();
  });
  it('virgule décimale acceptée : posé sur toutes les positions du ticker avec la date de saisie, comptes recalculés, enregistré, fermé', () => {
    fake(); const t = make(); t.S.accounts[1].holdings[0].ticker = 'ZZUS';
    t.open(); t.els['sym-manual'].value = '12,5'; t.symbolSheetManual();
    for (const id of ['h1', 'h3']) expect(t.lookup(id)).toMatchObject({ currentPrice: 12.5, manualPrice: true, manualAt: NOW });
    expect(t.lookup('h1').value).toBe(4 * 12.5);
    expect(t.S.accounts[0].value).toBeGreaterThan(0);
    expect(t.names()).toEqual(['saveAccounts', 'refreshMain', 'toast', 'renderScreen', 'renderNav']);
    expect(t.calls[2][1]).toBe('ZZUS : cours saisi à la main (' + globalThis.PU.fmtNative(12.5, 'EUR') + ')');
    expect(t.shown()).toBe(false);
  });
  it('depuis un autre écran : pas de redessin d\'écran ; fenêtre fermée : rien', () => {
    const t = make({ S: { screen: 'dashboard' } }); t.open(); t.els['sym-manual'].value = '9'; t.symbolSheetManual();
    expect(t.names()).toEqual(['saveAccounts', 'refreshMain', 'toast', 'renderNav']);
    const u = make(); u.symbolSheetManual(); expect(u.calls).toEqual([]);
  });
  it('« Ouvrir la fiche » : fermez et ouvrez la fiche du titre ; sans fenêtre : rien ; bouton OK du cours manuel branché', () => {
    const t = make(); t.open('a2', 'h3');
    t.els['sym-open'].fire('click');
    expect([t.S.accountId, t.S.holdingId]).toEqual(['a2', 'h3']);
    expect(t.calls).toEqual([['go', 'stock']]); expect(t.shown()).toBe(false);
    t.calls.length = 0; t.els['sym-open'].fire('click'); expect(t.calls).toEqual([]);
    t.open(); t.els['sym-manual'].value = '5'; t.els['sym-manual-ok'].fire('click');
    expect(t.lookup('h1').currentPrice).toBe(5);
  });
});
