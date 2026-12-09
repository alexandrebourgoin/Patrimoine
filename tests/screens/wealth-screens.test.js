import { beforeEach, describe, expect, it } from 'vitest';
import '../../utils.js';
import { loadClassic } from '../helpers/load-classic.js';
import { LOAN } from '../helpers/loan.js';

// Accueil et Analyse : mêmes agrégats (js/features/wealth.js), chargés pour de vrai.
const calc = loadClassic('js/features/realestate-calc.js', { globals: LOAN, exports: ['immoCalc'] });
const wealth = loadClassic('js/features/wealth.js', { globals: calc, exports: ['wealthBreakdown', 'analysisData', 'wealthProperties', 'accShare'] });
const TODAY = '2026-11-22';
// Couleurs, segments et donut + légende : partagés par l'Analyse et l'Accueil (js/features/charts.js)
const charts = loadClassic('js/features/charts.js', {
  globals: { esc: s => globalThis.PU.esc(s), masked: v => v.toFixed(2) },
  exports: ['buildSegs', 'donutBlock', 'pocketNotes', 'pocketNotesHTML', 'POCKET_C', 'ASSET_C', 'ACCTYPE_C', 'SEC_C'],
});

const prop = (over = {}) => ({ id: 'im1', name: 'Appart', kind: 'main', buyDate: '2025-09-11', price: 100000, notary: 0, works: 0, otherFees: 0, growth: 0, loan: { amount: 90000, rate: 0, years: 10, payment: 0, first: '' }, ...over });
const hold = (over = {}) => ({ ticker: 'MC', type: 'Action', country: 'France', sector: 'Luxe', value: 1000, valueRef: 1000, pnlRef: 100, avgBuyPrice: 100, quantity: 10, currency: 'EUR', ...over });

let S, props, readWarnings = [];
const globals = () => ({
  ...charts,
  S,
  imRead: () => props,
  _dayKey: () => TODAY,
  accCash: () => 0,
  wealthNow: () => wealth.wealthBreakdown(S.accounts, props, TODAY),
  analysisNow: () => wealth.analysisData(S.accounts, props, TODAY, () => 0),
  masked: v => v.toFixed(2), esc: s => globalThis.PU.esc(s), fmtCur: v => v.toFixed(2) + ' €', fmtPct: v => v.toFixed(2) + ' %',
  timeSince: () => 'à l\'instant', toRefCcy: v => v, sparkData: () => [1, 2], totalWealth: () => S.accounts.filter(a => !a.observer).reduce((s, a) => s + a.value, 0),
  homeReadWarnings: () => readWarnings,
  renderTopBar: () => '<TOPBAR/>', genHistData: () => Object.assign([100, 110], { real: true }), histSvg: () => '<svg/>', chartWidth: () => 300,
  donutSvg: () => '<svg/>', SCREEN_BIND: {}, renderDcaProjectionNow: () => '<PROJECTION/>',
});
beforeEach(() => {
  S = { privacy: false, lastPriceUpdate: null, targets: {}, watchlist: [], histPeriod: '1M', accounts: [{ id: 'a', name: 'PEA', type: 'Plan d\'Épargne en Actions (PEA)', value: 1000, change1d: 1, holdings: [hold()] }] };
  props = []; readWarnings = [];
});

// Courbe du patrimoine net : vrais calculs (js/features/net-history.js, js/screens/net-chart.js)
const netG = () => {
  const g = { ...globals(), wealthProperties: wealth.wealthProperties, accShare: wealth.accShare, creditTotals: () => ({ myRemaining: 0 }),
    accFlows: () => [], loadWealth: () => [], crRead: () => [], saveSettings: () => {} };
  const nh = loadClassic('js/features/net-history.js', { globals: g, exports: ['netSeries', 'netPeriodOf', 'NET_PERIODS', 'NET_PERIOD_LABEL', '_nhDate'] });
  return { ...g, ...nh, ...loadClassic('js/screens/net-chart.js', { globals: { ...g, ...nh, _bindChartCursor: () => {} }, exports: ['netNow', 'netVarHTML', 'netCardHTML', 'netDecompHTML', 'bindNetCard'] }) };
};
describe('Analyse', () => {
  const render = () => loadClassic('js/screens/analysis.js', { globals: netG(), exports: ['renderAnalysis'] }).renderAnalysis();

  it('la synthèse vient APRÈS la barre du haut (et non plus injectée avant elle)', () => {
    props = [prop()];
    const html = render();
    expect(html.indexOf('<TOPBAR/>')).toBeGreaterThanOrEqual(0);
    expect(html.indexOf('<TOPBAR/>')).toBeLessThan(html.indexOf('Patrimoine net'));
  });
  it('une seule carte de synthèse, intitulée « Patrimoine net » ; plus de carte « Comptes financiers » affichant le net', () => {
    props = [prop()];
    const html = render();
    expect(html.match(/Patrimoine net/g)).toHaveLength(1);
    expect(html.includes('Comptes financiers</div>')).toBe(false);
  });
  it('avec un bien : brut, crédits restants, immobilier brut et comptes financiers sont affichés avec les bons montants', () => {
    props = [prop()];
    const html = render();
    expect(html).toContain('Patrimoine brut</span><span class="t-num">101000.00');
    expect(html).toContain('Crédits immobiliers restants</span><span class="t-num">');
    expect(html).toContain('Dont immobilier brut</span><span class="t-num">100000.00');
    expect(html).toContain('Dont comptes financiers</span><span class="t-num">1000.00');
    expect(html).toContain('1 bien immobilier');
  });
  it('sans bien : pas de lignes brut / crédits', () => {
    const html = render();
    expect(html.includes('Crédits immobiliers')).toBe(false);
    expect(html).toContain('Dont comptes financiers');
  });
  it('courbe du patrimoine net avec ses périodes, juste après la synthèse', () => {
    const html = render();
    expect(html).toContain('Évolution du patrimoine net');
    expect(html).toContain('data-nperiod="YTD"');
    expect(html.indexOf('wl-card')).toBeLessThan(html.indexOf('js-net-card'));
    expect(html).toContain('hist-range');
  });
  it('contient les répartitions et les objectifs repliés', () => {
    const html = render();
    for (const t of ['Grandes classes', "Par type d'actif", 'Par type de compte', 'Répartition géographique', 'Par secteur', "Objectifs d'allocation"])
      expect(html).toContain(t);
    expect(html).toContain('<details');
    expect(html).toContain('<PROJECTION/>');           // projection du patrimoine, déplacée depuis le DCA
    expect(html).not.toContain('DCA et projection');   // ancien lien supprimé
  });
  it('légende des donuts : le montant est sous le nom (aucune troncature de nom à cause du montant)', () => {
    const html = render();
    expect(html).toContain('class="leg-line"><span class="leg-name">Bourse</span>');
  });
  it('liste en barres : au plus 7 lignes + « Autres »', () => {
    S.accounts[0].holdings = Array.from({ length: 10 }, (_, i) => hold({ country: 'Pays' + i, valueRef: 100 - i }));
    S.accounts[0].value = 1000;
    const html = render();
    expect((html.match(/class="bar-name"/g) || []).length).toBeGreaterThanOrEqual(8);   // géographie : 7 + Autres (+ secteurs)
    expect(html).toContain('<span class="bar-name">Autres</span>');
  });
  it('patrimoine net négatif (crédits supérieurs aux actifs) : l\'analyse reste affichée, la classe négative est signalée', () => {
    props = [prop({ loan: { amount: 300000, rate: 2, years: 20, payment: 0, first: '' } })];
    const html = render();
    expect(html.includes('Aucune donnée</div>\n    </div>')).toBe(false);
    expect(html).toContain('Grandes classes');
    expect(html).toMatch(/Immobilier : -?−?\d.*net \(crédits supérieurs à la valeur\)/);
  });
  it('aucune donnée : message vide avec la barre du haut', () => {
    S.accounts = [];
    const html = render();
    expect(html).toContain('Aucune donnée');
    expect(html).toContain('<TOPBAR/>');
  });
  it('nom de compte / titre HTML échappé', () => {
    S.accounts[0].type = '<img onerror=x>';
    expect(render().includes('<img onerror=x>')).toBe(false);
  });
});

describe('notes sous le camembert des grandes classes (Accueil et Analyse)', () => {
  it('autres crédits : signalés, car la somme des classes dépasse le net de leur montant', () => {
    const d = { byPocket: { Bourse: 1000 }, wealth: { otherDebt: 300 } };
    expect(charts.pocketNotes(d)).toEqual(['Autres crédits : −300.00, déduits du patrimoine net mais non répartis par classe : la somme des classes dépasse le net de ce montant.']);
    const sum = Object.values(d.byPocket).reduce((s, v) => s + v, 0);
    expect(sum - d.wealth.otherDebt).toBe(700);
  });
  it('classe nette négative : signalée (absente du camembert)', () => {
    expect(charts.pocketNotes({ byPocket: { Bourse: 1000, Immobilier: -5000 }, wealth: { otherDebt: 0 } }))
      .toEqual(['Immobilier : -5000.00 net (crédits supérieurs à la valeur), non représenté dans le graphique.']);
  });
  it('rien à signaler : pas de note', () => expect(charts.pocketNotesHTML({ byPocket: { Bourse: 1 }, wealth: { otherDebt: 0 } })).toBe(''));
});

describe('Accueil', () => {
  // Tuiles cliquables et bloc « À surveiller » : vrais modules (js/features/home-watch.js, js/screens/home-links.js) ;
  // courbe et « Ce qui a changé » : vrais calculs (js/features/net-history.js, js/screens/net-chart.js)
  let HW;
  const links = () => {
    const hw = loadClassic('js/features/home-watch.js', { exports: ['HOME_WATCH', 'homeWatchItems'] });
    Object.assign(hw.HOME_WATCH, HW);
    return loadClassic('js/screens/home-links.js', { globals: { ...globals(), ...hw }, exports: ['homeTilesHTML', 'homeWatchHTML', 'bindHomeLinks', 'homeReadWarningsHTML'] });
  };
  beforeEach(() => { HW = {}; });
  const render = () => loadClassic('js/screens/dashboard.js', { globals: { ...netG(), ...links() }, exports: ['renderDash'] }).renderDash();

  it('plus de camembert des grandes classes sur l\'accueil (il reste dans l\'Analyse) ; un lien ouvre l\'Analyse', () => {
    props = [prop()];
    const html = render();
    expect(html.includes('Grandes classes')).toBe(false);
    expect(html).toContain('data-wgo="analysis"');
  });
  it('affiche le patrimoine NET (comptes + immobilier − crédits)', () => {
    props = [prop()];
    const html = render();
    const net = wealth.wealthBreakdown(S.accounts, props, TODAY).net;
    expect(html).toContain('Patrimoine net');
    expect(html).toContain(net.toFixed(2) + ' €');
  });
  it('sans bien ni crédit : tuiles Comptes / Immobilier cliquables, pas de tuile crédits', () => {
    const html = render();
    expect(html).toContain('1000.00 €');
    expect(html).toContain('data-wgo="comptes"');
    expect(html).toContain('data-wgo="immo"');
    expect(html.includes('data-wgo="credits"')).toBe(false);
  });
  it('avec des autres crédits : tuile « Autres crédits » cliquable, montant négatif', () => {
    const html = links().homeTilesHTML({ financial: 1000, property: 0, debt: 0, otherDebt: 300, count: 0, credits: 1, gross: 1000, net: 700 });
    expect(html).toMatch(/data-wgo="credits"><span class="home-tile-k">Autres crédits<\/span><span class="home-tile-v t-num">−300.00/);
  });
  it('avec un bien : tuile « Immobilier net » = valeur − crédits immobiliers, vers le module', () => {
    props = [prop()];
    const wl = wealth.wealthBreakdown(S.accounts, props, TODAY);
    const html = render();
    expect(html).toContain(`data-wgo="immo"><span class="home-tile-k">Immobilier net</span><span class="home-tile-v t-num">${(wl.property - wl.debt).toFixed(2)}`);
  });
  it('crédits ou biens illisibles : avertissement dans la carte du patrimoine', () => {
    const hw = loadClassic('js/features/home-watch.js', { exports: ['HOME_WATCH', 'homeWatchItems'] });
    const mk = g => loadClassic('js/screens/home-links.js', { globals: { ...globals(), ...hw, ...g }, exports: ['homeReadWarningsHTML', 'homeReadWarnings'] });
    expect(mk({ crReadError: () => '' }).homeReadWarnings()).toEqual([]);
    const bad = mk({ crReadError: () => 'JSON invalide' });
    expect(bad.homeReadWarnings().map(w => w.go)).toEqual(['credits']);
    expect(bad.homeReadWarningsHTML()).toContain('Crédits illisibles : le patrimoine net ne déduit pas les autres crédits.');
  });
  it('« À surveiller » : absent sans élément ; trié alerte > échéance proche > info ; une source en erreur est ignorée', () => {
    expect(render().includes('À surveiller')).toBe(false);
    HW = {
      a: () => [{ level: 'info', text: 'Info', go: 'dca' }],
      b: () => { throw new Error('panne'); },
      c: () => [{ level: 'soon', when: '2026-12-05', text: 'Échéance B', go: 'credits' }, { level: 'soon', when: '2026-12-01', text: 'Échéance A', go: 'immo' }],
      d: () => [{ level: 'alert', text: 'Alerte <b>', go: 'orders' }],
    };
    const html = render();
    expect(html).toContain('À surveiller');
    const order = ['Alerte &lt;b&gt;', 'Échéance A', 'Échéance B', 'Info'].map(t => html.indexOf(t));
    expect(order.every(i => i > 0)).toBe(true);
    expect([...order].sort((x, y) => x - y)).toEqual(order);
    // ordre de l'accueil : patrimoine, évolution, puis « À surveiller »
    expect(html.indexOf('Patrimoine net')).toBeLessThan(html.indexOf('js-net-card'));
    expect(html.indexOf('js-net-card')).toBeLessThan(html.indexOf('À surveiller'));
  });
  it('« À surveiller » en mode discret : le montant masqué s\'affiche (span), pas son code HTML', () => {
    HW = { d: () => [{ level: 'info', text: 'DCA « Mon <DCA> »', go: 'dca', sub: '<span class="prv">● ● ●</span> assurance comprise' }] };
    const html = render();
    expect(html).toContain('<div class="t-sm"><span class="prv">● ● ●</span> assurance comprise</div>');
    expect(html).not.toContain('&lt;span class=');
    expect(html).toContain('Mon &lt;DCA&gt;');
  });
  it('toucher une tuile ou un élément ouvre son module ; un compte précis s ouvre directement', () => {
    HW = { t: () => [{ level: 'info', text: 'PEA 5 ans', go: 'account', accountId: 'a' }] };
    const calls = [];
    const L = loadClassic('js/screens/home-links.js', {
      globals: { ...globals(), ...(() => { const hw = loadClassic('js/features/home-watch.js', { exports: ['HOME_WATCH', 'homeWatchItems'] }); Object.assign(hw.HOME_WATCH, HW); return hw; })(),
        runShortcut: k => calls.push(['module', k]), go: k => calls.push(['go', k, S.accountId]) },
      exports: ['bindHomeLinks'],
    });
    const mk = data => { const o = { dataset: data, on: null, addEventListener: (t, f) => { o.on = f; } }; return o; };
    const rows = [mk({ wgo: 'immo' })], items = [mk({ hw: '0' })];
    L.bindHomeLinks({ querySelectorAll: sel => (sel === '[data-wgo]' ? rows : items) });
    S.accountId = null;
    rows[0].on(); items[0].on();
    expect(calls).toEqual([['module', 'immo'], ['go', 'account', 'a']]);
  });
  it('plus de variation du jour ni de P&L des positions ; la variation affichée est celle de la période', () => {
    const html = render();
    expect(html.includes('Variation du jour')).toBe(false);
    expect(html.includes('P&amp;L')).toBe(false);
    expect(html).toContain('id="js-net-var"');
    expect(html).toContain('sur 1 mois');
  });
  it('périodes 1M 3M 6M 1A YTD Tout ; l\'ancienne période « 1S » devient « 1M »', () => {
    S.histPeriod = '1S';
    const html = render();
    expect([...html.matchAll(/data-nperiod="([^"]+)"/g)].map(m => m[1])).toEqual(['1M', '3M', '6M', '1A', 'YTD', 'Tout']);
    expect(html).toMatch(/nc-period on" data-nperiod="1M"/);
  });
  it('conserve la fraîcheur des cours quand elle est connue', () => {
    S.lastPriceUpdate = Date.now();
    expect(render()).toContain('Cours · à l\'instant');
  });
  it('mode confidentialité : le montant net n\'apparaît pas', () => {
    S.privacy = true;
    props = [prop()];
    const html = render();
    const net = wealth.wealthBreakdown(S.accounts, props, TODAY).net;
    expect(html.includes(net.toFixed(2))).toBe(false);
  });
  it('la courbe est celle du patrimoine NET, même avec un bien', () => {
    props = [prop()];
    const html = render();
    expect(html).toContain('Évolution du patrimoine net');
    expect(html.includes('Évolution des comptes financiers')).toBe(false);
  });
  it('sans rien du tout : ni courbe ni lien vers l\'Analyse', () => {
    S.accounts = [];
    const html = render();
    expect(html.includes('js-net-card')).toBe(false);
    expect(html.includes('data-wgo="analysis"')).toBe(false);
  });
});

describe('Comptes : liste lisible', () => {
  it('part du financier légendée par groupe ; le type est porté par la pastille (sous-titre : tests/screens/accounts-sub.test.js)', async () => {
    const { readFileSync } = await import('node:fs');
    const src = readFileSync('js/screens/accounts.js', 'utf8');
    expect(src).toContain('accTypeBadgeHTML(a.type,40)');
    expect(src).toContain('% du financier</span>');
  });
});
