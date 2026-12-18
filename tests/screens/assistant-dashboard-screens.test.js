import { describe, it, expect, vi } from 'vitest';
import { loadClassic } from '../helpers/load-classic.js';
import { appFmt } from '../helpers/app-fmt.js';
import { parseHTML } from '../helpers/mini-dom.js';

// Écrans Assistant (js/screens/assistant.ts) et Accueil (js/screens/dashboard.ts) : le HTML réellement produit est parsé,
// les clics rejoués. Le moteur d'analyse, le patrimoine et les cartes de l'accueil sont des doublons enregistreurs.

const hold = (o = {}) => ({ id: 'h1', ticker: 'AIR', name: 'Airbus', quantity: 1, transactions: [{ type: 'BUY', qty: 1, price: 10, date: '2024-01-01' }], ...o });

function makeAssistant({ recos = [], accounts, openHoldingsDefined = true } = {}) {
  const S = { accounts: accounts ?? [{ id: 'a1', name: 'PEA', holdings: [hold()] }] };
  const calls = [];
  const g = {
    S, SCREEN_BIND: {}, esc: s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'),
    analyzePortfolio: vi.fn(() => recos), go: vi.fn((...a) => calls.push(['go', ...a])), back: vi.fn(() => calls.push(['back'])),
    moduleBarHTML: (id, sub) => `<div class="mod-bar" data-mod="${id}"><div id="js-back" class="tap"></div><span>${sub}</span></div>`,
  };
  if (openHoldingsDefined) g.openHoldings = hs => (hs || []).filter(h => (+h.quantity || 0) > 0);
  const m = loadClassic('js/screens/assistant.ts', { globals: g, exports: ['renderAssistant'] });
  const t = { S, g, calls, ...m };
  t.mount = () => { t.el = parseHTML(m.renderAssistant()); g.SCREEN_BIND.assistant(t.el, 'assistant'); return t; };
  return t;
}

describe('écran Assistant : rendu', () => {
  it('sans position ouverte : message « Aucune donnée à analyser », pas de recommandation ni d avertissement', () => {
    const t = makeAssistant({ accounts: [{ id: 'a', holdings: [hold({ quantity: 0 })] }, { id: 'b', holdings: [] }] });
    const html = t.renderAssistant();
    expect(html).toContain('Aucune donnée à analyser');
    expect(html).not.toContain('pas un conseil en investissement');
    expect(html).toContain('data-mod="assistant"');
  });
  it('aucun compte → même message', () => {
    expect(makeAssistant({ accounts: [] }).renderAssistant()).toContain('Aucune donnée à analyser');
  });
  it('données mais aucun constat : « Aucun point d attention » + avertissement, sans jugement ni recommandation', () => {
    const html = makeAssistant({ recos: [] }).renderAssistant();
    expect(html).toContain('Aucun point d\'attention');
    expect(html).not.toContain('équilibré');
    expect(html).toContain('ne constituent pas un conseil en investissement');
    expect(html).not.toContain('recommandation');
  });
  it('compteur : 1 point d attention (singulier) puis 2 points d attention (pluriel)', () => {
    const r = (o = {}) => ({ sev: 1, icon: '⚠️', title: 'T', detail: 'D', ...o });
    expect(makeAssistant({ recos: [r()] }).renderAssistant()).toContain('1 point d\'attention</div>');
    expect(makeAssistant({ recos: [r(), r()] }).renderAssistant()).toContain('2 points d\'attention</div>');
  });
  it('couleur par gravité : 3 = perte, 2 = orange, 1 = accent, inconnue = accent', () => {
    const r = (sev, title) => ({ sev, icon: 'i', title, detail: 'd' });
    const el = parseHTML(makeAssistant({ recos: [r(3, 'Gros'), r(2, 'Moyen'), r(1, 'Petit'), r(9, 'Bizarre')] }).renderAssistant());
    const col = name => el.querySelectorAll('.s-name').find(n => n.textContent === name).attrs.style;
    expect(col('Gros')).toContain('var(--loss)');
    expect(col('Moyen')).toContain('#F59E0B');
    expect(col('Petit')).toContain('var(--accent)');
    expect(col('Bizarre')).toContain('var(--accent)');
    const ico = name => el.querySelectorAll('.s-item').find(i => i.textContent.includes(name)).querySelector('.s-ico').attrs.style;
    expect(ico('Gros')).toContain('var(--loss-dim)');
    expect(ico('Moyen')).toContain('rgba(245,158,11,.12)');
    expect(ico('Petit')).toContain('var(--accent-dim)');
  });
  it('échappe titre et détail ; affichez l icône', () => {
    const html = makeAssistant({ recos: [{ sev: 1, icon: '🔥', title: '<b>x</b>', detail: 'a "b" & c' }] }).renderAssistant();
    expect(html).not.toContain('<b>x</b>');
    expect(html).toContain('&lt;b&gt;x&lt;/b&gt;');
    expect(html).toContain('a &quot;b&quot; &amp; c');
    expect(html).toContain('🔥');
  });
  it('analyse le S courant et ne compte pas les positions soldées', () => {
    const t = makeAssistant({ recos: [] });
    t.renderAssistant();
    expect(t.g.analyzePortfolio).toHaveBeenCalledWith(t.S);
  });
  it('sans openHoldings défini, toutes les lignes comptent', () => {
    const t = makeAssistant({ openHoldingsDefined: false, accounts: [{ id: 'a', holdings: [hold({ quantity: 0 })] }] });
    expect(t.renderAssistant()).toContain("Aucun point d'attention");
  });
  it('ligne cliquable seulement avec compte ET titre (accId + holdId)', () => {
    const t = makeAssistant({ recos: [
      { sev: 1, icon: 'a', title: 'Avec', detail: 'd', accId: 'a1', holdId: 'h1' },
      { sev: 1, icon: 'b', title: 'SansTitre', detail: 'd', accId: 'a1' },
      { sev: 1, icon: 'c', title: 'SansCompte', detail: 'd', holdId: 'h1' },
    ] }).mount();
    const items = t.el.querySelectorAll('.s-item');
    expect(t.el.querySelectorAll('.js-reco')).toHaveLength(1);
    expect(items[0].classList.contains('tap')).toBe(true);
    expect(items[0].dataset).toMatchObject({ acc: 'a1', hold: 'h1' });
    expect(items[0].querySelector('.chev')).not.toBeNull();
    expect(items[1].querySelector('.chev')).toBeNull();
    expect(items[1].classList.contains('js-reco')).toBe(false);
    expect(items[2].classList.contains('js-reco')).toBe(false);
  });
});

describe('écran Assistant : binding', () => {
  it('retour', () => {
    const t = makeAssistant({ recos: [] }).mount();
    t.el.querySelector('#js-back').click();
    expect(t.calls.map(c => c[0])).toEqual(['back']);
  });
  it('toucher une recommandation sélectionne compte + position puis ouvrez la fiche titre', () => {
    const t = makeAssistant({ recos: [
      { sev: 2, icon: 'a', title: 'A', detail: 'd', accId: 'a1', holdId: 'h1' },
      { sev: 2, icon: 'b', title: 'B', detail: 'd', accId: 'a2', holdId: 'h9' },
    ] }).mount();
    t.el.querySelectorAll('.js-reco')[1].click();
    expect(t.S).toMatchObject({ accountId: 'a2', holdingId: 'h9' });
    expect(t.calls).toEqual([['go', 'stock']]);
    t.el.querySelectorAll('.js-reco')[0].click();
    expect(t.S).toMatchObject({ accountId: 'a1', holdingId: 'h1' });
  });
  it('écran vide : le binding ne plante pas (pas de bouton retour fourni par l écran vide ? si : barre de module)', () => {
    expect(() => makeAssistant({ accounts: [] }).mount()).not.toThrow();
  });
});

// ── Accueil ──
function makeDash({ S: s = {}, wl = { gross: 1000, net: 800 }, ns = { id: 'ns' }, now = 1_700_000_000_000 } = {}) {
  const S = { accounts: [{ id: 'a1' }], privacy: false, watchlist: [], watchSort: undefined, lastPriceUpdate: 0, ...s };
  const fm = appFmt(S), calls = [], rec = n => vi.fn((...a) => { calls.push([n, ...a]); });
  const dot = { style: {} }, confirms = [], intervals = [];
  const g = {
    S, ...fm, SCREEN_BIND: {}, SECURITIES_DB: { AIR: { currency: 'EUR' }, AAPL: { currency: 'USD' } },
    esc: x => String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'),
    wealthNow: vi.fn(() => wl), netNow: vi.fn(() => ns), netVarHTML: () => '<div class="net-var"></div>', netCardHTML: () => '<div class="net-card"></div>', netDecompHTML: () => '<div class="net-decomp"></div>',
    homeReadWarningsHTML: () => '<div class="read-warn"></div>', homeTilesHTML: () => '<div class="tiles"></div>', homeWatchHTML: () => '<div class="home-watch"></div>',
    timeSince: () => 'il y a 3 min', bindHomeLinks: rec('bindHomeLinks'), bindNetCard: rec('bindNetCard'), checkMilestone: rec('checkMilestone'),
    renderTopBar: html => `<div class="top-bar">${html}</div>`, go: rec('go'), openWatchModal: rec('openWatchModal'), renderScreen: rec('renderScreen'),
    haptic: rec('haptic'), openConfirm: (msg, cb) => confirms.push({ msg, cb }), saveAccounts: rec('saveAccounts'), refreshMain: rec('refreshMain'), toast: rec('toast'), togglePrivacy: rec('togglePrivacy'),
    document: { getElementById: id => (id === 'js-fresh-dot' ? dot : null) },
    clearInterval: vi.fn(h => { calls.push(['clearInterval', h]); }), setInterval: vi.fn((fn, ms) => { intervals.push({ fn, ms }); return 'tm' + intervals.length; }),
    Date: class extends Date { static now() { return now; } },
  };
  const m = loadClassic('js/screens/dashboard.ts', { globals: g, exports: ['renderDash', 'renderWatchlistCard'] });
  const t = { S, g, calls, confirms, intervals, dot, ...m, names: () => calls.map(c => c[0]) };
  t.mount = () => { t.el = parseHTML(m.renderDash()); g.SCREEN_BIND.dashboard(t.el, 'dashboard'); return t; };
  return t;
}
const W = (o) => ({ ticker: 'AIR', name: 'Airbus', price: 100, change1d: 2, currency: 'EUR', ...o });

describe('écran Accueil : rendu', () => {
  it('patrimoine net, variation, cartes d évolution, tuiles, À surveiller et lien vers l analyse', () => {
    const t = makeDash();
    const el = parseHTML(t.renderDash());
    expect(el.querySelector('.wealth-amount').textContent).toBe(t.g.fmtCur(800));
    for (const c of ['.net-var', '.net-card', '.net-decomp', '.read-warn', '.tiles', '.home-watch']) expect(el.querySelector(c), c).not.toBeNull();
    expect(el.querySelector('[data-wgo=analysis]')).not.toBeNull();
    expect(t.g.netNow).toHaveBeenCalledTimes(1);
  });
  it('confidentialité : montant masqué par des points, œil barré', () => {
    const t = makeDash({ S: { privacy: true } });
    const html = t.renderDash();
    expect(html).toContain('● ● ●');
    expect(html).not.toContain('wealth-amount');
    expect(html).toContain('M12 7c2.76'); // icône œil barré
    expect(parseHTML(html).querySelector('#js-privacy-btn').attrs.style).toContain('var(--accent)');
  });
  it('sans confidentialité : œil ouvert, bouton gris', () => {
    const html = makeDash().renderDash();
    expect(html).toContain('M12 4.5C7');
    expect(parseHTML(html).querySelector('#js-privacy-btn').attrs.style).toContain('var(--text2)');
  });
  it('aucun compte ni patrimoine : pas de courbe, pas de bouton « analyse détaillée »', () => {
    const t = makeDash({ S: { accounts: [] }, wl: { gross: 0, net: 0 } });
    const el = parseHTML(t.renderDash());
    expect(t.g.netNow).not.toHaveBeenCalled();
    for (const c of ['.net-var', '.net-card', '.net-decomp', '[data-wgo]']) expect(el.querySelector(c), c).toBeNull();
    expect(el.querySelector('.tiles')).not.toBeNull();
  });
  it('patrimoine > 0 sans compte : l accueil reste complet', () => {
    const t = makeDash({ S: { accounts: [] }, wl: { gross: 500, net: 500 } });
    expect(parseHTML(t.renderDash()).querySelector('[data-wgo=analysis]')).not.toBeNull();
  });
  it('« Cours · il y a … » seulement si une mise à jour des cours est connue', () => {
    expect(makeDash().renderDash()).not.toContain('Cours ·');
    expect(makeDash({ S: { lastPriceUpdate: 123 } }).renderDash()).toContain('Cours · il y a 3 min');
  });
  it('liste de suivi vide : aucune carte', () => {
    expect(makeDash().renderWatchlistCard()).toBe('');
    expect(parseHTML(makeDash().renderDash()).querySelector('.watch-card')).toBeNull();
  });
});

describe('écran Accueil : liste de suivi', () => {
  const list = [W({ ticker: 'AIR', name: 'Airbus', price: 100, change1d: 2 }), W({ ticker: 'AAPL', name: 'Apple <Inc>', price: 200, change1d: -5, currency: undefined }), W({ ticker: 'ZZZZZZ', name: 'Zed', price: 10, change1d: 8, currency: undefined })];
  it('lignes : ticker tronqué à 4, nom échappé, flèche et couleurs, variation en monnaie native', () => {
    const t = makeDash({ S: { watchlist: list } });
    const card = parseHTML(t.renderWatchlistCard());
    expect(card.querySelector('.watch-head').textContent).toContain('Titres suivis');
    const rows = card.querySelectorAll('.watch-item');
    expect(rows.map(r => r.dataset.watch)).toEqual(['AIR', 'AAPL', 'ZZZZZZ']);
    expect(rows[2].querySelector('.watch-tick').textContent).toBe('ZZZZ');
    expect(rows[1].textContent).toContain('Apple <Inc>');
    expect(t.renderWatchlistCard()).toContain('Apple &lt;Inc&gt;');
    expect(rows[0].querySelector('.badge').classList.contains('up')).toBe(true);
    expect(rows[0].querySelector('.badge').textContent).toBe('▲ 2.00%');
    expect(rows[1].querySelector('.badge').classList.contains('dn')).toBe(true);
    expect(rows[1].querySelector('.badge').textContent).toBe('▼ 5.00%');
    const styled = (r, c) => r.all().some(e => (e.attrs.style || '').includes(c));
    expect(styled(rows[0], 'var(--gain)')).toBe(true);
    expect(styled(rows[1], 'var(--loss)')).toBe(true);
    expect(styled(rows[1], 'var(--gain)')).toBe(false);
    // variation en valeur : prix × % / 100, signe + uniquement à la hausse
    expect(rows[0].textContent).toContain('+' + t.g.fmtNative(2, 'EUR'));
    expect(rows[1].textContent).not.toContain('+');
    // prix dans la devise de la base quand la ligne n en a pas (AAPL → USD), EUR par défaut (ZZZZZZ inconnu)
    expect(rows[1].textContent).toContain(t.g.fmtNative(200, 'USD'));
    expect(rows[2].textContent).toContain(t.g.fmtNative(10, 'EUR'));
    expect(card.querySelectorAll('.watch-head div').some(d => d.textContent === '3')).toBe(true);
  });
  it('variation nulle = hausse (flèche ▲, +0)', () => {
    const t = makeDash({ S: { watchlist: [W({ change1d: 0 })] } });
    expect(parseHTML(t.renderWatchlistCard()).querySelector('.badge').textContent).toBe('▲ 0.00%');
  });
  it('tri : défaut = ordre d origine, perf décroissante, perf croissante ; étiquette du bouton', () => {
    const order = mode => parseHTML(makeDash({ S: { watchlist: list, watchSort: mode } }).renderWatchlistCard()).querySelectorAll('.watch-item').map(r => r.dataset.watch);
    expect(order(undefined)).toEqual(['AIR', 'AAPL', 'ZZZZZZ']);
    expect(order('default')).toEqual(['AIR', 'AAPL', 'ZZZZZZ']);
    expect(order('perf_desc')).toEqual(['ZZZZZZ', 'AIR', 'AAPL']);
    expect(order('perf_asc')).toEqual(['AAPL', 'AIR', 'ZZZZZZ']);
    const lab = mode => parseHTML(makeDash({ S: { watchlist: list, watchSort: mode } }).renderWatchlistCard()).querySelector('#js-watch-sort').textContent;
    expect([lab(undefined), lab('perf_desc'), lab('perf_asc')]).toEqual(['—', '▲ Perf', '▼ Perf']);
  });
  it('le tri n altère pas la liste d origine', () => {
    const t = makeDash({ S: { watchlist: [...list], watchSort: 'perf_desc' } });
    t.renderWatchlistCard();
    expect(t.S.watchlist.map(w => w.ticker)).toEqual(['AIR', 'AAPL', 'ZZZZZZ']);
  });
});

describe('écran Accueil : binding', () => {
  it('branche les liens de l accueil et la courbe nette sur l élément', () => {
    const t = makeDash().mount();
    expect(t.names()).toEqual(expect.arrayContaining(['bindHomeLinks', 'bindNetCard']));
    expect(t.calls.find(c => c[0] === 'bindHomeLinks')[1]).toBe(t.el);
    expect(t.calls.find(c => c[0] === 'bindNetCard')[1]).toBe(t.el);
  });
  it('vérifiez à chaque rendu si un nouveau palier de patrimoine est franchi', () => {
    const t = makeDash().mount();
    expect(t.names().filter(n => n === 'checkMilestone')).toHaveLength(1);
  });
  it('confidentialité, ajout de suivi', () => {
    const t = makeDash({ S: { watchlist: [W()] } }).mount();
    t.el.querySelector('#js-privacy-btn').click();
    t.el.querySelector('#js-watch-add').click();
    expect(t.names()).toEqual(expect.arrayContaining(['togglePrivacy', 'openWatchModal']));
  });
  it('tri : enchaîne défaut → perf ↓ → perf ↑ → défaut et redessine l accueil', () => {
    const t = makeDash({ S: { watchlist: [W()] } }).mount();
    const seen = [];
    for (let i = 0; i < 4; i++) { t.el.querySelector('#js-watch-sort').click(); seen.push(t.S.watchSort); }
    expect(seen).toEqual(['perf_desc', 'perf_asc', 'default', 'perf_desc']);
    expect(t.calls.filter(c => c[0] === 'renderScreen').every(c => c[1] === 'dashboard')).toBe(true);
    expect(t.calls.filter(c => c[0] === 'renderScreen')).toHaveLength(4);
  });
  it('toucher une ligne ouvre la fiche du titre suivi', () => {
    const t = makeDash({ S: { watchlist: [W({ ticker: 'AIR' }), W({ ticker: 'AAPL' })] } }).mount();
    t.el.querySelectorAll('.watch-item')[1].click();
    expect(t.S.watchTicker).toBe('AAPL');
    expect(t.calls.filter(c => c[0] === 'go')).toEqual([['go', 'watchstock']]);
  });
  it('supprimer : confirmation d abord, rien avant ; la ligne n est pas ouverte (stopPropagation)', () => {
    const t = makeDash({ S: { watchlist: [W({ ticker: 'AIR' }), W({ ticker: 'AAPL', name: 'Apple' })] } }).mount();
    t.el.querySelectorAll('[data-wdel]')[1].click();
    expect(t.confirms).toHaveLength(1);
    expect(t.confirms[0].msg).toBe('Retirer AAPL de la liste de suivi ?');
    expect(t.names()).toContain('haptic');
    expect(t.names()).not.toContain('go');
    expect(t.S.watchlist).toHaveLength(2);
    t.confirms[0].cb();
    expect(t.S.watchlist.map(w => w.ticker)).toEqual(['AIR']);
    expect(t.names()).toEqual(expect.arrayContaining(['saveAccounts', 'refreshMain']));
    expect(t.calls.find(c => c[0] === 'toast')[1]).toBe('Apple retiré des favoris');
  });
  it('supprimer un titre déjà absent de la liste au moment de la confirmation : le toast reprend le ticker', () => {
    const t = makeDash({ S: { watchlist: [W({ ticker: 'AIR' })] } }).mount();
    t.el.querySelector('[data-wdel]').click();
    t.S.watchlist = [];
    t.confirms[0].cb();
    expect(t.calls.find(c => c[0] === 'toast')[1]).toBe('AIR retiré des favoris');
  });
  it('boutons réglages / assistant (quand présents) naviguent', () => {
    const t = makeDash().mount();
    const el = parseHTML('<div><div id="js-settings-btn"></div><div id="js-assistant-btn"></div></div>');
    t.g.SCREEN_BIND.dashboard(el, 'dashboard');
    el.querySelector('#js-settings-btn').click(); el.querySelector('#js-assistant-btn').click();
    expect(t.calls.filter(c => c[0] === 'go')).toEqual([['go', 'settings'], ['go', 'assistant']]);
  });
  it('pastille de fraîcheur : verte < 5 min, orange < 1 h, grise sinon ou sans date ; recalculée chaque minute', () => {
    const now = 1_700_000_000_000;
    const colour = lastPriceUpdate => { const t = makeDash({ S: { lastPriceUpdate }, now }).mount(); return t.dot.style.background; };
    expect(colour(now - 60_000)).toBe('var(--gain)');
    expect(colour(now - 10 * 60_000)).toBe('#F59E0B');
    expect(colour(now - 2 * 3600_000)).toBe('var(--text3)');
    expect(colour(0)).toBe('var(--text3)');
    expect(colour(now - 5 * 60_000)).toBe('#F59E0B');   // borne : exactement 5 min → plus « frais »
    expect(colour(now - 60 * 60_000)).toBe('var(--text3)');
    const t = makeDash({ S: { lastPriceUpdate: now - 60_000 }, now }).mount();
    expect(t.intervals).toHaveLength(1);
    expect(t.intervals[0].ms).toBe(60_000);
    t.S.lastPriceUpdate = now - 30 * 60_000; t.intervals[0].fn();
    expect(t.dot.style.background).toBe('#F59E0B');
  });
  it('un seul minuteur : l ancien est annulé à chaque nouveau rendu du même élément', () => {
    const t = makeDash().mount();
    expect(t.el._freshTimer).toBe('tm1');
    t.g.SCREEN_BIND.dashboard(t.el, 'dashboard');
    expect(t.calls.filter(c => c[0] === 'clearInterval').map(c => c[1])).toEqual([undefined, 'tm1']);
    expect(t.el._freshTimer).toBe('tm2');
  });
  it('sans pastille dans la page, la mise à jour de fraîcheur est ignorée', () => {
    const t = makeDash();
    t.g.document.getElementById = () => null;
    expect(() => t.mount()).not.toThrow();
  });
});
