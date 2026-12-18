import { readClassicScript } from '../../scripts/read-classic-script.js';
// Cotations choisies par l'utilisateur : mémorisées par ticker, valables partout, sauvegardées
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { loadClassic } from '../helpers/load-classic.js';

function fakeStorage(init = {}) {
  const m = new Map(Object.entries(init));
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), dump: () => Object.fromEntries(m) };
}
const SY = loadClassic('js/features/symbols.ts', {
  globals: { localStorage: fakeStorage() },
  exports: ['SYMBOLS_STORE', 'symbolsAll', 'symbolUser', 'symbolSet', 'symbolClear', 'symbolQuery', 'yahooCandidates', 'cgCandidates', 'symbolEntry'],
});

describe('cotations choisies : stockage', () => {
  it('clé « patrimoine-symbols » : sauvegardée automatiquement avec le reste', () => {
    expect(SY.SYMBOLS_STORE.startsWith('patrimoine-')).toBe(true);
  });
  it('mémorise, relit, remplacez et retirez un choix ; refuse un choix vide', () => {
    const st = fakeStorage();
    SY.symbolSet('3CP', { yahoo: '3CP.F', label: '3CP.F · Francfort · EUR' }, st, 1);
    SY.symbolSet('AAVE', { cg: 'aave' }, st, 2);
    expect(SY.symbolUser('3CP', st)).toEqual({ yahoo: '3CP.F', label: '3CP.F · Francfort · EUR', at: 1 });
    expect(SY.symbolUser('AAVE', st).cg).toBe('aave');
    SY.symbolSet('3CP', { yahoo: '1810.HK' }, st, 3);
    expect(SY.symbolUser('3CP', st)).toEqual({ yahoo: '1810.HK', at: 3 });
    SY.symbolClear('3CP', st);
    expect(SY.symbolUser('3CP', st)).toBeNull();
    expect(() => SY.symbolSet('X', {}, st)).toThrow();
  });
  it('stockage illisible : aucun choix, sans erreur', () => {
    expect(SY.symbolsAll(fakeStorage({ 'patrimoine-symbols': '{oups' }))).toEqual({});
    expect(SY.symbolUser('X', fakeStorage({ 'patrimoine-symbols': '[1]' }))).toBeNull();
  });
});

describe('entrée mémorisée pour une cotation choisie', () => {
  it('symbole Yahoo avec place et devise, ou identifiant CoinGecko', () => {
    expect(SY.symbolEntry({ kind: 'yahoo', id: '3CP.F', place: 'Frankfurt', currency: 'EUR' })).toEqual({ yahoo: '3CP.F', label: '3CP.F · Frankfurt · EUR' });
    expect(SY.symbolEntry({ kind: 'cg', id: 'aave', name: 'Aave (AAVE)' })).toEqual({ cg: 'aave', label: 'Aave (AAVE)' });
  });
});

describe('recherche proposée', () => {
  it('ISIN d\'abord (le plus fiable), sinon le nom ; crypto : le ticker', () => {
    expect(SY.symbolQuery({ ticker: 'JE00BDD9Q956', name: 'Wisdomtree Nat Gas' })).toBe('JE00BDD9Q956');
    expect(SY.symbolQuery({ ticker: '3CP', name: 'Xiaomi corporation', isin: 'KYG9830T1067' })).toBe('KYG9830T1067');
    expect(SY.symbolQuery({ ticker: '3CP', name: 'Xiaomi corporation' })).toBe('Xiaomi corporation');
    expect(SY.symbolQuery({ ticker: 'AAVE', name: 'AAVE', type: 'Crypto' })).toBe('AAVE');
  });
});

describe('analyse des réponses', () => {
  it('Yahoo : places et devises de chaque cotation, cours joints', () => {
    const search = { quotes: [
      { symbol: '3CP.F', quoteType: 'EQUITY', exchDisp: 'Frankfurt', shortname: 'XIAOMI CORP' },
      { symbol: '1810.HK', quoteType: 'EQUITY', exchDisp: 'Hong Kong', shortname: 'XIAOMI-W' },
      { symbol: 'XIACF', quoteType: 'OPTION' },
    ] };
    const quotes = { quoteResponse: { result: [
      { symbol: '3CP.F', currency: 'EUR', regularMarketPrice: 3.52, fullExchangeName: 'Frankfurt', regularMarketTime: 1795800000 },
      { symbol: '1810.HK', currency: 'HKD', regularMarketPrice: 31.2, fullExchangeName: 'HKSE', longName: 'Xiaomi Corporation' },
    ] } };
    expect(SY.yahooCandidates(search, quotes)).toEqual([
      { kind: 'yahoo', id: '3CP.F', ticker: '3CP', type: 'Action', name: 'XIAOMI CORP', place: 'Frankfurt', currency: 'EUR', price: 3.52, quoteAt: 1795800000000 },
      { kind: 'yahoo', id: '1810.HK', ticker: '1810', type: 'Action', name: 'Xiaomi Corporation', place: 'HKSE', currency: 'HKD', price: 31.2, quoteAt: null },
    ]);
    expect(SY.yahooCandidates({ quotes: [{ symbol: 'A', quoteType: 'ETF' }] }, null)[0]).toMatchObject({ id: 'A', ticker: 'A', type: 'ETF', price: null, currency: '' });
    expect(SY.yahooCandidates({ quotes: [{ symbol: '0P0001.SW', quoteType: 'MUTUALFUND' }] }, null)[0].type).toBe('ETF');
  });
  it('CoinGecko : symbole exact en tête, puis par capitalisation ; cours en USD', () => {
    const search = { coins: [
      { id: 'aave-old', name: 'Aave old', symbol: 'lend', market_cap_rank: 900 },
      { id: 'aavegotchi', name: 'Aavegotchi', symbol: 'ghst', market_cap_rank: 300 },
      { id: 'aave', name: 'Aave', symbol: 'aave', market_cap_rank: 40 },
    ] };
    const c = SY.cgCandidates(search, { aave: { usd: 111.3, last_updated_at: 1795800000 } }, 'AAVE');
    expect(c.map(x => x.id)).toEqual(['aave', 'aavegotchi', 'aave-old']);
    expect(c[0]).toEqual({ kind: 'cg', id: 'aave', ticker: 'AAVE', type: 'Crypto', name: 'Aave (AAVE)', place: 'Crypto · rang 40', currency: 'USD', price: 111.3, quoteAt: 1795800000000 });
  });
});

describe('crypto dans la devise de la position', () => {
  it('BTC cherché pour une position en EUR : proposé en EUR (pas d\'avertissement de devise) ; devise absente → USD', () => {
    const search = { coins: [{ id: 'bitcoin', name: 'Bitcoin', symbol: 'btc', market_cap_rank: 1 }, { id: 'x', name: 'X', symbol: 'x', market_cap_rank: 9 }] };
    const c = SY.cgCandidates(search, { bitcoin: { usd: 47569, eur: 44100 }, x: { usd: 2 } }, 'BTC', 'EUR');
    expect(c[0]).toMatchObject({ id: 'bitcoin', currency: 'EUR', price: 44100 });
    expect(c[1]).toMatchObject({ id: 'x', currency: 'USD', price: 2 });
  });
});

describe('le choix vaut pour toute l\'app', () => {
  const st = fakeStorage();
  const S = loadClassic('js/features/symbols.ts', { globals: { localStorage: st }, exports: ['symbolSet', 'symbolUser'] });
  const D = loadClassic('js/data/securities.ts', { globals: { symbolUser: t => S.symbolUser(t, st) }, exports: ['yahooSymbolFor', 'cgIdFor'] });
  it('symbole Yahoo choisi prioritaire sur la résolution ISIN du holding et la table', () => {
    expect(D.yahooSymbolFor('3CP')).toBe('3CP');
    expect(D.yahooSymbolFor('3CP', 'XIA.DE')).toBe('XIA.DE');
    S.symbolSet('3CP', { yahoo: '3CP.F' }, st);
    expect(D.yahooSymbolFor('3CP', 'XIA.DE')).toBe('3CP.F');
  });
  it('identifiant CoinGecko choisi, sinon la table', () => {
    expect(D.cgIdFor('BTC')).toBe('bitcoin');
    expect(D.cgIdFor('AAVE')).toBeUndefined();
    S.symbolSet('AAVE', { cg: 'aave' }, st);
    expect(D.cgIdFor('AAVE')).toBe('aave');
  });
});

describe('fiche du titre : source du cours et accès direct à « Trouver le cours »', () => {
  const X = loadClassic('js/features/symbols.ts', { globals: { localStorage: fakeStorage() }, exports: ['symbolSourceInfo'] });
  const deps = (o = {}) => ({ stale: () => false, user: () => null, yahoo: (t, ov) => ov || t, cg: t => (t === 'BTC' ? 'bitcoin' : null), ...o });
  it('cours non synchronisé (import CSV, titre inconnu) : « Trouver le cours »', () => {
    expect(X.symbolSourceInfo({ ticker: '3CP', type: 'Action' }, deps({ stale: () => true }))).toEqual({ state: 'stale', text: 'Cours non synchronisé', action: 'Trouver le cours' });
  });
  it('cours saisi à la main : proposer une cotation', () => {
    expect(X.symbolSourceInfo({ ticker: 'CH0429081620', type: 'Fonds', manualPrice: true }, deps({ stale: () => true })).action).toBe('Trouver une cotation');
  });
  it('titre synchronisé : cotation affichée et « Changer de titre »', () => {
    expect(X.symbolSourceInfo({ ticker: 'AI', type: 'Action', yahooSymbol: 'AI.PA' }, deps())).toEqual({ state: 'live', text: 'Cotation : AI.PA', action: 'Changer de titre' });
    expect(X.symbolSourceInfo({ ticker: '3CP', type: 'Action' }, deps({ user: () => ({ yahoo: '3CP.F', label: '3CP.F · Frankfurt · EUR' }) })).text).toBe('Cotation : 3CP.F · Frankfurt · EUR');
    expect(X.symbolSourceInfo({ ticker: 'BTC', type: 'Crypto' }, deps()).text).toBe('Cotation : bitcoin (CoinGecko)');
  });
  it('liquidités : rien', () => {
    expect(X.symbolSourceInfo({ ticker: 'EUR', type: 'Cash' }, deps())).toBe(null);
  });
  it('branché sur la fiche du titre ; un choix rafraîchit la fiche', () => {
    const stock = readFileSync('src/js/screens/stock.ts', 'utf8');
    expect(stock).toContain('symbolSourceInfo(h)');
    expect(stock).toContain('openSymbolSheet(a,hh,');
    const stale = readFileSync('src/js/screens/stale.ts', 'utf8');
    expect(stale.match(/S\.screen === 'stock'\) renderScreen\(S\.screen\)/g).length).toBe(2);   // changer de titre, cours saisi
    expect(stale).toContain("if (!done && ['stale', 'stock', 'account'].includes(S.screen))");   // choisir une cotation (_symRerender)
  });
});

describe('changer de titre : toute la position change, pas la cotation de l\'ancien ticker', () => {
  const R = loadClassic('js/features/symbols.ts', { globals: { localStorage: fakeStorage() }, exports: ['symbolRetitle', 'symbolCountryOf'] });
  const total = { id: 'h1', ticker: 'TTE', name: 'TotalEnergies', type: 'Action', country: 'France', sector: 'Énergie', currency: 'EUR' };
  const ai = { kind: 'yahoo', id: 'AI.PA', ticker: 'AI', type: 'Action', name: 'Air Liquide', place: 'Paris', currency: 'EUR', price: 160 };
  const DB = { AI: { name: 'Air Liquide', type: 'Action', country: 'France', sector: 'Industrie', currency: 'EUR' } };
  it('Total → Air Liquide : ticker, nom, type, pays, secteur remplacés ; même devise', () => {
    expect(R.symbolRetitle(total, ai, { securities: DB, others: [total] })).toEqual({
      fields: { ticker: 'AI', name: 'Air Liquide', type: 'Action', country: 'France', sector: 'Industrie' }, currencyChange: null, countryGuessed: false });
  });
  it('titre hors base : pays déduit de la place de cotation ; inconnu → pays conservé et signalé', () => {
    expect(R.symbolRetitle(total, { ...ai, id: 'SAP.DE', ticker: 'SAP', name: 'SAP SE' }, { others: [] }).fields.country).toBe('Allemagne');
    const r = R.symbolRetitle(total, { ...ai, id: 'XYZ.ZZ', ticker: 'XYZ', name: 'Xyz' }, { others: [] });
    expect(r.fields.country).toBe('France'); expect(r.countryGuessed).toBe(true);
    expect(R.symbolCountryOf({ kind: 'yahoo', id: 'MSFT', currency: 'USD' })).toBe('USA');
  });
  it('autre devise : signalée pour confirmation', () => {
    expect(R.symbolRetitle(total, { ...ai, id: 'MSFT', ticker: 'MSFT', name: 'Microsoft', currency: 'USD' }, { others: [] }).currencyChange).toBe('USD');
  });
  it('crypto : type et secteur Crypto, nom sans le symbole', () => {
    const r = R.symbolRetitle({ ...total, type: 'Crypto' }, { kind: 'cg', id: 'aave', ticker: 'AAVE', type: 'Crypto', name: 'Aave (AAVE)', currency: 'USD' }, { others: [] });
    expect(r.fields).toMatchObject({ ticker: 'AAVE', name: 'Aave', type: 'Crypto', sector: 'Crypto' });
  });
  it('refusé : ticker déjà présent dans le compte, ou interdit par les règles du compte', () => {
    expect(R.symbolRetitle(total, ai, { others: [total, { id: 'h2', ticker: 'AI' }] }).error).toBe('AI existe déjà dans ce compte (position en cours ou soldée)');
    expect(R.symbolRetitle(total, { ...ai, id: 'MSFT', ticker: 'MSFT', currency: 'USD' }, { others: [], ruleError: (t, c) => (c === 'USA' ? 'PEA : actions européennes uniquement' : '') }).error)
      .toBe('PEA : actions européennes uniquement');
  });
  it('branché : fiche du titre synchronisé → mode « retitle » ; seule la cotation du NOUVEAU ticker est mémorisée', () => {
    expect(readFileSync('src/js/screens/stock.ts', 'utf8')).toContain("openSymbolSheet(a,hh,symbolSourceInfo(hh)?.state==='live'?'retitle':'')");
    const st = readClassicScript('src/js/screens/stale.ts');
    const fn = st.slice(st.indexOf('function symbolSheetRetitle'), st.indexOf('function symbolSheetManual'));
    expect(fn).toContain('symbolSet(h.ticker, symbolEntry(c));');
    expect(fn.indexOf('Object.assign(h, r.fields)')).toBeLessThan(fn.indexOf('symbolSet(h.ticker'));
    expect(fn).not.toContain('symbolSet(ref.ticker');
  });
});

describe('ajout de position : la cotation choisie remplit aussi le pays', () => {
  it('base des titres, sinon place de cotation', () => {
    const pos = readFileSync('src/js/modals/position.ts', 'utf8');
    const fn = pos.slice(pos.indexOf('function pickCandidate'), pos.indexOf("tickerInp.addEventListener('input'"));
    expect(fn).toContain('(db&&db.country)||symbolCountryOf(c)');
    expect(fn).toContain("document.getElementById('pos-country').value=ctry");
  });
});

describe('« Changer de titre » vers une autre devise : la confirmation passe devant (une seule fenêtre à la fois)', () => {
  // Boîte de confirmation réelle (js/modals/confirm.ts) avec un DOM minimal
  function confirmBox() {
    const els = {}, el = id => (els[id] ||= { id, textContent: '', handlers: {}, classList: { on: new Set(), add(c) { this.on.add(c); }, remove(c) { this.on.delete(c); }, toggle(c, v) { v ? this.on.add(c) : this.on.delete(c); } }, addEventListener(t, f) { this.handlers[t] = f; } });
    const api = loadClassic('js/modals/confirm.ts', { globals: { document: { getElementById: el }, haptic() {}, registerModal() {} }, exports: ['openConfirm', 'closeConfirm'] });
    return { ...api, el, click: id => el(id).handlers.click() };
  }
  it('annuler (bouton, fond ou retour) appelle siAnnulé ; valider ne l\'appelle pas', () => {
    const c = confirmBox(); let ok = 0, ko = 0;
    c.openConfirm('?', () => ok++, 'Changer', () => ko++);
    expect(c.el('confirm-ok').textContent).toBe('Changer');
    c.click('confirm-cancel'); expect([ok, ko]).toEqual([0, 1]);
    c.openConfirm('?', () => ok++, 'Changer', () => ko++);
    c.click('confirm-ok'); expect([ok, ko]).toEqual([1, 1]);
    c.openConfirm('?', () => ok++, 'Changer', () => ko++);
    c.closeConfirm(); expect([ok, ko]).toEqual([1, 2]);
    c.openConfirm('?', () => ok++);   // appel classique : rien de plus
    c.click('confirm-cancel'); expect([ok, ko]).toEqual([1, 2]);
  });
  it('la fenêtre « Trouver le cours » se masque avant la confirmation et revient si on annule', () => {
    const st = readClassicScript('src/js/screens/stale.ts');
    const fn = st.slice(st.indexOf('function symbolSheetRetitle'), st.indexOf('function symbolSheetManual'));
    const acc = { id: 'a1', holdings: [{ id: 'h1', ticker: 'TTE', name: 'Total', currency: 'EUR' }] };
    const shown = [], confirms = [];
    const run = new Function('S', 'symbolRetitle', 'assetTypeError', '_symShow', 'openConfirm', 'toast', 'getSym', `let _sym = getSym(); ${fn}; return symbolSheetRetitle;`)(
      { accounts: [acc] }, () => ({ fields: { ticker: 'MSFT', name: 'Microsoft' }, currencyChange: 'USD' }), () => '',
      on => shown.push(on), (msg, cb, label, onCancel) => confirms.push({ msg, cb, label, onCancel }), () => {}, () => ({ accId: 'a1' }));
    run({ accId: 'a1', holdingId: 'h1' }, { name: 'Microsoft', currency: 'USD' });
    expect(shown).toEqual([false]);                 // masquée AVANT la confirmation
    expect(confirms[0].label).toBe('Changer');
    confirms[0].onCancel();
    expect(shown).toEqual([false, true]);           // annulé : elle revient
  });
});
