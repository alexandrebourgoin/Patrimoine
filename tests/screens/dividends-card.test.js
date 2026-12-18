import { describe, it, expect } from 'vitest';
import '../../src/utils.ts';
import { loadClassic } from '../helpers/load-classic.js';

const D = loadClassic('js/features/dividends.ts', { exports: ['dividendsData'] });
const make = (accounts, privacy = false) => loadClassic('js/screens/dividends.ts', {
  globals: { ...D, S: { accounts, privacy }, masked: v => privacy ? '●●●' : `${v.toFixed(2)} €`, esc: s => globalThis.PU.esc(s), toRefCcy: v => v, _dayKey: () => '2026-12-11' },
  exports: ['synDividendsHTML'],
});

describe('carte « Dividendes reçus »', () => {
  it('absente sans dividende saisi', () => {
    expect(make([{ id: 'a', holdings: [] }]).synDividendsHTML()).toBe('');
  });
  it('12 mois, année, barres par mois, lignes et années passées', () => {
    const h = make([{ id: 'a', holdings: [{ ticker: 'TTE', name: 'Total<b>', currency: 'EUR', transactions: [
      { date: '2026-03-01', type: 'DIV', qty: 10, price: 1 }, { date: '2025-03-01', type: 'DIV', qty: 10, price: 0.5 }] }] }]).synDividendsHTML();
    expect(h).toContain('Dividendes reçus');
    expect(h).toContain('10.00 €');
    expect(h).toContain('5.00 € en 2025');
    expect(h).toContain('Qui verse le plus');
    expect(h).toContain('Total&lt;b&gt;');
    expect(h).toContain('Années passées');
  });
  it('rien depuis 12 mois : pas de 0 ni de barres vides, date du dernier versement', () => {
    const h = make([{ id: 'a', holdings: [{ ticker: 'T', transactions: [{ date: '2023-05-01', type: 'DIV', qty: 10, price: 1 }] }] }]).synDividendsHTML();
    expect(h).toContain('Aucun dividende depuis 12 mois : le dernier date de 2023.');
    expect(h).not.toContain('wl-amount'); // pas de gros « 0,00 € » (10.00 € reste dans « Années passées »)
    expect(h).not.toContain('par mois"');
    expect(h).toContain('Années passées');
  });
  it('mode discret : aucun montant en clair', () => {
    const h = make([{ id: 'a', holdings: [{ ticker: 'T', transactions: [{ date: '2026-03-01', type: 'DIV', qty: 3, price: 7 }] }] }], true).synDividendsHTML();
    expect(h).not.toContain('21');
  });
});
