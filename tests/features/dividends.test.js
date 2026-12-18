import { describe, it, expect } from 'vitest';
import { loadClassic } from '../helpers/load-classic.js';

const D = loadClassic('js/features/dividends.ts', { exports: ['dividendsData'] });
const div = (date, qty, price) => ({ date, type: 'DIV', qty, price });
const buy = (date, qty, price) => ({ date, type: 'BUY', qty, price });
const acc = (holdings, o = {}) => ({ id: 'a', name: 'PEA', holdings, ...o });
const TODAY = '2026-12-11';

describe('dividendes reçus', () => {
  const tte = { ticker: 'TTE', name: 'TotalEnergies', currency: 'EUR', transactions: [buy('2024-01-02', 10, 60), div('2025-01-10', 10, 0.79), div('2026-01-09', 10, 0.85), div('2026-04-01', 10, 0.85), div('2026-12-12', 10, 0.85)] };
  const ko = { ticker: 'KO', name: 'Coca-Cola', currency: 'USD', transactions: [div('2026-07-01', 20, 0.5), div('2025-11-30', 20, 0.5)] };
  it('totaux par année, 12 derniers mois, mois de l année ; un dividende futur est ignoré', () => {
    const d = D.dividendsData([acc([tte, ko])], TODAY, (v, c) => c === 'USD' ? v * 0.9 : v);
    expect(d.count).toBe(5);
    expect(d.thisYear).toBeCloseTo(8.5 + 8.5 + 9, 6);
    expect(d.lastYear).toBeCloseTo(7.9 + 9, 6);
    expect(d.last12).toBeCloseTo(8.5 + 8.5 + 9, 6);          // le versement du 30/11/2025 date de plus d'un an
    expect(d.months[0]).toBeCloseTo(8.5, 6);
    expect(d.months[6]).toBeCloseTo(9, 6);
    expect(d.months[11]).toBe(0);
    expect(d.years.map(y => y.year)).toEqual([2026, 2025]);
  });
  it('lignes qui versent le plus, sur 12 mois', () => {
    const d = D.dividendsData([acc([tte, ko])], TODAY);
    expect(d.top.map(t => t.ticker)).toEqual(['TTE', 'KO']);
    expect(d.top[0].amount).toBeCloseTo(17, 6);
  });
  it('compte observé exclu ; compte joint à ma part', () => {
    const d = D.dividendsData([acc([tte], { observer: true }), acc([ko], { id: 'j' })], TODAY, v => v, a => a.id === 'j' ? 0.5 : 1);
    expect(d.thisYear).toBeCloseTo(5, 6);
  });
  it('aucun dividende : count = 0', () => {
    expect(D.dividendsData([acc([{ ticker: 'X', transactions: [buy('2026-01-01', 1, 1)] }])], TODAY).count).toBe(0);
    expect(D.dividendsData([], TODAY).last12).toBe(0);
  });
});
