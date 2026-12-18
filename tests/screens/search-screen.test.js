import { describe, it, expect, vi } from 'vitest';
import { loadClassic } from '../helpers/load-classic.js';
import { appFmt } from '../helpers/app-fmt.js';
import { parseHTML, El } from '../helpers/mini-dom.js';

// Écran Recherche (js/screens/search.ts) : titres détenus et mouvements, filtres, résultats vides, suggestions, clics.
// Le HTML réellement produit est parsé et les clics sont rejoués dessus.

const buy = (qty, price, date) => ({ date, type: 'BUY', qty, price });
const sell = (qty, price, date) => ({ date, type: 'SELL', qty, price });
const div = (qty, price, date) => ({ date, type: 'DIV', qty, price });
const hold = (o) => ({ id: o.ticker, type: 'Action', sector: 'Tech', country: 'USA', currency: 'EUR', quantity: 1, avgBuyPrice: 10, currentPrice: 10, value: 10, valueRef: 10, pnl: 0, pnlPct: 0,
  transactions: [buy(1, 10, '2024-01-01')], ...o });

function make({ accounts, S: s = {}, DB } = {}) {
  const accs = accounts ?? [
    { id: 'a1', name: 'PEA Boursorama', type: 'PEA', holdings: [
      hold({ ticker: 'AIR', name: 'Airbus', sector: 'Industrie', country: 'France', valueRef: 1500, pnlPct: 12.5, pnl: 150, transactions: [buy(10, 100, '2024-01-10'), div(10, 2, '2024-09-10')] }),
      hold({ ticker: 'MC', name: 'LVMH', sector: 'Luxe', valueRef: 800, pnlPct: -3, pnl: -24, transactions: [buy(2, 400, '2024-03-05'), sell(1, 450, '2024-06-20')] }),
    ] },
    { id: 'a2', name: 'CTO <IBKR>', type: 'CTO', holdings: [hold({ ticker: 'NVDA', name: 'Nvidia', type: 'Action', sector: 'Tech', currency: 'USD', valueRef: 3000, pnlPct: 40, pnl: 900, transactions: [buy(5, 100, '2025-02-01')] })] },
    { id: 'a3', name: 'Vide', type: 'CTO', holdings: [] },
  ];
  const S = { accounts: accs, currency: 'EUR', privacy: false, srchMode: undefined, srchQuery: '', ...s };
  const fm = appFmt(S), calls = [], rec = n => vi.fn((...a) => { calls.push([n, ...a]); });
  const holdingClosed = h => !!h && h.type !== 'Cash' && (h.transactions || []).length > 0 && !(Math.abs(+h.quantity || 0) > 1e-9);
  const document = { createElement: tag => new El(tag) };
  const g = { S, ...fm, SCREEN_BIND: {}, document, go: rec('go'), toast: rec('toast'), openCfModal: rec('openCfModal'), renderTopBar: (x, title) => `<div class="top-bar"><div class="top-bar-title">${title}</div></div>`,
    openHoldings: hs => (hs || []).filter(h => !holdingClosed(h)), accTypeBadgeHTML: (t) => `<i class="bdg">${t}</i>`,
    SECURITIES_DB: DB ?? { AIR: { name: 'Airbus SE', type: 'Action', country: 'France' }, AI: { name: 'Air Liquide', type: 'Action', country: 'France' }, MC: { name: 'LVMH', type: 'Action', country: 'France' },
      NVDA: { name: 'Nvidia', type: 'Action', country: 'USA' }, VWCE: { name: 'Vanguard FTSE All-World', type: 'ETF', country: 'Irlande' } } };
  const savings = loadClassic('js/features/savings.ts', { exports: ['isSavingsAccount'] });
  Object.assign(g, loadClassic('js/screens/account.ts', {
    globals: { ...fm, ...savings, SCREEN_BIND: {}, _qtyOnDay: vi.fn() },
    exports: ['collectAccountMoves', 'moveDetail', 'MOVE_STYLE'],
  }));
  const m = loadClassic('js/screens/search.ts', { globals: g, exports: ['renderRecherche', 'srchResults', 'srchTxResults'] });
  const t = { S, calls, g, ...m, names: () => calls.map(c => c[0]) };
  t.mount = () => { t.el = parseHTML(m.renderRecherche()); g.SCREEN_BIND.recherche(t.el, 'recherche'); t.inp = t.el.querySelector('#js-srch-inp'); t.res = t.el.querySelector('#js-srch-results'); t.ac = t.el.querySelector('#js-srch-ac'); return t; };
  t.type = v => { t.inp.value = v; t.inp.fire('input', { target: t.inp }); };
  t.rows = () => t.res.querySelectorAll('.hold-item');
  return t;
}
const text = (html) => parseHTML(html).textContent;

// ═══════════════════════════════════════════════
describe('Recherche : écran', () => {
  it('barre du haut, champ de saisie, deux modes (Titres par défaut) et placeholder du mode', () => {
    const t = make(); const dom = parseHTML(t.renderRecherche());
    expect(dom.querySelector('.top-bar-title').textContent).toBe('Recherche');
    expect(dom.querySelector('#js-srch-inp').placeholder).toBe('Nom, ticker, secteur…');
    expect(dom.querySelectorAll('[data-srchmode]').map(e => [e.dataset.srchmode, e.classList.contains('on')])).toEqual([['titres', true], ['mouvements', false]]);
    const m = parseHTML(make({ S: { srchMode: 'mouvements' } }).renderRecherche());
    expect(m.querySelector('#js-srch-inp').placeholder).toBe('Ticker, date, compte…');
    expect(m.querySelector('[data-srchmode="mouvements"]').classList.contains('on')).toBe(true);
  });
  it('recherche mémorisée : champ prérempli (échappé) et bouton ✕ ; sans recherche : pas de ✕', () => {
    const q = make({ S: { srchQuery: 'a"b<c' } }).renderRecherche();
    expect(q).toContain('value="a&quot;b&lt;c"');
    expect(parseHTML(q).querySelector('#js-srch-clr')).toBeTruthy();
    expect(parseHTML(make().renderRecherche()).querySelector('#js-srch-clr')).toBeNull();
  });
});

describe('Recherche : titres', () => {
  it('sans recherche : positions groupées par compte (nom échappé), comptes sans position ouverte omis', () => {
    const t = make(); const html = t.srchResults('', 'titres'); const dom = parseHTML(html);
    expect(dom.querySelectorAll('.hold-item').map(r => r.dataset.hid)).toEqual(['AIR', 'MC', 'NVDA']);
    expect(html).toContain('CTO &lt;IBKR&gt;');
    expect(html).not.toContain('Vide');
  });
  it('positions soldées masquées', () => {
    const t = make({ accounts: [{ id: 'a', name: 'X', type: 'CTO', holdings: [hold({ ticker: 'OLD', name: 'Old', quantity: 0, transactions: [buy(1, 1, '2024-01-01'), sell(1, 2, '2024-02-01')] }), hold({ ticker: 'NEW', name: 'New' })] }] });
    expect(parseHTML(t.srchResults('', 'titres')).querySelectorAll('.hold-item').map(r => r.dataset.hid)).toEqual(['NEW']);
    expect(t.srchResults('old', 'titres')).toContain('Aucun résultat pour');
  });
  it('aucun compte : « Aucun compte »', () => {
    expect(text(make({ accounts: [] }).srchResults('', 'titres'))).toBe('Aucun compte');
  });
  it('requête : filtrez insensible à la casse sur le nom, le ticker, le secteur et le type', () => {
    const t = make(); const ids = q => parseHTML(t.srchResults(q, 'titres')).querySelectorAll('.hold-item').map(r => r.dataset.hid);
    expect(ids('LVM')).toEqual(['MC']);
    expect(ids('nvda')).toEqual(['NVDA']);
    expect(ids('industrie')).toEqual(['AIR']);
    expect(ids('ACTION')).toEqual(['AIR', 'MC', 'NVDA']);
    expect(ids('  ')).toEqual(['AIR', 'MC', 'NVDA']);    // espaces seuls = pas de recherche
  });
  it('aucun résultat : message avec la requête échappée', () => {
    const html = make().srchResults('<b>zz', 'titres');
    expect(html).toContain('Aucun résultat pour <strong>&lt;b&gt;zz</strong>');
  });
  it('ligne : 4 premières lettres du ticker, nom, valeur (devise appli), compte · type, performance colorée', () => {
    const t = make({ accounts: [{ id: 'a', name: 'Cpt', type: 'CTO', holdings: [hold({ ticker: 'ABCDEFG', name: 'Long', valueRef: 1234.5, pnl: -5, pnlPct: -2.5 })] }] });
    const row = parseHTML(t.srchResults('', 'titres')).querySelector('.hold-item');
    expect(row.dataset.accid).toBe('a');
    expect(row.querySelector('.ticker').textContent).toBe('ABCD');
    expect(row.textContent).toContain(globalThis.PU.fmtCur(1234.5, 'EUR'));
    expect(row.textContent).toContain('Cpt · Action');
    expect(row.querySelector('.t-loss').textContent).toBe(globalThis.PU.fmtPct(-2.5));
  });
  it('valeur : celle en devise appli (valueRef), à défaut la valeur de la position ; confidentialité : masquée', () => {
    const noRef = make({ accounts: [{ id: 'a', name: 'C', type: 'CTO', holdings: [hold({ ticker: 'X', name: 'X', valueRef: undefined, value: 77 })] }] });
    expect(noRef.srchResults('', 'titres')).toContain(globalThis.PU.fmtCur(77, 'EUR'));
    const prv = make({ S: { privacy: true } }).srchResults('', 'titres');
    expect(prv).toContain('● ● ●');
    expect(prv).not.toContain(globalThis.PU.fmtCur(1500, 'EUR'));
  });
});

describe('Recherche : mouvements', () => {
  it('retrouvez les flux du livret par note, type ou date affichée et ouvrez le mouvement sélectionné', () => {
    const t = make({ S: { srchMode: 'mouvements', search: 'filtrez local sans résultat' }, accounts: [{
      id: 'livret', name: 'Mon Livret', type: 'Livret A', holdings: [], cashflows: [
        { id: 'c1', type: 'DEP', date: '2025-01-03', amount: 30, note: 'Virement du mois' },
        { id: 'c2', type: 'INT', date: '2025-02-13', amount: 4 },
        { id: 'c3', type: 'WIT', date: '2025-03-03', amount: 10, ccy: 'USD' },
      ],
    }] }).mount();
    for (const query of ['virement', 'versement', 'interets', t.g.fmtDate('2025-02-13'), 'retrait']) {
      t.type(query);
      expect(t.rows()).toHaveLength(1);
      t.rows()[0].click();
    }
    expect(t.rows()[0].textContent).toContain('-' + t.g.fmtNative(10, 'USD'));
    expect(t.S.accountId).toBe('livret');
    expect(t.calls.filter(c => c[0] === 'openCfModal').map(c => c[2].id)).toEqual(['c1','c1','c2','c2','c3']);
    expect(t.names()).not.toContain('go');
  });
  it('gardez la référence de la bonne ligne sans identifiant même si la liste change ensuite', () => {
    const first = { type: 'DEP', date: '2025-01-03', amount: 30 };
    const second = { ...first };
    const account = { id: 'a', name: 'Compte', holdings: [], cashflows: [first, second] };
    const t = make({ S: { srchMode: 'mouvements' }, accounts: [account] }).mount();
    account.cashflows.reverse();
    t.rows()[1].click();
    expect(t.calls.at(-1)[2]).toBe(second);
  });
  it('un mouvement synchronisé reste consultable sur la fiche du compte', () => {
    const account = { id: 'a', name: 'Compte', sync: {}, holdings: [], cashflows: [{ type: 'DEP', date: '2025-01-03', amount: 30 }] };
    const t = make({ S: { srchMode: 'mouvements' }, accounts: [account] }).mount();
    t.rows()[0].click();
    expect(t.calls).toContainEqual(['go', 'account']);
    expect(t.names()).not.toContain('openCfModal');
  });
  it('signalez un résultat devenu indisponible avant le branchement des clics', () => {
    const account = { id: 'a', name: 'Compte', holdings: [], cashflows: [{ type: 'DEP', date: '2025-01-03', amount: 30 }] };
    const t = make({ S: { srchMode: 'mouvements' }, accounts: [account] });
    const screen = parseHTML(t.renderRecherche());
    account.cashflows = [];
    t.g.SCREEN_BIND.recherche(screen);
    screen.querySelector('.hold-item').click();
    expect(t.calls).toContainEqual(['toast', 'Mouvement introuvable']);
    expect(t.names()).not.toContain('openCfModal');
  });
  it('enregistrer depuis la recherche actualise le montant et permet de rouvrir la ligne', () => {
    const account = { id: 'a', name: 'Compte', holdings: [], cashflows: [{ type: 'WIT', date: '2025-01-03', amount: 30, note: 'Courses' }] };
    const t = make({ S: { srchMode: 'mouvements', srchQuery: 'Courses' }, accounts: [account] }).mount();
    const fields = new Map();
    const field = id => {
      if (!fields.has(id)) fields.set(id, new El('div', { id }));
      return fields.get(id);
    };
    const { openCfModal } = loadClassic('js/modals/cashflow.ts', {
      globals: { ...t.g, document: { getElementById: field, querySelectorAll: () => [] },
        FX_RATES: { EUR: 1 }, isSavingsAccount: () => false, envelopeDepositRoom: () => null,
        renderScreen() {}, refreshMain: () => t.mount() },
      exports: ['openCfModal'],
    });
    t.g.openCfModal.mockImplementation(openCfModal);
    t.rows()[0].click();
    expect(field('cf-amount').value).toBe('30');
    field('cf-amount').value = '45';
    field('cf-submit').click();
    expect(t.rows()[0].textContent).toContain(t.g.fmtNative(45, 'EUR'));
    expect(t.inp.value).toBe('Courses');
    t.rows()[0].click();
    expect(field('cf-amount').value).toBe('45');
    expect(t.g.openCfModal.mock.lastCall[1]).toBe(account.cashflows[0]);
  });
  const dates = t => parseHTML(t.srchTxResults('')).querySelectorAll('.hold-item').map(r => r.querySelector('.hold-item-bot .t-sm').textContent);
  it('du plus récent au plus ancien, avec leur type, signe et montant dans la devise du titre', () => {
    const t = make(); const rows = parseHTML(t.srchTxResults('')).querySelectorAll('.hold-item');
    expect(rows.map(r => r.querySelector('.tx-dot').textContent)).toEqual(['ACH', 'DIV', 'VTE', 'ACH', 'ACH']);
    expect(rows[0].textContent).toContain('NVDA · Nvidia');
    expect(rows[0].textContent).toContain('-' + globalThis.PU.fmtNative(500, 'USD'));
    expect(rows[1].textContent).toContain('+' + globalThis.PU.fmtNative(20, 'EUR'));
    expect(rows[2].textContent).toContain('+' + globalThis.PU.fmtNative(450, 'EUR'));
    expect(rows[2].textContent).toContain('1 × ' + globalThis.PU.fmtNative(450, 'EUR'));
  });
  it('sans recherche : 30 derniers seulement, avec leur en-tête', () => {
    const many = Array.from({ length: 40 }, (_, i) => buy(1, 1, `2024-01-${String((i % 28) + 1).padStart(2, '0')}`));
    const t = make({ accounts: [{ id: 'a', name: 'C', type: 'CTO', holdings: [hold({ ticker: 'X', name: 'X', transactions: many })] }] });
    const html = t.srchTxResults('');
    expect(parseHTML(html).querySelectorAll('.hold-item')).toHaveLength(30);
    expect(html).toContain('30 derniers mouvements');
  });
  it('recherche : ticker, nom, date, nom du compte, ou type (achat / vente / dividende, abréviations)', () => {
    const t = make(); const n = q => parseHTML(t.srchTxResults(q)).querySelectorAll('.hold-item').length;
    expect(n('mc')).toBe(2);
    expect(n('airbus')).toBe(2);
    expect(n('2024-03')).toBe(1);
    expect(n('boursorama')).toBe(4);
    expect(n('ibkr')).toBe(1);
    expect(n('achat')).toBe(3);
    expect(n('vte')).toBe(1);
    expect(n('vente')).toBe(1);
    expect(n('dividende')).toBe(1);
    expect(n('  AIR  ')).toBe(2);                 // espaces autour ignorés
  });
  it('en-tête : nombre de résultats, pluriel seulement au-delà de 1', () => {
    const t = make();
    expect(t.srchTxResults('vente')).toContain('1 résultat<');
    expect(t.srchTxResults('achat')).toContain('3 résultats');
  });
  it('aucun mouvement enregistré / aucun résultat pour la requête (échappée)', () => {
    expect(text(make({ accounts: [{ id: 'a', name: 'C', type: 'CTO', holdings: [] }] }).srchTxResults(''))).toBe('Aucun mouvement enregistré');
    expect(make().srchTxResults('<i>zz')).toContain('Aucun résultat pour <strong>&lt;i&gt;zz</strong>');
  });
  it('srchResults route vers les mouvements selon le mode ; mode lu dans S sinon', () => {
    const t = make();
    expect(t.srchResults('vente', 'mouvements')).toContain('1 résultat');
    t.S.srchMode = 'mouvements';
    expect(t.srchResults('vente')).toContain('1 résultat');
  });
  it('confidentialité : montants masqués', () => {
    expect(make({ S: { privacy: true } }).srchTxResults('')).toContain('● ● ●');
  });
});

// ═══════════════════════════════════════════════
describe('Recherche : interactions', () => {
  it('saisie : mémorisée, résultats remplacés, bouton ✕ créé une seule fois et retiré quand le champ est vidé', () => {
    const t = make().mount();
    expect(t.rows()).toHaveLength(3);
    t.type('lv');
    expect(t.S.srchQuery).toBe('lv');
    expect(t.rows().map(r => r.dataset.hid)).toEqual(['MC']);
    expect(t.el.querySelectorAll('#js-srch-clr')).toHaveLength(1);
    t.type('lvm');
    expect(t.el.querySelectorAll('#js-srch-clr')).toHaveLength(1);
    t.type('');
    expect(t.el.querySelector('#js-srch-clr')).toBeNull();
    expect(t.rows()).toHaveLength(3);
  });
  it('✕ créé à la saisie : vide le champ, relancez la recherche à vide, redonne le focus', () => {
    const t = make().mount(); t.type('lv'); t.inp.focus = vi.fn();
    t.el.querySelector('#js-srch-clr').click();
    expect(t.inp.value).toBe('');
    expect(t.S.srchQuery).toBe('');
    expect(t.rows()).toHaveLength(3);
    expect(t.inp.focus).toHaveBeenCalled();
    expect(t.el.querySelector('#js-srch-clr')).toBeNull();
  });
  it('✕ présent dès l\'ouverture (recherche mémorisée) : vide aussi le champ et masquez les suggestions', () => {
    const t = make({ S: { srchQuery: 'lv' } }).mount(); t.inp.focus = vi.fn(); t.ac.style.display = 'block';
    t.el.querySelector('#js-srch-clr').click();
    expect(t.inp.value).toBe('');
    expect(t.S.srchQuery).toBe('');
    expect(t.ac.style.display).toBe('none');
    expect(t.inp.focus).toHaveBeenCalled();
  });
  it('un résultat ouvre la fiche du titre dans son compte, y compris après une nouvelle recherche', () => {
    const t = make().mount();
    t.rows().find(r => r.dataset.hid === 'NVDA').click();
    expect(t.S.accountId).toBe('a2'); expect(t.S.holdingId).toBe('NVDA');
    expect(t.calls).toEqual([['go', 'stock']]);
    t.calls.length = 0; t.type('lv');
    t.rows()[0].click();
    expect([t.S.accountId, t.S.holdingId]).toEqual(['a1', 'MC']);
    expect(t.calls).toEqual([['go', 'stock']]);
  });
  it('suggestions : jusqu\'à 6 titres de la base (ticker qui commence par, ou nom qui contient), avec type et pays', () => {
    const t = make().mount(); t.type('air');
    expect(t.ac.style.display).toBe('block');
    expect(t.ac.querySelectorAll('[data-ac]').map(e => e.dataset.ac)).toEqual(['AIR', 'AI']);
    expect(t.ac.textContent).toContain('AIR · Action · France');
    t.type('v');   // ticker commençant par V, ou nom contenant « v » (LVMH, Nvidia, Vanguard)
    expect(t.ac.querySelectorAll('[data-ac]').map(e => e.dataset.ac)).toEqual(['MC', 'NVDA', 'VWCE']);
    t.type('vwc');
    expect(t.ac.querySelectorAll('[data-ac]').map(e => e.dataset.ac)).toEqual(['VWCE']);
    const many = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`ZA${i}`, { name: 'N', type: 'Action', country: 'X' }]));
    const u = make({ DB: many }).mount(); u.type('za');
    expect(u.ac.querySelectorAll('[data-ac]')).toHaveLength(6);
  });
  it('aucune suggestion ou champ vidé : liste masquée', () => {
    const t = make().mount(); t.type('air'); t.type('qqqq');
    expect(t.ac.style.display).toBe('none');
    t.type('air'); t.type('');
    expect(t.ac.style.display).toBe('none');
  });
  it('au focus : suggestions pour le texte déjà saisi', () => {
    const t = make().mount(); t.inp.value = 'nv'; t.inp.fire('focus', { target: t.inp });
    expect(t.ac.querySelectorAll('[data-ac]').map(e => e.dataset.ac)).toEqual(['NVDA']);
  });
  it('choisir une suggestion : remplit le champ, fermez la liste, lancez la recherche, fermez le clavier', () => {
    const t = make().mount(); t.inp.blur = vi.fn(); t.type('air');
    t.ac.querySelector('[data-ac="AIR"]').click();
    expect(t.inp.value).toBe('AIR');
    expect(t.ac.style.display).toBe('none');
    expect(t.S.srchQuery).toBe('AIR');
    expect(t.rows().map(r => r.dataset.hid)).toEqual(['AIR']);
    expect(t.inp.blur).toHaveBeenCalled();
  });
  it('changer de mode : mémorisé, pastille allumée, placeholder et résultats du mode, résultats cliquables', () => {
    const t = make().mount();
    t.el.querySelector('[data-srchmode="mouvements"]').click();
    expect(t.S.srchMode).toBe('mouvements');
    expect(t.el.querySelector('[data-srchmode="mouvements"]').classList.contains('on')).toBe(true);
    expect(t.el.querySelector('[data-srchmode="titres"]').classList.contains('on')).toBe(false);
    expect(t.inp.placeholder).toBe('Ticker, date, compte…');
    expect(t.res.textContent).toContain('30 derniers mouvements');
    t.rows()[0].click();
    expect(t.calls).toEqual([['go', 'stock']]);
    t.el.querySelector('[data-srchmode="titres"]').click();
    expect(t.inp.placeholder).toBe('Nom, ticker, secteur…');
    expect(t.rows()).toHaveLength(3);
  });
  it('la recherche saisie suit le changement de mode', () => {
    const t = make().mount(); t.type('mc');
    t.el.querySelector('[data-srchmode="mouvements"]').click();
    expect(t.rows()).toHaveLength(2);
    expect(t.res.textContent).toContain('2 résultats');
  });
  it('toucher hors de la zone de recherche ferme le clavier ; toucher dedans non', () => {
    const t = make().mount(); t.inp.blur = vi.fn();
    t.el.fire('touchstart', { target: t.res });
    expect(t.inp.blur).toHaveBeenCalledTimes(1);
    t.el.fire('touchstart', { target: t.inp });
    expect(t.inp.blur).toHaveBeenCalledTimes(1);
  });
});
