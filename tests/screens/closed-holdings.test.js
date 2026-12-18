import { readClassicScript } from '../../scripts/read-classic-script.js';
// Positions soldées : masquées des listes, conservées dans les données (mouvements, ordres) et reprises au rachat du même titre
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { loadClassic } from '../helpers/load-classic.js';

// Les deux fonctions sont pures : extraites du fichier livré (account.ts a besoin de tout l'écran pour être évalué)
const src = readClassicScript('src/js/screens/account.ts');
const A = new Function(src.slice(src.indexOf('function holdingClosed'), src.indexOf('function getFilteredHoldings')) + '\nreturn { holdingClosed, openHoldings, accountHoldingsShown };')();
const buy = (qty) => ({ date: '2026-01-02', type: 'BUY', qty, price: 10 });
const sell = (qty) => ({ date: '2026-02-02', type: 'SELL', qty, price: 12 });

describe('position soldée', () => {
  it('quantité nulle après des mouvements : soldée', () => {
    expect(A.holdingClosed({ type: 'Action', quantity: 0, transactions: [buy(5), sell(5)] })).toBe(true);
    expect(A.holdingClosed({ type: 'Action', quantity: 1e-12, transactions: [buy(5), sell(5)] })).toBe(true);
  });
  it('quantité restante, liquidités ou position sans mouvement : affichée', () => {
    expect(A.holdingClosed({ type: 'Action', quantity: 2, transactions: [buy(5), sell(3)] })).toBe(false);
    expect(A.holdingClosed({ type: 'Cash', quantity: 0, transactions: [buy(1)] })).toBe(false);
    expect(A.holdingClosed({ type: 'Action', quantity: 0, transactions: [] })).toBe(false);
  });
  it('openHoldings retire seulement les positions soldées', () => {
    const hs = [{ id: 'a', type: 'Action', quantity: 0, transactions: [buy(1), sell(1)] }, { id: 'b', type: 'ETF', quantity: 3, transactions: [buy(3)] }];
    expect(A.openHoldings(hs).map(h => h.id)).toEqual(['b']);
    expect(A.openHoldings(undefined)).toEqual([]);
  });
});

describe('position soldée avec un ordre en cours', () => {
  it('reste affichée tant qu\'un ordre la vise', () => {
    const src2 = src.slice(src.indexOf('function holdingClosed'), src.indexOf('function getFilteredHoldings'));
    const B = new Function('oaRead', src2 + '\nreturn { accountHoldingsShown };')(() => ({ orders: [{ accId: 'c1', holdId: 'a', type: 'BUY' }] }));
    const acc = { id: 'c1', holdings: [{ id: 'a', type: 'Action', quantity: 0, transactions: [buy(1), sell(1)] }, { id: 'z', type: 'Action', quantity: 0, transactions: [buy(1), sell(1)] }] };
    expect(B.accountHoldingsShown(acc).map(h => h.id)).toEqual(['a']);
  });
  it('ordres illisibles : on retombe sur les positions ouvertes', () => {
    const src2 = src.slice(src.indexOf('function holdingClosed'), src.indexOf('function getFilteredHoldings'));
    const B = new Function('oaRead', src2 + '\nreturn { accountHoldingsShown };')(() => { throw new Error('x'); });
    expect(B.accountHoldingsShown({ id: 'c1', holdings: [{ id: 'a', type: 'Action', quantity: 0, transactions: [buy(1)] }] })).toEqual([]);
  });
});

describe('branchements', () => {
  const account = readFileSync('src/js/screens/account.ts', 'utf8');
  it('liste du compte, nombre de valeurs et recherche ignorent les positions soldées', () => {
    expect(account).toContain('let hs=accountHoldingsShown(acc);');
    expect(readFileSync('src/js/screens/accounts.ts', 'utf8')).toContain('openHoldings(a.holdings)');
    expect(readFileSync('src/js/screens/search.ts', 'utf8').match(/openHoldings\(acc\.holdings\)/g).length).toBe(2);
  });
  it('le relevé du compte garde les mouvements des positions soldées', () => {
    const moves = account.slice(account.indexOf('function getAccountMoves'));
    expect(moves).toContain('(acc.holdings||[]).forEach(h =>');
  });
  it('racheter un titre soldé reprend sa position au lieu de refuser le ticker', () => {
    const pos = readFileSync('src/js/modals/position.ts', 'utf8');
    expect(pos).toContain("if(same && !holdingClosed(same)){toast('Ce ticker existe déjà dans ce compte');return;}");
    expect(pos).toContain('reopenHolding(acc,same,buy)');   // buy : date, quantité, prix, frais et règlement saisis
  });
  it('rachat : la cotation choisie en ligne (si la recherche de cotation existe) est reprise, sans en dépendre', () => {
    const pos = readFileSync('src/js/modals/position.ts', 'utf8');
    const fn = pos.slice(pos.indexOf('function reopenHolding'));
    expect(fn).toContain("const pick=typeof _posPick!=='undefined'?_posPick:null;");
    expect(fn).toContain("typeof symbolSet==='function'");
    expect(fn.indexOf('const pick=')).toBeLessThan(fn.indexOf('closePosModal()'));
  });
});

describe('Assistant : les positions soldées ne sont pas des lignes du portefeuille', () => {
  const run = hc => loadClassic('js/features/assistant.ts', {
    globals: { S: {}, accCash: () => 0, fmtPct: v => v.toFixed(1) + ' %', ...(hc ? { holdingClosed: hc } : {}) }, exports: ['analyzePortfolio'] }).analyzePortfolio;
  const line = (t, qty) => ({ id: 'h' + t, ticker: t, name: t, quantity: qty, valueRef: qty ? 100 : 0, sector: 'S' + t, country: 'C' + t,
    currency: 'EUR', type: 'Action', pnlPct: 0, transactions: [buy(1)].concat(qty ? [] : [{ date: '2026-02-02', type: 'SELL', qty: 1, price: 12 }]) });
  const pf = hs => ({ currency: 'EUR', targets: {}, watchlist: [], accounts: [{ id: 'a', holdings: hs }] });
  const diversif = recos => recos.find(r => r.title === 'Portefeuille peu diversifié');
  it('4 lignes détenues + 3 soldées : « 4 lignes en portefeuille » (et plus 7)', () => {
    const hs = [line('A', 1), line('B', 1), line('C', 1), line('D', 1), line('X', 0), line('Y', 0), line('Z', 0)];
    expect(diversif(run(A.holdingClosed)(pf(hs))).detail).toContain('4 lignes en portefeuille');
  });
  it('5 lignes détenues + 2 soldées : pas d\'alerte de diversification', () => {
    const hs = [line('A', 1), line('B', 1), line('C', 1), line('D', 1), line('E', 1), line('X', 0), line('Y', 0)];
    expect(diversif(run(A.holdingClosed)(pf(hs)))).toBeUndefined();
  });
  it('sans la règle chargée (ordre des scripts), le moteur fonctionne comme avant', () => {
    expect(() => run(null)(pf([line('A', 1), line('X', 0)]))).not.toThrow();
  });
  it('écran Assistant : uniquement des positions soldées → aucune donnée à analyser', () => {
    expect(readFileSync('src/js/screens/assistant.ts', 'utf8')).toContain('openHoldings(a.holdings)');
    expect(A.openHoldings([line('X', 0)])).toEqual([]);
  });
});
