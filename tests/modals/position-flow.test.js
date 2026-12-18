import { describe, it, expect, afterEach, vi } from 'vitest';
import '../../src/utils.ts';
import { loadClassic } from '../helpers/load-classic.js';

// Modales de position (js/modals/position.ts) : autocomplete ticker / ISIN / recherche en ligne, ajout d'un titre, reprise d'un
// titre soldé, modification (ticker, cours saisi à la main), suppression. Vraies règles de compte et vraies tables de titres ;
// réseau (résolution en ligne, recherche de cotations) simulé. Les règles de type d'actif à l'enregistrement sont aussi dans
// modals/account-rules.test.js.

const PU = globalThis.PU;
const FX = { EUR: 1, USD: 1.08, GBP: 1.16, CHF: 1.05, JPY: 163 };
const rules = loadClassic('js/features/account-rules.ts', { exports: ['ACCOUNT_TYPES', 'assetTypeError', 'assetTypeOptions', 'allowedAssetTypes', 'accTypeLimitError'] });
const sec = loadClassic('js/data/securities.ts', { exports: ['SECURITIES_DB', 'ISIN_MAP'] });
const symbols = loadClassic('js/features/symbols.ts', { globals: { S: {}, ...sec }, exports: ['symbolEntry', 'symbolCountryOf'] });
const PEA = "Plan d'Épargne en Actions (PEA)", CTO = 'Compte-Titres Ordinaire';

const classList = () => { const s = new Set(); return { add: c => s.add(c), remove: c => s.delete(c), contains: c => s.has(c), toggle: (c, f) => { (f === undefined ? !s.has(c) : f) ? s.add(c) : s.delete(c); } }; };
const opts = (...v) => v.map(value => ({ value, disabled: false }));
const FR = Object.entries(sec.SECURITIES_DB).find(([, s]) => s.type === 'Action' && s.country === 'France')[0];
const US = Object.entries(sec.SECURITIES_DB).find(([, s]) => s.type === 'Action' && s.country === 'USA')[0];
const [ISIN_KNOWN, ISIN_ENTRY] = Object.entries(sec.ISIN_MAP)[0];

function make({ type = CTO, holdings = [], screen = 'comptes', accountId = null, extra = {}, sync } = {}) {
  const acc = { id: 'a1', name: 'Compte', type, currency: 'EUR', value: 0, holdings, cashflows: [], ...(sync ? { sync } : {}) };
  const S = { screen, accountId, accounts: [acc] };
  const els = {}, timers = [];
  const el = id => (els[id] ??= {
    id, value: '', options: [], disabled: false, innerHTML: '', textContent: '', classList: classList(), dataset: {}, style: {}, handlers: {}, scrollTop: 0,
    addEventListener(t, f) { this.handlers[t] = f; }, focus: vi.fn(), querySelector(sel) { return sel === '.ac-cand' && this.innerHTML.includes('ac-cand') ? {} : null; },
    getBoundingClientRect: () => ({ top: 100 }),
  });
  const document = { getElementById: el, querySelectorAll: () => [] };
  for (const id of ['pos-type', 'eh-type']) { el(id).options = opts('Action', 'ETF', 'Obligation', 'Cash', 'Crypto'); el(id).value = 'Action'; }
  const toasts = [];
  const fns = {
    toast: m => toasts.push(m), refreshMain: vi.fn(), saveAccounts: vi.fn(), renderHoldsHTML: vi.fn(), renderScreen: vi.fn(), registerModal: vi.fn(),
    setSelectValue: vi.fn((sel, v) => { sel.value = v; }), symbolSet: vi.fn(), deleteHolding: vi.fn(),
    resolveTickerOnline: vi.fn(async () => null), resolveIsinOnline: vi.fn(async () => null), symbolSearchAll: vi.fn(async () => []),
  };
  const m = loadClassic('js/modals/position.ts', {
    globals: {
      ...rules, ...sec, ...symbols, S, document, PU, esc: PU.esc, window: { innerHeight: 800 }, ...fns,
      toRefCcy: (a, c) => PU.toRefCcy(a, c, FX, 'EUR'), recalcHolding: h => PU.recalcHolding(h, FX, 'EUR'), accTotal: a => PU.accTotal(a, FX, 'EUR'),
      fmtNative: (v, c) => `${v} ${c}`,
      holdingClosed: h => !!h && h.type !== 'Cash' && (h.transactions || []).length > 0 && !(Math.abs(+h.quantity || 0) > 1e-9),
      ...extra,
    },
    exports: ['openPosModal', 'closePosModal', 'openEditHolding', 'closeEditHolding', 'reopenHolding'],
  });
  const t = { S, acc, els, toasts, ...fns, ...m, click: (id) => els[id].handlers.click(), ev: (id, type, e = {}) => els[id].handlers[type](e) };
  t.typeTicker = v => { el('pos-ticker').value = v; el('pos-ticker').handlers.input(); };
  t.list = () => el('pos-ac-list');
  t.clickItem = (dataset) => el('pos-ac-list').handlers.click({ target: { closest: () => ({ dataset }) } });
  t.fill = (o = {}) => {
    const d = { ticker: FR, qty: '10', pru: '50', type: 'Action', country: 'France', currency: 'EUR', sector: 'Luxe', date: '2024-03-01', name: '', ...o };
    el('pos-ticker').value = d.ticker; el('pos-qty').value = d.qty; el('pos-pru').value = d.pru; el('pos-type').value = d.type;
    el('pos-country').value = d.country; el('pos-currency').value = d.currency; el('pos-sector').value = d.sector; el('pos-date').value = d.date; el('pos-name').value = d.name;
  };
  return t;
}
const settle = () => new Promise(r => setTimeout(r, 5));

afterEach(() => { vi.useRealTimers(); });

// ═══════════════════════════════════════════════
describe('ouverture / fermeture de la fenêtre d\'ajout', () => {
  it('remet les champs à zéro (valeurs par défaut EUR / Action / aujourd\'hui) et affichez la fenêtre', () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 4, 12, 10));
    const t = make();
    t.openPosModal('a1');
    expect(t.els['pos-ticker'].value).toBe('');
    expect(t.els['pos-currency'].value).toBe('EUR');
    expect(t.els['pos-type'].value).toBe('Action');
    expect(t.els['pos-date'].value).toBe('2026-05-12');
    expect(t.els['pos-modal-sheet'].classList.contains('show')).toBe(true);
    vi.advanceTimersByTime(330);
    expect(t.els['pos-ticker'].focus).toHaveBeenCalled();
    t.closePosModal();
    expect(t.els['pos-modal-sheet'].classList.contains('show')).toBe(false);
    expect(t.list().classList.contains('hidden')).toBe(true);
  });
  it('compte synchronisé (lecture seule) : refusé avec un message, fenêtre fermée', () => {
    const t = make({ sync: { provider: 'etoro' } });
    t.openPosModal('a1');
    expect(t.toasts).toEqual(['Compte synchronisé (lecture seule) : les positions viennent de la source']);
    expect(t.els['pos-modal-sheet']?.classList.contains('show') || false).toBe(false);
  });
});

describe('autocomplete du ticker', () => {
  it('champ vidé : liste masquée', () => {
    const t = make();
    t.typeTicker('mc'); t.typeTicker('');
    expect(t.list().classList.contains('hidden')).toBe(true);
  });
  it('propose jusqu\'à 6 titres de la base (par ticker ou nom) + « Autre cotation »', () => {
    const t = make();
    t.typeTicker('a');
    const items = t.list().innerHTML.match(/data-ticker="/g) || [];
    expect(items.length).toBeGreaterThan(0);
    expect(items.length).toBeLessThanOrEqual(6);
    expect(t.list().innerHTML).toContain('Autre cotation');
    expect(t.list().classList.contains('hidden')).toBe(false);
  });
  it('ISIN connu : ticker et fiche remplis d\'un coup, message, liste masquée', () => {
    const t = make();
    t.typeTicker(ISIN_KNOWN.toLowerCase());
    expect(t.els['pos-ticker'].value).toBe(ISIN_ENTRY.ticker);
    expect(t.els['pos-name'].value).toBe((sec.SECURITIES_DB[ISIN_ENTRY.ticker] || ISIN_ENTRY).name);
    expect(t.toasts.at(-1)).toBe(`ISIN résolu : ${ISIN_ENTRY.ticker} ✓`);
    expect(t.list().classList.contains('hidden')).toBe(true);
  });
  it('ISIN inconnu de la base : proposition de le chercher en ligne (aucun appel réseau à la frappe)', () => {
    const t = make();
    t.typeTicker('FR0000000099');
    expect(t.list().innerHTML).toContain('data-search="FR0000000099"');
    expect(t.list().innerHTML).toContain('Chercher l\'ISIN');
    expect(t.resolveIsinOnline).not.toHaveBeenCalled();
    expect(t.symbolSearchAll).not.toHaveBeenCalled();
  });
  it('rien dans la base : proposition de recherche en ligne, `<` et `&` du texte tapé échappés', () => {
    const t = make();
    t.typeTicker('zz<b>&q');
    expect(t.list().innerHTML).toContain('Chercher « ZZ&lt;B>&amp;Q » en ligne');
    expect(t.list().innerHTML).not.toContain('<b>');
  });
  it('un guillemet tapé ne casse pas l\'attribut data-search (échappé en &quot;)', () => {
    const t = make();
    t.typeTicker('zz"onmouseover="x');
    expect(t.list().innerHTML).toContain('data-search="ZZ&quot;ONMOUSEOVER=&quot;X"');
    expect(t.list().innerHTML).not.toMatch(/data-search="[^"]*"[^>]*onmouseover/i);
  });
  it('toute frappe manuelle oublie un symbole Yahoo ou une cotation précédemment choisis', async () => {
    const t = make(); t.openPosModal('a1');
    t.resolveIsinOnline.mockResolvedValue({ ticker: 'VWCE', yahooSymbol: 'VWCE.DE', name: 'Vanguard', currency: 'EUR', type: 'ETF' });
    t.els['pos-ticker'].value = 'FR0000000099';
    t.els['pos-ticker'].handlers.change(); await settle();
    t.typeTicker('MON');     // frappe manuelle
    t.fill({ ticker: 'MON', country: 'France' });
    t.click('pos-submit');
    // le dernier symbole (VWCE.DE) ne doit pas être attaché à « MON »
    expect(t.acc.holdings).toHaveLength(1);
    expect(t.acc.holdings[0].yahooSymbol).toBeUndefined();
  });
  it('clic sur un titre proposé : remplit nom, type, devise, pays, secteur depuis la base', () => {
    const t = make();
    t.typeTicker(US.slice(0, 2));
    t.clickItem({ ticker: US });
    const db = sec.SECURITIES_DB[US];
    expect(t.els['pos-ticker'].value).toBe(US);
    expect(t.els['pos-name'].value).toBe(db.name);
    expect(t.els['pos-type'].value).toBe(db.type);
    expect(t.els['pos-currency'].value).toBe(db.currency);
    expect(t.els['pos-country'].value).toBe(db.country);
    expect(t.els['pos-sector'].value).toBe(db.sector);
  });
  it('clic hors élément de liste, ou élément sans donnée : rien', () => {
    const t = make();
    t.list().handlers.click({ target: { closest: () => null } });
    t.clickItem({});
    expect(t.els['pos-name']?.value || '').toBe('');
  });
});

describe('recherche en ligne depuis la liste', () => {
  const cand = (o = {}) => ({ kind: 'yahoo', id: 'ABC.PA', ticker: 'ABC', name: 'Abc Corp (ABC)', place: 'Paris', currency: 'EUR', type: 'Action', price: 12.5, ...o });

  it('affichez « Recherche… » pendant l\'attente puis les cotations proposées (texte échappé)', async () => {
    const t = make();
    let release;
    t.symbolSearchAll.mockImplementation(() => new Promise(r => { release = r; }));
    t.typeTicker('abc');
    t.clickItem({ search: 'ABC' });
    expect(t.list().innerHTML).toContain('Recherche de « ABC »');
    expect(t.list().classList.contains('ac-wide')).toBe(true);
    release([cand({ name: '<i>Piège</i>' })]);
    await settle();
    expect(t.list().innerHTML).toContain('data-cand="0"');
    expect(t.list().innerHTML).not.toContain('<i>');
    expect(t.list().innerHTML).toContain('12.5 EUR');
    expect(t.symbolSearchAll).toHaveBeenCalledWith('ABC');
  });
  it('aucun résultat : message d\'aide ; erreur : son message', async () => {
    const t = make();
    t.clickItem({ search: 'ZZZ' }); await settle();
    expect(t.list().innerHTML).toContain('Rien trouvé');
    t.symbolSearchAll.mockRejectedValue(new Error('Réseau indisponible'));
    t.clickItem({ search: 'ZZZ' }); await settle();
    expect(t.list().innerHTML).toContain('Réseau indisponible');
  });
  it('choisir une cotation : fiche remplie (nom sans suffixe, devise, type, pays de la place), liste masquée', async () => {
    const t = make();
    t.symbolSearchAll.mockResolvedValue([cand()]);
    t.clickItem({ search: 'ABC' }); await settle();
    t.clickItem({ cand: '0' });
    expect(t.els['pos-ticker'].value).toBe('ABC');
    expect(t.els['pos-name'].value).toBe('Abc Corp');
    expect(t.els['pos-currency'].value).toBe('EUR');
    expect(t.els['pos-type'].value).toBe('Action');
    expect(t.els['pos-country'].value).toBe('France');   // .PA → France
    expect(t.list().classList.contains('hidden')).toBe(true);
    expect(t.toasts.at(-1)).toBe('ABC : cotation ABC.PA retenue ✓');
  });
  it('crypto CoinGecko : libellé « CoinGecko »', async () => {
    const t = make();
    t.symbolSearchAll.mockResolvedValue([cand({ kind: 'cg', id: 'bitcoin', ticker: 'BTC', name: 'Bitcoin', type: 'Crypto', currency: 'USD' })]);
    t.clickItem({ search: 'BTC' }); await settle();
    t.clickItem({ cand: '0' });
    expect(t.toasts.at(-1)).toBe('BTC : cotation CoinGecko retenue ✓');
  });
  it('la liste reste ouverte au blur tant qu\'elle propose des cotations', async () => {
    vi.useFakeTimers();
    const t = make();
    t.symbolSearchAll.mockResolvedValue([cand()]);
    t.clickItem({ search: 'ABC' }); await vi.advanceTimersByTimeAsync(5);
    t.els['pos-ticker'].handlers.blur(); vi.advanceTimersByTime(250);
    expect(t.list().classList.contains('hidden')).toBe(false);
    t.list().innerHTML = '<div class="ac-item" data-ticker="X"></div>';
    t.els['pos-ticker'].handlers.blur(); vi.advanceTimersByTime(250);
    expect(t.list().classList.contains('hidden')).toBe(true);
  });
});

describe('résolution automatique à la sortie du champ (change)', () => {
  const change = async (t, v) => { t.els['pos-ticker'].value = v; t.list().classList.add('hidden'); t.els['pos-ticker'].handlers.change(); await settle(); };

  it('ticker de la base : fiche remplie, sans réseau', async () => {
    const t = make();
    await change(t, ` ${FR.toLowerCase()} `);
    expect(t.els['pos-name'].value).toBe(sec.SECURITIES_DB[FR].name);
    expect(t.resolveTickerOnline).not.toHaveBeenCalled();
  });
  it('ticker hors base : résolu en ligne (nom, devise, type) ; nom déjà saisi conservé', async () => {
    const t = make(); t.openPosModal('a1');
    t.resolveTickerOnline.mockResolvedValue({ name: 'Shopify Inc', currency: 'CAD', type: 'Action', price: 1 });
    t.els['pos-name'].value = 'Mon nom';
    await change(t, 'zzonline');
    expect(t.resolveTickerOnline).toHaveBeenCalledWith('ZZONLINE');
    expect(t.els['pos-name'].value).toBe('Mon nom');
    expect(t.els['pos-currency'].value).toBe('CAD');
    expect(t.toasts.at(-1)).toBe('ZZONLINE résolu : Shopify Inc (CAD) ✓');
  });
  it('ticker introuvable en ligne : message', async () => {
    const t = make();
    await change(t, 'zznope');
    expect(t.toasts.at(-1)).toBe('« ZZNOPE » introuvable en ligne');
  });
  it('ISIN absent de la base : résolu en ligne ; le suffixe Yahoo est mémorisé à part et attaché à la position créée', async () => {
    const t = make(); t.openPosModal('a1');
    t.resolveIsinOnline.mockResolvedValue({ ticker: 'VWCE', yahooSymbol: 'VWCE.DE', name: 'Vanguard All-World', currency: 'EUR', type: 'ETF' });
    await change(t, 'ie00bk5bqt80');
    expect(t.els['pos-ticker'].value).toBe('VWCE');
    expect(t.els['pos-name'].value).toBe('Vanguard All-World');
    expect(t.els['pos-type'].value).toBe('ETF');
    expect(t.toasts.at(-1)).toBe('ISIN résolu : VWCE (Vanguard All-World) ✓');
    t.fill({ ticker: 'VWCE', type: 'ETF', country: 'Irlande', name: 'Vanguard All-World' });
    t.click('pos-submit');
    expect(t.acc.holdings[0].ticker).toBe('VWCE');
    expect(t.acc.holdings[0].yahooSymbol).toBe('VWCE.DE');
  });
  it('ISIN introuvable en ligne : message', async () => {
    const t = make();
    await change(t, 'FR0000000098');
    expect(t.toasts.at(-1)).toBe('ISIN « FR0000000098 » introuvable en ligne');
  });
  it('liste encore ouverte (l\'utilisateur la touche) : aucune résolution automatique', async () => {
    const t = make();
    t.els['pos-ticker'].value = 'zzonline'; t.list().classList.remove('hidden');
    t.els['pos-ticker'].handlers.change(); await settle();
    expect(t.resolveTickerOnline).not.toHaveBeenCalled();
  });
});

// ═══════════════════════════════════════════════
describe('enregistrement d\'une position', () => {
  const open = (t) => { t.openPosModal('a1'); };

  it('ticker, quantité et PRU obligatoires', () => {
    const t = make(); open(t);
    for (const bad of [{ ticker: '' }, { qty: '0' }, { qty: 'abc' }, { pru: '-1' }, { pru: '' }]) {
      t.toasts.length = 0; t.fill(bad); t.click('pos-submit');
      expect(t.toasts).toEqual(['Ticker, quantité et PRU requis']);
    }
    expect(t.acc.holdings).toEqual([]);
  });
  it('créez la position avec son premier achat, la valorise et la répercute sur le compte', () => {
    const t = make(); open(t);
    t.fill({ ticker: US.toLowerCase(), qty: '3', pru: '100', currency: 'USD', country: 'USA', type: 'Action', date: '2024-02-03' });
    t.click('pos-submit');
    const h = t.acc.holdings[0];
    expect(h).toMatchObject({ ticker: US, quantity: 3, avgBuyPrice: 100, currentPrice: 100, currency: 'USD', country: 'USA', type: 'Action' });
    expect(h.transactions).toEqual([{ date: '2024-02-03', type: 'BUY', qty: 3, price: 100 }]);
    expect(h.valueRef).toBeCloseTo(300 / 1.08, 2);
    expect(t.acc.value).toBeGreaterThan(0);
    expect(t.refreshMain).toHaveBeenCalledTimes(1);
    expect(t.els['pos-modal-sheet'].classList.contains('show')).toBe(false);
    expect(t.toasts.at(-1)).toBe(`${US} ajouté ✓`);
  });
  it('nom vide : le ticker en tient lieu ; pays vide : « Inconnu » ; date vide : aujourd\'hui', () => {
    vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(2026, 4, 12, 10));
    const t = make(); open(t);
    t.fill({ ticker: 'zzx', name: '', country: '', date: '' });
    t.click('pos-submit');
    expect(t.acc.holdings[0]).toMatchObject({ name: 'ZZX', country: 'Inconnu' });
    expect(t.acc.holdings[0].transactions[0].date).toBe('2026-05-12');
  });
  it('un ticker déjà détenu (position ouverte) est refusé', () => {
    const t = make({ holdings: [{ id: 'h1', ticker: FR, quantity: 2, transactions: [{ date: '2024-01-01', type: 'BUY', qty: 2, price: 10 }], type: 'Action' }] }); open(t);
    t.fill({ ticker: FR }); t.click('pos-submit');
    expect(t.toasts.at(-1)).toBe('Ce ticker existe déjà dans ce compte');
    expect(t.acc.holdings).toHaveLength(1);
  });
  it('règle du compte revérifiée à l\'enregistrement (PEA : action américaine refusée)', () => {
    const t = make({ type: PEA }); open(t);
    t.fill({ ticker: US, country: 'USA' }); t.click('pos-submit');
    expect(t.toasts.at(-1)).toMatch(/PEA/);
    expect(t.acc.holdings).toEqual([]);
  });
  it('compte introuvable (fenêtre jamais ouverte) : sans effet', () => {
    const t = make();
    t.fill(); t.click('pos-submit');
    expect(t.acc.holdings).toEqual([]);
    expect(t.toasts).toEqual([]);
  });
  it('symbole Yahoo identique au ticker : non stocké', async () => {
    const t = make(); open(t);
    t.resolveIsinOnline.mockResolvedValue({ ticker: 'QQQ', yahooSymbol: 'QQQ', name: 'Invesco', currency: 'USD', type: 'ETF' });
    t.els['pos-ticker'].value = 'US46090E1038'; t.els['pos-ticker'].handlers.change(); await settle();
    t.fill({ ticker: 'QQQ', type: 'ETF', country: 'USA' }); t.click('pos-submit');
    expect(t.acc.holdings[0].yahooSymbol).toBeUndefined();
  });
  it('cotation choisie en ligne : cours et heure de cotation posés, symbole mémorisé pour toute l\'appli', async () => {
    const t = make(); open(t);
    const c = { kind: 'yahoo', id: 'ABC.PA', ticker: 'ABC', name: 'Abc (ABC)', place: 'Paris', currency: 'EUR', type: 'Action', price: 12.5, quoteAt: 1700000000000 };
    t.symbolSearchAll.mockResolvedValue([c]);
    t.clickItem({ search: 'ABC' }); await settle(); t.clickItem({ cand: '0' });
    t.fill({ ticker: 'ABC', pru: '10', country: 'France' });
    t.click('pos-submit');
    const h = t.acc.holdings[0];
    expect(h.currentPrice).toBe(12.5);
    expect(h.quoteAt).toBe(1700000000000);
    expect(h.priceAt).toBeTypeOf('number');
    expect(t.symbolSet).toHaveBeenCalledWith('ABC', { yahoo: 'ABC.PA', label: 'ABC.PA · Paris · EUR' });
  });
  it('cotation choisie pour un AUTRE ticker que celui finalement saisi : ignorée', async () => {
    const t = make(); open(t);
    t.symbolSearchAll.mockResolvedValue([{ kind: 'yahoo', id: 'ABC.PA', ticker: 'ABC', name: 'Abc', place: 'Paris', currency: 'EUR', type: 'Action', price: 12.5 }]);
    t.clickItem({ search: 'ABC' }); await settle(); t.clickItem({ cand: '0' });
    t.fill({ ticker: 'AUTRE', pru: '10' });   // sans passer par le handler « input » : la cotation retenue reste mémorisée
    t.click('pos-submit');
    expect(t.acc.holdings[0].currentPrice).toBe(10);
    expect(t.symbolSet).not.toHaveBeenCalled();
  });
  it('liste du compte redessinée seulement si ce compte est affiché', () => {
    const a = make({ screen: 'account', accountId: 'a1' }); open(a); a.fill(); a.click('pos-submit');
    expect(a.renderHoldsHTML).toHaveBeenCalledWith(a.acc);
    const b = make({ screen: 'comptes' }); open(b); b.fill(); b.click('pos-submit');
    expect(b.renderHoldsHTML).not.toHaveBeenCalled();
  });
});

describe('reprise d\'un titre soldé (même ticker)', () => {
  const closed = () => ({ id: 'h1', ticker: FR, name: 'X', type: 'Action', currency: 'EUR', currentPrice: 40, quantity: 0, manualPrice: true, manualAt: 1,
    transactions: [{ date: '2024-01-01', type: 'BUY', qty: 5, price: 20 }, { date: '2024-02-01', type: 'SELL', qty: 5, price: 30 }] });

  it('un nouvel achat s\'ajoute aux mouvements existants (historique et PRU conservés), message dédié', () => {
    const t = make({ holdings: [closed()] });
    t.openPosModal('a1'); t.fill({ ticker: FR, qty: '2', pru: '45', date: '2024-06-01' });
    t.click('pos-submit');
    expect(t.acc.holdings).toHaveLength(1);
    const h = t.acc.holdings[0];
    expect(h.transactions).toHaveLength(3);
    expect(h.transactions.at(-1)).toEqual({ date: '2024-06-01', type: 'BUY', qty: 2, price: 45 });
    expect(h.quantity).toBe(2);
    expect(t.toasts.at(-1)).toBe(`${FR} : position reprise, historique conservé ✓`);
    expect(t.refreshMain).toHaveBeenCalled();
  });
  it('avec une cotation choisie : cours posé, symbole mémorisé et mode « cours à la main » levé', async () => {
    const t = make({ holdings: [closed()] });
    t.openPosModal('a1');
    t.symbolSearchAll.mockResolvedValue([{ kind: 'yahoo', id: `${FR}.PA`, ticker: FR, name: 'X', place: 'Paris', currency: 'EUR', type: 'Action', price: 50, quoteAt: 7 }]);
    t.clickItem({ search: FR }); await settle(); t.clickItem({ cand: '0' });
    t.fill({ ticker: FR, qty: '1', pru: '48' }); t.click('pos-submit');
    const h = t.acc.holdings[0];
    expect(h.currentPrice).toBe(50);
    expect(h.quoteAt).toBe(7);
    expect(h.manualPrice).toBeUndefined();
    expect(h.manualAt).toBeUndefined();
    expect(t.symbolSet).toHaveBeenCalledTimes(1);
  });
  it('sans cotation choisie : cours manuel conservé', () => {
    const t = make({ holdings: [closed()] });
    t.openPosModal('a1'); t.fill({ ticker: FR, qty: '1', pru: '48' }); t.click('pos-submit');
    expect(t.acc.holdings[0].manualPrice).toBe(true);
    expect(t.acc.holdings[0].currentPrice).toBe(40);
  });
});

// ═══════════════════════════════════════════════
describe('modification d\'un titre', () => {
  const hold = (o = {}) => ({ id: 'h1', ticker: FR, name: 'Nom', type: 'Action', currency: 'EUR', country: 'France', sector: 'Luxe', currentPrice: 100, quantity: 2, yahooSymbol: `${FR}.PA`,
    transactions: [{ date: '2024-01-01', type: 'BUY', qty: 2, price: 80 }], ...o });
  const edit = (t, o = {}) => {
    const d = { ticker: FR, name: 'Nom', type: 'Action', currency: 'EUR', country: 'France', sector: 'Luxe', price: '100', ...o };
    for (const [k, v] of Object.entries(d)) t.els['eh-' + k].value = v;
  };
  const openEdit = (t, id = 'h1') => { t.openEditHolding('a1', id); };

  it('préremplit la fiche depuis la position, interrupteur « à la main » selon la position', () => {
    const t = make({ holdings: [hold({ manualPrice: true })] });
    openEdit(t);
    expect(t.els['eh-ticker'].value).toBe(FR);
    expect(t.els['eh-name'].value).toBe('Nom');
    expect(t.els['eh-country'].value).toBe('France');
    expect(t.els['eh-price'].value).toBe(100);
    expect(t.els['eh-manual-tog'].classList.contains('on')).toBe(true);
    expect(t.els['edit-holding-sheet'].classList.contains('show')).toBe(true);
    t.closeEditHolding();
    expect(t.els['edit-holding-sheet'].classList.contains('show')).toBe(false);
  });
  it('position inconnue ou compte lié (lecture seule) : rien ne s\'ouvre', () => {
    const t = make({ holdings: [hold()] });
    openEdit(t, 'inconnue');
    expect(t.els['edit-holding-sheet']?.classList.contains('show') || false).toBe(false);
    const g = make({ holdings: [hold()], extra: { linkedGuard: () => true } });
    openEdit(g);
    expect(g.els['edit-holding-sheet']?.classList.contains('show') || false).toBe(false);
  });
  it('ticker vide refusé', () => {
    const t = make({ holdings: [hold()] }); openEdit(t); edit(t, { ticker: '  ' }); t.click('eh-submit');
    expect(t.toasts.at(-1)).toBe('Ticker requis');
    expect(t.saveAccounts).not.toHaveBeenCalled();
  });
  it('changer le ticker : mis en majuscules, et le suffixe Yahoo de l\'ancien ticker est oublié', () => {
    const t = make({ holdings: [hold()] }); openEdit(t); edit(t, { ticker: ' newt ' }); t.click('eh-submit');
    expect(t.acc.holdings[0].ticker).toBe('NEWT');
    expect(t.acc.holdings[0].yahooSymbol).toBeUndefined();
    expect(t.toasts.at(-1)).toBe('NEWT mis à jour ✓');
  });
  it('ticker identique : le suffixe Yahoo est conservé', () => {
    const t = make({ holdings: [hold()] }); openEdit(t); edit(t); t.click('eh-submit');
    expect(t.acc.holdings[0].yahooSymbol).toBe(`${FR}.PA`);
  });
  it('ticker déjà pris par une autre position du compte : refusé', () => {
    const t = make({ holdings: [hold(), hold({ id: 'h2', ticker: 'AUTRE' })] }); openEdit(t); edit(t, { ticker: 'autre' }); t.click('eh-submit');
    expect(t.toasts.at(-1)).toBe('Ce ticker existe déjà dans ce compte');
    expect(t.acc.holdings[0].ticker).toBe(FR);
  });
  it('nouveau cours : position revalorisée et solde du compte recalculé ; cours vide ou nul : ignoré', () => {
    const t = make({ holdings: [hold()] }); openEdit(t); edit(t, { price: '150' }); t.click('eh-submit');
    expect(t.acc.holdings[0].currentPrice).toBe(150);
    expect(t.acc.holdings[0].value).toBe(300);
    expect(t.acc.value).toBeGreaterThan(0);
    const u = make({ holdings: [hold()] }); openEdit(u); edit(u, { price: '0' }); u.click('eh-submit');
    expect(u.acc.holdings[0].currentPrice).toBe(100);
  });
  it('nom vide : l\'ancien nom est conservé ; autres champs modifiés', () => {
    const t = make({ holdings: [hold()] }); openEdit(t); edit(t, { name: '', currency: 'USD', sector: 'Autre' }); t.click('eh-submit');
    expect(t.acc.holdings[0]).toMatchObject({ name: 'Nom', currency: 'USD', sector: 'Autre' });
  });
  it('règle du compte : un type ou pays qui crée une combinaison interdite est refusé (PEA : pays hors UE)', () => {
    const t = make({ type: PEA, holdings: [hold()] }); openEdit(t); edit(t, { country: 'USA' }); t.click('eh-submit');
    expect(t.toasts.at(-1)).toMatch(/PEA/);
    expect(t.acc.holdings[0].country).toBe('France');
  });
  it('un titre déjà non conforme reste modifiable tant qu\'on ne touche ni son type ni son pays', () => {
    const t = make({ type: PEA, holdings: [hold({ country: 'USA' })] }); openEdit(t); edit(t, { country: 'USA', name: 'Renommé' }); t.click('eh-submit');
    expect(t.acc.holdings[0].name).toBe('Renommé');
  });
  it('cours saisi à la main : l\'interrupteur pose manualPrice et la date de saisie ; le désactiver les retire', () => {
    vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(2026, 4, 12, 10));
    const t = make({ holdings: [hold()] }); openEdit(t);
    t.click('eh-manual-tog');
    expect(t.els['eh-manual-tog'].classList.contains('on')).toBe(true);
    edit(t, { price: '120' }); t.click('eh-submit');
    const h = t.acc.holdings[0];
    expect(h.manualPrice).toBe(true);
    expect(h.manualAt).toBe(Date.now());
    openEdit(t); t.click('eh-manual-tog'); edit(t, { price: '120' }); t.click('eh-submit');
    expect(h.manualPrice).toBeUndefined();
    expect(h.manualAt).toBeUndefined();
  });
  it('passage en « à la main » sans changer le cours : la date de saisie est posée quand même', () => {
    vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(2026, 4, 12, 10));
    const t = make({ holdings: [hold()] }); openEdit(t);
    t.click('eh-manual-tog'); edit(t, { price: '' }); t.click('eh-submit');
    expect(t.acc.holdings[0].manualPrice).toBe(true);
    expect(t.acc.holdings[0].manualAt).toBe(Date.now());
    expect(t.acc.holdings[0].currentPrice).toBe(100);
  });
  it('déjà « à la main » et cours inchangé : la date de saisie d\'origine est conservée', () => {
    const t = make({ holdings: [hold({ manualPrice: true, manualAt: 555 })] }); openEdit(t); edit(t, { price: '' }); t.click('eh-submit');
    expect(t.acc.holdings[0].manualAt).toBe(555);
  });
  it('enregistrement : sauvegarde, fermeture, écran du titre et listes redessinés', () => {
    const t = make({ holdings: [hold()] }); openEdit(t); edit(t); t.click('eh-submit');
    expect(t.saveAccounts).toHaveBeenCalledTimes(1);
    expect(t.renderScreen).toHaveBeenCalledWith('stock');
    expect(t.refreshMain).toHaveBeenCalled();
    expect(t.els['edit-holding-sheet'].classList.contains('show')).toBe(false);
  });
  it('supprimer : la fenêtre se ferme AVANT la confirmation, avec les identifiants mémorisés', () => {
    const t = make({ holdings: [hold()] }); openEdit(t);
    t.deleteHolding.mockImplementation(() => { expect(t.els['edit-holding-sheet'].classList.contains('show')).toBe(false); });
    t.click('eh-delete');
    expect(t.deleteHolding).toHaveBeenCalledWith('a1', 'h1');
  });
  it('fenêtres enregistrées pour Échap / retour Android', () => {
    const t = make();
    expect(t.registerModal.mock.calls.map(c => c[0])).toEqual(expect.arrayContaining(['pos-modal-sheet', 'edit-holding-sheet']));
  });
});
