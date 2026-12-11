import { describe, it, expect, vi } from 'vitest';
import { loadClassic } from '../helpers/load-classic.js';
import { appFmt, FX } from '../helpers/app-fmt.js';
import { parseHTML } from '../helpers/mini-dom.js';

// Écran Comptes (js/screens/accounts.ts) : résumé, groupes repliables, cartes en liste ou en grille, clics.
// Règles de groupes et sous-titres : accounts-groups / accounts-sub. Ici : le HTML complet et les interactions.

const rules = loadClassic('js/features/account-rules.ts', { exports: ['ACCOUNT_TYPE_GROUPS', 'accTypeTone'] });
const PEA = "Plan d'Épargne en Actions (PEA)", CTO = 'Compte-Titres Ordinaire', CC = 'Compte courant', LA = 'Livret A', AV = 'Assurance-vie';
const hold = (o = {}) => ({ id: 'h' + Math.random(), ticker: 'X', quantity: 1, avgBuyPrice: 100, currency: 'EUR', pnlRef: 10, pnl: 10, ...o });
const acc = (o) => ({ id: 'a', name: 'Compte', type: PEA, value: 1000, currency: 'EUR', holdings: [hold()], ...o });

function make({ accounts, S: s = {}, perf = {}, skip = false } = {}) {
  const accs = accounts ?? [acc({ id: 'pea', name: 'PEA <Bourso>', value: 6000 }), acc({ id: 'cto', name: 'CTO', type: CTO, value: 2000, holdings: [hold({ pnlRef: -50 })] }), acc({ id: 'cc', name: 'Courant', type: CC, value: 2000, holdings: [] })];
  const S = { accounts: accs, currency: 'EUR', privacy: false, screen: 'comptes', accountsView: 'list', accGroupsClosed: [], search: 'x', sort: 'name', sortDir: 1, accountId: null, ...s };
  const fm = appFmt(S), calls = [], rec = n => vi.fn((...a) => { calls.push([n, ...a]); });
  const g = { S, ...fm, ...rules, FX_RATES: FX, SCREEN_BIND: {}, _skipAccAnim: skip, go: k => { if (k === S.screen) return; calls.push(['go', k]); S.screen = k; }, saveSettings: rec('saveSettings'), renderScreen: rec('renderScreen'),
    openAccMenu: rec('openAccMenu'), openAccModal: rec('openAccModal'), bindAccDrag: rec('bindAccDrag'),
    renderTopBar: (extra, title) => `<div class="top-bar"><div class="top-bar-title">${title}</div>${extra}</div>`,
    _SVG_VIEW_LIST: '<i class="ic-list"></i>', _SVG_VIEW_GRID: '<i class="ic-grid"></i>',
    totalWealth: () => S.accounts.filter(a => !a.observer).reduce((s, a) => s + a.value, 0), accShare: () => 1,
    accTypeBadgeHTML: (t, sz) => `<i class="bdg" data-size="${sz}">${t}</i>`, accPerfPctNow: a => (a.id in perf ? perf[a.id] : null),
    isSavingsAccount: a => a.type === LA, openHoldings: h => h, ACCOUNT_TYPE_INFO: { [PEA]: {}, [CTO]: {}, [CC]: {}, [LA]: {}, [AV]: {} } };
  const m = loadClassic('js/screens/accounts.ts', { globals: g, exports: ['renderComptes', 'setSkip: v => { _skipAccAnim = v; }', 'getSkip: () => _skipAccAnim'] });
  const t = { S, calls, g, ...m, names: () => calls.map(c => c[0]) };
  t.mount = () => { t.html = m.renderComptes(); t.el = parseHTML(t.html); g.SCREEN_BIND.comptes(t.el, 'comptes'); return t; };
  return t;
}
const num = x => globalThis.PU.fmtCur(x, 'EUR');

describe('Comptes : affichage', () => {
  it('aucun compte : message vide, pas de résumé, bouton de vue en « grille »', () => {
    const t = make({ accounts: [], S: { accountsView: 'grid' } }); const dom = parseHTML(t.renderComptes());
    expect(dom.textContent).toContain('Aucun compte');
    expect(dom.querySelector('.accg-sum')).toBeNull();
    expect(dom.querySelector('#js-acc-view').getAttribute('title')).toBe('Vue grille');   // pas de grille sans compte
    expect(dom.querySelector('.top-bar-title').textContent).toBe('Comptes');
    expect(dom.querySelector('#js-acc-add')).toBeTruthy();
  });
  it('résumé : nombre de comptes financiers (observateurs exclus), total, barre et légende des groupes', () => {
    const t = make({ accounts: [acc({ id: 'a', value: 6000 }), acc({ id: 'b', type: CC, value: 4000 }), acc({ id: 'o', type: CTO, value: 900, observer: true })] });
    const dom = parseHTML(t.renderComptes());
    expect(dom.querySelector('.accg-sum .t-label').textContent).toBe('Comptes financiers · 2');
    expect(dom.querySelector('.accg-total').textContent).toBe(num(10000));
    expect(dom.querySelectorAll('.accg-bar span')).toHaveLength(2);
    expect(dom.querySelector('.accg-leg').textContent).toContain('Bourse et crypto 60 %');
    expect(dom.querySelector('.accg-leg').textContent).toContain('Comptes courants 40 %');
  });
  it('un seul groupe : ni barre ni légende ; groupe sans valeur : absent de la barre', () => {
    expect(parseHTML(make({ accounts: [acc()] }).renderComptes()).querySelector('.accg-bar')).toBeNull();
    const zero = parseHTML(make({ accounts: [acc({ value: 500 }), acc({ id: 'z', type: CC, value: 0, holdings: [] })] }).renderComptes());
    expect(zero.querySelectorAll('.accg-bar span')).toHaveLength(1);
  });
  it('groupes dans l\'ordre, avec nombre de comptes (pluriel), part du financier (virgule) et total', () => {
    const t = make(); const dom = parseHTML(t.renderComptes());
    const heads = dom.querySelectorAll('.accg-head');
    expect(heads.map(h => h.dataset.agroup)).toEqual(['bourse', 'courant']);
    expect(heads[0].textContent).toContain('2 comptes');
    expect(heads[0].textContent).toContain('80 % du financier');
    expect(heads[1].textContent).toContain('1 compte');
    expect(heads[1].textContent).not.toContain('1 comptes');
    expect(heads[1].textContent).toContain('20 % du financier');
    expect(heads[0].getAttribute('aria-expanded')).toBe('true');
  });
  it('part décimale du groupe : arrondie au dixième, avec virgule', () => {
    const t = make({ accounts: [acc({ id: 'a', value: 1 }), acc({ id: 'b', type: CC, value: 2, holdings: [] })] });
    expect(t.renderComptes()).toContain('33,3 % du financier');
  });
  it('groupe replié : liste des comptes absente, aria-expanded faux, chevron « vers la droite »', () => {
    const t = make({ S: { accGroupsClosed: ['bourse'] } }); const dom = parseHTML(t.renderComptes());
    expect(dom.querySelector('[data-glist="bourse"]')).toBeNull();
    expect(dom.querySelector('[data-glist="courant"]')).toBeTruthy();
    expect(dom.querySelector('[data-agroup="bourse"]').getAttribute('aria-expanded')).toBe('false');
    expect(dom.querySelector('[data-agroup="bourse"] path').getAttribute('d')).toBe('M9 6l6 6-6 6');
    expect(dom.querySelector('[data-agroup="courant"] path').getAttribute('d')).toBe('M6 9l6 6 6-6');
  });
  it('carte en liste : nom échappé, sous-titre, valeur, pastille du type, bouton d\'actions', () => {
    const dom = parseHTML(make().renderComptes());
    const card = dom.querySelector('.acc-row[data-acc="pea"]');
    expect(card.textContent).toContain('PEA <Bourso>');
    expect(card.querySelector('.acc-sub').textContent).toBe('1 valeur');
    expect(card.textContent).toContain(num(6000));
    expect(card.querySelector('.bdg').dataset.size).toBe('36');
    expect(card.querySelector('[data-menu="pea"]')).toBeTruthy();
  });
  it('performance : celle des flux quand elle est calculable, sinon P&L ÷ investi (devise appli) ; « — » sans position', () => {
    const t = make({ perf: { pea: 7.5 } }); const dom = parseHTML(t.renderComptes());
    expect(dom.querySelector('.acc-row[data-acc="pea"]').textContent).toContain(globalThis.PU.fmtPct(7.5));
    expect(dom.querySelector('.acc-row[data-acc="cto"]').textContent).toContain(globalThis.PU.fmtPct(-50 / 100 * 100));   // -50 sur 100 investis
    expect(dom.querySelector('.acc-row[data-acc="cc"]').textContent).toContain('—');
  });
  it('performance : P&L ÷ investi converti dans la devise de l\'appli, classe gain / perte', () => {
    const a = acc({ id: 'u', holdings: [hold({ currency: 'USD', avgBuyPrice: 108, quantity: 1, pnlRef: 10 })] });   // investi 108 USD = 100 EUR
    const dom = parseHTML(make({ accounts: [a] }).renderComptes());
    const card = dom.querySelector('.acc-row[data-acc="u"]');
    expect(card.textContent).toContain(globalThis.PU.fmtPct(10));
    expect(card.querySelector('.' + globalThis.PU.pctClass(10))).toBeTruthy();
    const loss = parseHTML(make({ accounts: [acc({ id: 'l', holdings: [hold({ pnlRef: -10 })] })] }).renderComptes()).querySelector('.acc-row[data-acc="l"]');
    expect(loss.querySelector('.' + globalThis.PU.pctClass(-10))).toBeTruthy();
    expect(globalThis.PU.pctClass(10)).not.toBe(globalThis.PU.pctClass(-10));
  });
  it('P&L absent (pnlRef) : retombe sur pnl ; ni l\'un ni l\'autre : 0', () => {
    const a = acc({ id: 'u', holdings: [hold({ pnlRef: undefined, pnl: 20, avgBuyPrice: 100 })] });
    expect(make({ accounts: [a] }).renderComptes()).toContain(globalThis.PU.fmtPct(20));
    const z = acc({ id: 'z', holdings: [hold({ pnlRef: undefined, pnl: undefined })] });
    expect(make({ accounts: [z] }).renderComptes()).toContain(globalThis.PU.fmtPct(0));
  });
  it('compte observateur : étiquette, estompé, hors total', () => {
    const t = make({ accounts: [acc({ id: 'a' }), acc({ id: 'o', name: 'Conjoint', observer: true })] });
    const card = parseHTML(t.renderComptes()).querySelector('.acc-row[data-acc="o"]');
    expect(card.textContent).toContain('Observateur');
    expect(card.getAttribute('style')).toContain('opacity:.72');
  });
  it('compte dans une autre devise : valeur convertie dans sa devise ; confidentialité : montants masqués', () => {
    const t = make({ accounts: [acc({ id: 'u', currency: 'USD', value: 1000 })] });
    expect(t.renderComptes()).toContain(globalThis.PU.fmtNative(1000 * 1.08, 'USD'));
    const p = make({ S: { privacy: true } }).renderComptes();
    expect(p).toContain('● ● ●');
    expect(p).not.toContain(num(6000));
  });
  it('vue grille : cartes carrées, bouton « Vue liste », barre de poids (hors observateur) à la couleur du type', () => {
    const t = make({ S: { accountsView: 'grid' }, accounts: [acc({ id: 'a', value: 750 }), acc({ id: 'b', type: CC, value: 250, holdings: [] }), acc({ id: 'o', type: CTO, observer: true, value: 99 })] });
    const dom = parseHTML(t.renderComptes());
    expect(dom.querySelector('#js-acc-view').getAttribute('title')).toBe('Vue liste');
    expect(dom.querySelectorAll('.acc-card-grid')).toHaveLength(3);
    expect(dom.querySelector('.acc-card-grid[data-acc="a"] .acc-bar-fill').getAttribute('style')).toContain('width:75.0%');
    expect(dom.querySelector('.acc-card-grid[data-acc="a"] .acc-bar-fill').getAttribute('style')).toContain('background:var(--tp-bourse)');
    expect(dom.querySelector('.acc-card-grid[data-acc="o"] .acc-bar')).toBeNull();
    expect(dom.querySelector('.acc-card-grid[data-acc="b"]').textContent).toContain('—');
  });
  it('animation d\'apparition : active, sauf juste après un déplacement ; le drapeau se remet à zéro', () => {
    const t = make();
    expect(t.renderComptes()).toContain(' anim');
    const s = make({ skip: true });
    expect(s.renderComptes()).not.toContain(' anim');
    expect(s.getSkip()).toBe(false);
    expect(s.renderComptes()).toContain(' anim');
  });
});

describe('Comptes : interactions', () => {
  it('toucher un compte : l\'ouvre ; compte différent → recherche et tri remis à zéro', () => {
    const t = make().mount();
    t.el.querySelector('.acc-row[data-acc="cto"] .flex1').click();
    expect(t.S.accountId).toBe('cto');
    expect([t.S.search, t.S.sort, t.S.sortDir]).toEqual(['', 'value', -1]);
    expect(t.calls.filter(c => c[0] === 'go')).toEqual([['go', 'account']]);   // la carte et sa zone interne écoutent le même clic : go() ignore le 2e appel
  });
  it('même compte que celui déjà ouvert : filtres de la fiche conservés', () => {
    const t = make({ S: { accountId: 'cto' } }).mount();
    t.el.querySelector('.acc-row[data-acc="cto"] .flex1').click();
    expect([t.S.search, t.S.sort, t.S.sortDir]).toEqual(['x', 'name', 1]);
  });
  it('bouton ⋮ : ouvre le menu du compte sans ouvrir le compte', () => {
    const t = make().mount();
    t.el.querySelector('[data-menu="pea"]').click();
    expect(t.calls.filter(c => c[0] !== 'bindAccDrag')).toEqual([['openAccMenu', 'pea']]);
    expect(t.S.accountId).toBeNull();
  });
  it('vue liste : glisser-déposer branché sur chaque groupe ; vue grille : jamais', () => {
    const l = make().mount();
    expect(l.calls.filter(c => c[0] === 'bindAccDrag').map(c => c[1].dataset.glist)).toEqual(['bourse', 'courant']);
    const g = make({ S: { accountsView: 'grid' } }).mount();
    expect(g.calls.filter(c => c[0] === 'bindAccDrag')).toHaveLength(0);
  });
  it('replier un groupe : mémorisé et sauvegardé, écran redessiné sans animation ; le déplier le retire de la liste', () => {
    const t = make().mount(); t.calls.length = 0;
    t.el.querySelector('[data-agroup="bourse"]').click();
    expect(t.S.accGroupsClosed).toEqual(['bourse']);
    expect(t.calls).toEqual([['saveSettings'], ['renderScreen', 'comptes']]);
    expect(t.getSkip()).toBe(true);
    t.S.accGroupsClosed = ['bourse', 'courant']; t.calls.length = 0;
    t.el.querySelector('[data-agroup="bourse"]').click();
    expect(t.S.accGroupsClosed).toEqual(['courant']);
  });
  it('bouton « Tout replier » : replie tous les groupes affichés ; puis « Tout déplier » les rouvre ; absent avec un seul groupe', () => {
    const t = make().mount(); t.calls.length = 0;
    const btn = () => t.el.querySelector('#js-acc-toggle-all');
    expect(btn().getAttribute('title')).toBe('Tout replier');
    btn().click();
    expect(t.S.accGroupsClosed.sort()).toEqual(['bourse', 'courant']);
    expect(t.calls).toEqual([['saveSettings'], ['renderScreen', 'comptes']]);
    expect(t.getSkip()).toBe(true);
    // rendu avec tout replié → le bouton propose de tout déplier
    const closed = make({ S: { accGroupsClosed: ['bourse', 'courant'] } }).mount();
    expect(closed.el.querySelector('#js-acc-toggle-all').getAttribute('title')).toBe('Tout déplier');
    closed.el.querySelector('#js-acc-toggle-all').click();
    expect(closed.S.accGroupsClosed).toEqual([]);
    // un groupe encore ouvert → « Tout replier »
    expect(parseHTML(make({ S: { accGroupsClosed: ['bourse'] } }).renderComptes()).querySelector('#js-acc-toggle-all').getAttribute('title')).toBe('Tout replier');
    // un seul groupe : pas de bouton (l'en-tête du groupe suffit)
    expect(parseHTML(make({ accounts: [acc()] }).renderComptes()).querySelector('#js-acc-toggle-all')).toBeNull();
  });
  it('groupes jamais repliés auparavant (réglage absent) : le premier repli fonctionne', () => {
    const t = make({ S: { accGroupsClosed: undefined } }).mount();
    t.el.querySelector('[data-agroup="courant"]').click();
    expect(t.S.accGroupsClosed).toEqual(['courant']);
  });
  it('+ : ouvre la création d\'un compte ; bouton de vue : bascule liste ↔ grille, sauvegarde et redessine', () => {
    const t = make().mount(); t.calls.length = 0;
    t.el.querySelector('#js-acc-add').click();
    expect(t.names()).toEqual(['openAccModal']);
    t.calls.length = 0; t.el.querySelector('#js-acc-view').click();
    expect(t.S.accountsView).toBe('grid');
    expect(t.calls).toEqual([['saveSettings'], ['renderScreen', 'comptes']]);
    t.el.querySelector('#js-acc-view').click();
    expect(t.S.accountsView).toBe('list');
  });
  it('bouton de regroupement : propose l\'autre regroupement, mémorisé et redessiné ; absent sans compte', () => {
    const t = make().mount(); t.calls.length = 0;
    const btn = () => t.el.querySelector('#js-acc-groupby');
    expect(btn().getAttribute('title')).toBe('Regrouper par établissement');
    btn().click();
    expect(t.S.accountsGroupBy).toBe('bank');
    expect(t.calls).toEqual([['saveSettings'], ['renderScreen', 'comptes']]);
    t.mount();
    expect(btn().getAttribute('title')).toBe('Regrouper par type');
    btn().click();
    expect(t.S.accountsGroupBy).toBe('type');
    expect(parseHTML(make({ accounts: [] }).renderComptes()).querySelector('#js-acc-groupby')).toBeNull();
  });
  it('par établissement : nom échappé en titre de groupe, non répété sous les comptes', () => {
    const t = make({ S: { accountsGroupBy: 'bank' }, accounts: [acc({ id: 'a', bank: 'A"<b>' })] });
    const dom = parseHTML(t.renderComptes());
    expect(dom.querySelector('.accg-head b').textContent).toBe('A"<b>');
    expect(dom.querySelector('.acc-sub').textContent).toBe('1 valeur');
    expect(t.renderComptes()).not.toContain('A"<b>');
  });
  it('tout replier / déplier : les replis de l\'autre regroupement sont conservés', () => {
    const accounts = [acc({ id: 'a', bank: 'X' }), acc({ id: 'b', bank: 'Y' })];
    const t = make({ accounts, S: { accountsGroupBy: 'bank', accGroupsClosed: ['courant'] } }).mount();
    t.el.querySelector('#js-acc-toggle-all').click();
    expect(t.S.accGroupsClosed).toEqual(['courant', 'bank:x', 'bank:y']);
    t.mount().el.querySelector('#js-acc-toggle-all').click();
    expect(t.S.accGroupsClosed).toEqual(['courant']);
  });
});
