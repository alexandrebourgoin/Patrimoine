import { beforeEach, describe, expect, it } from 'vitest';
import '../../src/utils.ts';
import { loadClassic } from '../helpers/load-classic.js';
import { LOAN } from '../helpers/loan.js';
import { parseHTML } from '../helpers/mini-dom.js';

// Accueil et Analyse : mêmes agrégats (js/features/wealth.ts), chargés pour de vrai.
const calc = loadClassic('js/features/realestate-calc.ts', { globals: LOAN, exports: ['immoCalc'] });
const wealth = loadClassic('js/features/wealth.ts', { globals: calc, exports: ['wealthBreakdown', 'analysisData', 'wealthProperties', 'accShare'] });
const TODAY = '2026-11-22';
// Couleurs, segments et donut + légende : partagés par l'Analyse et l'Accueil (js/features/charts.ts)
const charts = loadClassic('js/features/charts.ts', {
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
  renderTopBar: (extra = '') => '<TOPBAR/>' + extra, genHistData: () => Object.assign([100, 110], { real: true }), histSvg: () => '<svg/>', chartWidth: () => 300,
  donutSvg: () => '<svg/>', SCREEN_BIND: {}, renderDcaProjectionNow: () => '<PROJECTION/>',
});
beforeEach(() => {
  S = { privacy: false, lastPriceUpdate: null, targets: {}, watchlist: [], histPeriod: '1M', accounts: [{ id: 'a', name: 'PEA', type: 'Plan d\'Épargne en Actions (PEA)', value: 1000, change1d: 1, holdings: [hold()] }] };
  props = []; readWarnings = [];
});

// Courbe du patrimoine net : vrais calculs (js/features/net-history.ts, js/screens/net-chart.ts)
const netG = () => {
  const g = { ...globals(), wealthProperties: wealth.wealthProperties, accShare: wealth.accShare, creditTotals: () => ({ myRemaining: 0 }),
    accFlows: () => [], loadWealth: () => [], crRead: () => [], saveSettings: () => {} };
  const nh = loadClassic('js/features/net-history.ts', { globals: g, exports: ['netSeries', 'netPeriodOf', 'NET_PERIODS', 'NET_PERIOD_LABEL', '_nhDate'] });
  return { ...g, ...nh, ...loadClassic('js/screens/net-chart.ts', { globals: { ...g, ...nh, _bindChartCursor: () => {} }, exports: ['netNow', 'netVarHTML', 'netCardHTML', 'netDecompHTML', 'bindNetCard'] }) };
};
describe('Analyse', () => {
  const render = () => loadClassic('js/screens/analysis.ts', { globals: netG(), exports: ['renderAnalysis'] }).renderAnalysis();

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
  const load = () => loadClassic('js/screens/analysis.ts', { globals: netG(), exports: ['renderAnalysis', 'synSquarify', 'synTargetsData', 'synTargetsTotal', 'synMapItems', 'synTargetsDefined', 'synTargetsSuggest'] });
  it('carte Patrimoine : net, financier, immobilier et crédits (en % des actifs)', () => {
    props = [prop()];
    const html = render();
    expect(html).toMatch(/Financier<br><span class="t-sm"><b>1 %<\/b> des actifs · 1 compte<\/span><\/span><span class="syn-cell-v t-num ">1000.00/);
    expect(html).toMatch(/Immobilier<br><span class="t-sm"><b>99 %<\/b> des actifs · 1 bien<\/span><\/span><span class="syn-cell-v t-num ">100000.00/);
    expect(html).toMatch(/Crédits<br><span class="t-sm"><b>\d+ %<\/b> des actifs<\/span><\/span><span class="syn-cell-v t-num loss">− \d/);
    expect(html).toContain('%</b> des actifs');
    expect(html).toContain('1 bien');
  });
  it('sans bien ni crédit : ni immobilier ni crédits, « aucune dette »', () => {
    const html = render();
    expect(html.includes('Crédits<br>')).toBe(false);
    expect(html.includes('Immobilier<br>')).toBe(false);
    expect(html).toContain('aucune dette');
  });
  it('plus de courbe ni de camemberts (déjà sur l\'Accueil) ; carte des avoirs, exposition, écarts, projection repliée', () => {
    const html = render();
    expect(html).not.toContain('js-net-card');
    expect(html).not.toContain('Par type de compte');
    for (const t of ['Où est votre argent', 'Exposition', 'Projection et objectifs']) expect(html).toContain(t);
    expect(html).toContain('<details class="syn-fold"');
    expect(html).toContain('<PROJECTION/>');
    expect(html).toContain('data-syn-map="Comptes"');
    expect(html).toContain('data-syn-expo="Devises"');
  });
  it('exposition repliable (12/12) : fermée par défaut, résumé des deux premières lignes, ouverte si demandé', () => {
    let m = loadClassic('js/screens/analysis.ts', { globals: netG(), exports: ['synExpoHTML', '_syn', '_synExpo'] });
    const d = { byGeo: { France: 60, USA: 30, Japon: 10 }, bySec: {}, byCcy: { EUR: 70, USD: 30 } };
    let h = m.synExpoHTML(d);
    expect(h).toContain('<details class="syn-fold" id="syn-expo-fold"><summary>');
    expect(h).toContain('Pays : France 60 % · USA 30 %');
    expect(h).toContain('data-syn-expo="Secteurs"');   // boutons et barres dans la partie dépliée
    m._syn.expo = 'Devises';
    expect(m.synExpoHTML(d)).toContain('Devises : Euro (EUR) 70 % · Dollar US (USD) 30 %');
    m._syn.expo = 'Secteurs';
    expect(m.synExpoHTML(d)).toContain('Aucun titre');
    m._synExpo.open = true;
    expect(m.synExpoHTML(d)).toContain('id="syn-expo-fold" open');
  });
  it('patrimoine net négatif : la synthèse reste affichée, l\'immobilier négatif est signalé sous la carte', () => {
    props = [prop({ loan: { amount: 300000, rate: 2, years: 20, payment: 0, first: '' } })];
    const html = render();
    expect(html).toContain('Où est votre argent');
    expect(html).toMatch(/Immobilier : -?−?\d.*net \(crédits supérieurs à la valeur\)/);
  });
  it('carte en blocs : les rectangles couvrent toute la carte, proportionnels aux valeurs', () => {
    const r = load().synSquarify([{ name: 'A', value: 50 }, { name: 'B', value: 30 }, { name: 'C', value: 15 }, { name: 'D', value: 5 }]);
    expect(r).toHaveLength(4);
    const area = r.reduce((s, x) => s + x.w * x.h, 0);
    expect(area).toBeCloseTo(10000, 0);
    expect(r[0].w * r[0].h / 10000).toBeCloseTo(0.5, 3);
    r.forEach(x => { expect(x.x).toBeGreaterThanOrEqual(-1e-9); expect(x.x + x.w).toBeLessThanOrEqual(100 + 1e-6); expect(x.y + x.h).toBeLessThanOrEqual(100 + 1e-6); });
  });
  it('vue Comptes : un bloc par compte (ma part) + immobilier net, cliquable vers le compte', () => {
    props = [prop()];
    const m = load();
    const items = m.synMapItems(wealth.analysisData(S.accounts, props, TODAY, () => 0), 'Comptes');
    expect(items.map(i => i.name)).toEqual(['Immobilier net', 'PEA']);
    expect(items[1].acc).toBe('a');
  });
  it('carte : le montant n\'est jamais dans un bloc, la légende liste chaque élément avec % et montant', () => {
    props = [prop()];
    const html = render();
    expect(html).toMatch(/class="syn-leg"[^>]*>\s*<i[^>]*><\/i><span class="syn-leg-n">Actions<\/span><span class="t-num"><b>\d+ %<\/b> <span class="t-sm">· 1000.00/);
    expect(html).not.toMatch(/syn-tm-b[^>]*>[^<]*<b>[^<]*<\/b><span>[^<]*·/);
  });
  it('carte : forme enregistrée (Blocs par défaut, Camembert, Barres), la légende suit sauf en barres', () => {
    props = [prop()];
    const html = render();
    expect(html).toContain('class="syn-tm"');
    expect(html).not.toContain('data-syn-chart');   // plus de pastilles : un bouton dans la barre du haut
    // le bouton annonce la forme suivante
    expect(html).toMatch(/<TOPBAR\/><div class="top-btn tap" id="js-syn-chart"[^>]*title="Afficher en camembert"[^>]*data-next="Camembert"/);
    // Mêmes données, autre forme enregistrée dans les réglages
    const mm = loadClassic('js/screens/analysis.ts', { globals: netG(), exports: ['renderAnalysis'] });
    S.synChart = 'Camembert';
    const pie = mm.renderAnalysis();
    expect(pie).toContain('data-next="Barres"');
    expect(pie).toContain('class="syn-pie"');
    expect(pie).not.toContain('class="syn-tm"');
    expect(pie).toContain('class="syn-legend"');
    S.synChart = 'Barres';
    const bars = mm.renderAnalysis();
    expect(bars).toContain('data-next="Blocs"');
    expect(bars).toContain('class="syn-bars"');
    expect(bars).not.toContain('class="syn-legend"');
    expect(bars).not.toContain('class="syn-tm"');
    expect(bars).toMatch(/class="bar-name">Actions<\/span><span class="t-num"[^>]*><b>[\d.]+ %<\/b> <span class="t-sm">· 1000.00/);
    S.synChart = 'inconnu';   // valeur illisible : retour aux blocs
    const back = mm.renderAnalysis();
    expect(back).toContain('class="syn-tm"');
    expect(back).toContain('data-next="Camembert"');
  });
  it('le bouton de la barre du haut passe à la forme suivante en boucle, l\'enregistre et redessine l\'écran', () => {
    props = [prop()];
    const calls = [];
    const g = { ...netG(), SCREEN_BIND: {}, bindDcaProjection: () => {}, saveSettings: () => calls.push('save'), renderScreen: () => calls.push('render') };
    const m = loadClassic('js/screens/analysis.ts', { globals: g, exports: ['renderAnalysis'] });
    const click = () => { const el = parseHTML(m.renderAnalysis()); g.SCREEN_BIND.analysis(el, 'analysis'); el.querySelector('#js-syn-chart').click(); };
    click();
    expect(S.synChart).toBe('Camembert');
    expect(calls).toEqual(['save', 'render']);
    click(); expect(S.synChart).toBe('Barres');
    click(); expect(S.synChart).toBe('Blocs');
    S.synChart = 'illisible'; click(); expect(S.synChart).toBe('Camembert');   // valeur inconnue = blocs, donc suivant = camembert
  });
  it('allocation cible non définie (vide ou valeurs d\'origine 60/25/10/5) : pas d\'écarts, deux façons d\'en définir une', () => {
    const m = load();
    expect(render()).not.toContain('Centre = cible');
    expect(render()).toContain('Aucune : définissez la répartition que vous visez');
    expect(render()).toContain('id="syn-tgt-profile"');
    expect(m.synTargetsDefined({})).toBe(false);
    expect(m.synTargetsDefined({ Action: 60, ETF: 25, Obligation: 10, Cash: 5 })).toBe(false);
    expect(m.synTargetsDefined({ Action: 70, ETF: 30 })).toBe(true);
    expect(m.synTargetsDefined({ Action: 60, ETF: 25, Obligation: 10, Cash: 5, set: true })).toBe(true);
    S.targets = { Action: 100, set: true };
    expect(render()).toContain('Centre = cible');
    expect(render()).toContain('<b>Allocation cible</b>');
  });
  it('profil investisseur : invitation sans profil ; sinon profil, jauge vous / cible, conseils et avertissement en saisie', () => {
    const risk = loadClassic('js/features/risk-profile.ts', { exports: ['riskProfileById', 'riskProfileResult', 'riskAllocation', 'riskTargetRisky', 'riskCurrentRisky', 'riskProfileDrift'] });
    const withRisk = () => loadClassic('js/screens/analysis.ts', { globals: { ...netG(), ...risk }, exports: ['renderAnalysis', '_syn', '_synProf'] });
    S.user = { name: '' };
    expect(withRisk().renderAnalysis()).toContain('5 questions pour savoir quelle part de risque vous convient');
    S.user.risk = { birthYear: 1974, horizon: 3, reaction: 2, loss: 2, id: 'equilibre', at: TODAY };
    let html = withRisk().renderAnalysis();
    // section repliable (12/12) : le résumé donne le profil et la part risquée ; la jauge et les liens sont dedans
    expect(html).toContain('<details class="syn-fold" id="syn-prof-fold"><summary><span><b>Mon profil : Équilibré</b><span class="t-sm"> (ajusté pour votre âge)</span>');
    expect(html).toContain("100 % d'actifs risqués pour une cible de 50 %</span>");
    expect(html).toContain('Vous avez <b>100 %</b> d\'actifs risqués pour une cible de <b>50 %</b> : plus de risque que votre cible.');
    expect(html).toContain('id="syn-basics"');
    expect(html).toContain('Revoir mon profil');
    expect(html).not.toContain('À revoir');
    // profil que l'âge a fait baisser depuis son enregistrement (12/12) : signalé dans le résumé et dans la section
    S.user.risk = { birthYear: 1983, horizon: 3, reaction: 2, loss: 2, id: 'dynamique', at: '2025-06-01' };
    const drifted = withRisk().renderAnalysis();
    expect(drifted).toContain('À revoir : Équilibré conseillé avec votre âge');
    expect(drifted).toContain('le profil conseillé passe de Dynamique à Équilibré');
    S.user.risk = { birthYear: 1974, horizon: 3, reaction: 2, loss: 2, id: 'equilibre', at: TODAY };
    const opened = withRisk(); opened._synProf.open = true;
    expect(opened.renderAnalysis()).toContain('id="syn-prof-fold" open');
    const m = withRisk();
    m._syn.edit = true; m._syn.prefill = { ...risk.riskAllocation('equilibre'), ETF: 60, Cash: 0, 'Fonds euros': 0 };
    html = m.renderAnalysis();
    expect(html).toContain('conseillé 35 %');
    expect(html).toContain("l'allocation conseillée pour votre profil");
    expect(html).toMatch(/75 % d'actifs risqués, plus que votre profil Équilibré \(50 %\)/);
  });
  it('allocation cible en saisie : « Annuler » sort sans question si rien n\'a changé, sinon demande confirmation (16/12/2026)', () => {
    const confirms = [], renders = [];
    const g = { ...netG(), SCREEN_BIND: {}, bindDcaProjection: () => {}, saveSettings() {}, saveData() {}, renderScreen: () => renders.push(1),
      openConfirm: (msg, fn, ok, cancel) => confirms.push({ msg, fn, ok, cancel }) };
    const m = loadClassic('js/screens/analysis.ts', { globals: g, exports: ['renderAnalysis', '_syn'] });
    const open = () => { m._syn.edit = true; m._syn.tgt = true; const el = parseHTML(m.renderAnalysis()); g.SCREEN_BIND.analysis(el, 'analysis'); return el; };
    let el = open();
    el.querySelector('#syn-tgt-cancel').click();
    expect(confirms).toHaveLength(0);
    expect(m._syn.edit).toBe(false);
    el = open();
    const row = el.querySelector('[data-tgt-row="Immobilier"]'); if (row) row.toggleAttribute = () => {};   // absent du mini-DOM
    el.querySelector('#syn-tgt').fire('input');
    el.querySelector('#syn-tgt-cancel').click();
    expect(m._syn.edit).toBe(true);
    expect(confirms[0].msg).toBe('Vous avez commencé une saisie. Abandonner sans enregistrer ?');
    confirms[0].fn();
    expect(m._syn.edit).toBe(false);
  });
  it('première saisie : proposée depuis la répartition actuelle, total 100', () => {
    const t = load().synTargetsSuggest({ Actions: 333, 'ETF / Fonds': 333, Cash: 334 }, false);
    expect(t.Action + t.ETF + t.Cash).toBe(100);
  });
  it('objectifs : tous les types d\'actifs, écart en euros, immobilier seulement s\'il est inclus', () => {
    const m = load();
    const byAsset = { Actions: 600, 'ETF / Fonds': 200, 'Fonds euros': 100, Crypto: 100, Immobilier: 1000 };
    const t = m.synTargetsData(byAsset, { Action: 50, ETF: 30, 'Fonds euros': 10, Crypto: 10 });
    expect(t.base).toBe(1000);
    expect(t.rows.map(r => r.label)).toEqual(['Actions', 'ETF / Fonds', 'Obligations', 'Fonds euros', 'Cash', 'Crypto']);
    expect(t.rows.find(r => r.key === 'ETF').gap).toBe(100);
    expect(t.rows.find(r => r.key === 'Action').gap).toBe(-100);
    const ti = m.synTargetsData(byAsset, { Immobilier: 50, immo: true });
    expect(ti.base).toBe(2000);
    expect(ti.rows.at(-1).label).toBe('Immobilier');
    expect(m.synTargetsTotal({ Action: 60, Immobilier: 40 })).toBe(60);
    expect(m.synTargetsTotal({ Action: 60, Immobilier: 40, immo: true })).toBe(100);
  });
  it('exposition par pays : au plus 7 lignes + « Autres »', () => {
    S.accounts[0].holdings = Array.from({ length: 10 }, (_, i) => hold({ country: 'Pays' + i, valueRef: 100 - i }));
    S.accounts[0].value = 1000;
    const html = render();
    expect((html.match(/class="bar-name"/g) || []).length).toBe(8);
    expect(html).toContain('<span class="bar-name">Autres</span>');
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
  // Tuiles cliquables et bloc « À surveiller » : vrais modules (js/features/home-watch.ts, js/screens/home-links.ts) ;
  // courbe et « Ce qui a changé » : vrais calculs (js/features/net-history.ts, js/screens/net-chart.ts)
  let HW;
  const links = () => {
    const hw = loadClassic('js/features/home-watch.ts', { exports: ['HOME_WATCH', 'homeWatchItems'] });
    Object.assign(hw.HOME_WATCH, HW);
    return loadClassic('js/screens/home-links.ts', { globals: { ...globals(), ...hw }, exports: ['homeTilesHTML', 'homeWatchHTML', 'bindHomeLinks', 'homeReadWarningsHTML'] });
  };
  beforeEach(() => { HW = {}; });
  const render = () => loadClassic('js/screens/dashboard.ts', { globals: { ...netG(), ...links() }, exports: ['renderDash'] }).renderDash();

  it('plus de camembert des grandes classes sur l\'accueil (il reste dans l\'Analyse) ; un lien ouvre l\'Analyse', () => {
    props = [prop()];
    const html = render();
    expect(html.includes('Grandes classes')).toBe(false);
    expect(html).toContain('data-wgo="analysis"');
  });
  it('affichez le patrimoine NET (comptes + immobilier − crédits)', () => {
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
    const hw = loadClassic('js/features/home-watch.ts', { exports: ['HOME_WATCH', 'homeWatchItems'] });
    const mk = g => loadClassic('js/screens/home-links.ts', { globals: { ...globals(), ...hw, ...g }, exports: ['homeReadWarningsHTML', 'homeReadWarnings'] });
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
    const L = loadClassic('js/screens/home-links.ts', {
      globals: { ...globals(), ...(() => { const hw = loadClassic('js/features/home-watch.ts', { exports: ['HOME_WATCH', 'homeWatchItems'] }); Object.assign(hw.HOME_WATCH, HW); return hw; })(),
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
    const src = readFileSync('src/js/screens/accounts.ts', 'utf8');
    expect(src).toContain('accTypeBadgeHTML(a.type,36)');
    expect(src).toContain('% du financier</span>');
  });
});
