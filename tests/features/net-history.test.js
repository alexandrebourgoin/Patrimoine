import { describe, expect, it } from 'vitest';
import '../../src/utils.ts';
import { loadClassic } from '../helpers/load-classic.js';

// Évolution du patrimoine net (js/features/net-history.ts) : fonctions pures
const debtAt = {};   // crédit « autre » : capital restant dû par date
const nh = loadClassic('js/features/net-history.ts', {
  globals: {
    wealthProperties: () => [],
    creditTotals: (list, d) => ({ myRemaining: debtAt[d] ?? 0 }),
    accFlows: acc => acc.flows || [],
    accShare: acc => (acc.share || 100) / 100,
  },
  exports: ['netPeriodOf', 'netAddMonths', 'netPeriodStart', 'netDays', 'netFinancialReal', 'netFinancialEstimate', 'netSeries', 'NET_PERIODS'],
});
const TODAY = '2026-12-05';
const base = over => ({ snaps: [], live: 1000, properties: [], credits: [], accounts: [], conv: v => v, today: TODAY, period: '1M', ...over });

describe('périodes', () => {
  it('6 périodes ; une valeur inconnue (ancien « 1S ») vaut 1M', () => {
    expect(nh.NET_PERIODS).toEqual(['1M', '3M', '6M', '1A', 'YTD', 'Tout']);
    expect(nh.netPeriodOf('1S')).toBe('1M');
    expect(nh.netPeriodOf('YTD')).toBe('YTD');
  });
  it('mois calendaires, jour borné à la fin du mois', () => {
    expect(nh.netAddMonths('2026-03-31', -1)).toBe('2026-02-28');
    expect(nh.netAddMonths('2024-03-31', -1)).toBe('2024-02-29');
    expect(nh.netAddMonths('2026-01-15', -3)).toBe('2025-10-15');
  });
  it('début : 1M, 3M, 6M, 1A, YTD (1er janvier), Tout (premier point, sinon un an)', () => {
    expect(nh.netPeriodStart('1M', TODAY)).toBe('2026-11-05');
    expect(nh.netPeriodStart('6M', TODAY)).toBe('2026-06-05');
    expect(nh.netPeriodStart('1A', TODAY)).toBe('2025-12-05');
    expect(nh.netPeriodStart('YTD', TODAY)).toBe('2026-01-01');
    expect(nh.netPeriodStart('Tout', TODAY, '2024-04-02')).toBe('2024-04-02');
    expect(nh.netPeriodStart('Tout', TODAY, null)).toBe('2025-12-05');
  });
  it('jours : bornes comprises, échantillonnés au-delà du maximum, dernier jour toujours présent, au moins 2', () => {
    const d = nh.netDays('2026-11-05', TODAY);
    expect(d[0]).toBe('2026-11-05'); expect(d.at(-1)).toBe(TODAY); expect(d).toHaveLength(31);
    const long = nh.netDays('2020-01-01', TODAY, 100);
    expect(long.length).toBeLessThanOrEqual(101); expect(long.at(-1)).toBe(TODAY);
    expect(nh.netDays(TODAY, TODAY)).toEqual(['2026-12-04', TODAY]);
  });
});

describe('comptes financiers', () => {
  it('dernier snapshot connu à chaque date ; avant le premier : le premier ; dernier jour = valeur courante', () => {
    const snaps = [{ d: '2026-12-02', v: 100 }, { d: '2026-12-04', v: 120 }];
    expect(nh.netFinancialReal(snaps, ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', TODAY], 130)).toEqual([100, 100, 100, 120, 130]);
  });
  it('estimation déterministe qui finit sur la valeur courante', () => {
    const days = nh.netDays('2026-11-05', TODAY);
    const a = nh.netFinancialEstimate(days, 5000, 42), b = nh.netFinancialEstimate(days, 5000, 42);
    expect(a).toEqual(b); expect(a.at(-1)).toBe(5000); expect(a.every(Number.isFinite)).toBe(true);
  });
});

describe('netSeries', () => {
  const snaps = [{ d: '2026-10-01', v: 900 }, { d: '2026-11-05', v: 1000 }, { d: '2026-11-20', v: 1500 }, { d: '2026-12-05', v: 1600 }];

  it('réel avec au moins 2 snapshots ; « Ce qui a changé » : apports + performance = variation des comptes', () => {
    const acc = { flows: [{ date: '2026-11-20', amt: 400 }, { date: '2026-10-10', amt: 999 }] };   // le 2e est avant la période
    const s = nh.netSeries(base({ snaps, live: 1600, accounts: [acc] }));
    expect(s.real).toBe(true); expect(s.cut).toBe(false);
    expect(s.net[0]).toBe(1000); expect(s.net.at(-1)).toBe(1600);
    expect(s.parts.change).toBe(600); expect(s.parts.apports).toBe(400); expect(s.parts.perf).toBe(200);
    expect(s.parts.pct).toBeCloseTo(60);
    expect(s.flows).toEqual([{ i: s.days.indexOf('2026-11-20'), amt: 400 }]);
  });
  it('ma part : un apport sur un compte détenu à 50 % compte pour moitié ; les comptes observateurs ne comptent pas', () => {
    const s = nh.netSeries(base({ snaps, live: 1600, accounts: [{ share: 50, flows: [{ date: '2026-11-20', amt: 400 }] }, { observer: true, flows: [{ date: '2026-11-21', amt: 1000 }] }] }));
    expect(s.parts.apports).toBe(200);
  });
  it('rattache un apport entre deux points au jour affiché suivant et gardez la performance nette des apports', () => {
    const s = nh.netSeries(base({
      today: '2024-12-31', period: 'Tout', live: 1500,
      snaps: [{ d: '2023-12-31', v: 1000 }, { d: '2024-01-01', v: 1250 }],
      accounts: [{ share: 50, flows: [{ date: '2024-01-01', amt: 500 }] }],
    }));
    expect(s.days.slice(0, 2)).toEqual(['2023-12-31', '2024-01-02']);
    expect(s.fin.slice(0, 2)).toEqual([1000, 1250]);
    expect(s.flows).toEqual([{ i: 1, amt: 250 }]);
    expect(s.parts).toEqual({ change: 500, apports: 250, perf: 250, repaid: 0, property: 0, pct: 50 });
  });

  it('historique plus court que la période : la courbe part du premier snapshot (cut)', () => {
    const s = nh.netSeries(base({ snaps: [{ d: '2026-11-25', v: 10 }, { d: '2026-12-01', v: 20 }], live: 30, period: '3M' }));
    expect(s.days[0]).toBe('2026-11-25'); expect(s.cut).toBe(true);
    expect(nh.netSeries(base({ snaps: [{ d: '2026-11-25', v: 10 }, { d: '2026-12-01', v: 20 }], live: 30, period: 'Tout' })).cut).toBe(false);
  });
  it('crédits : déduits du net à chaque date, le capital remboursé est isolé ; un crédit pas encore signé ne compte pas', () => {
    debtAt['2026-11-05'] = 500; debtAt[TODAY] = 450;
    const s = nh.netSeries(base({ snaps, live: 1600, credits: [{ signDate: '2020-01-01' }, { signDate: '2027-01-01' }] }));
    expect(s.net[0]).toBe(500); expect(s.net.at(-1)).toBe(1150);
    expect(s.parts.repaid).toBe(50);
    expect(s.parts.change).toBeCloseTo(s.parts.apports + s.parts.perf + s.parts.repaid + s.parts.property);
  });
  it('démo / pas assez de snapshots : estimé, sur toute la période', () => {
    const s = nh.netSeries(base({ snaps, live: 1600, estimate: true, period: '6M' }));
    expect(s.real).toBe(false); expect(s.days[0]).toBe('2026-06-05'); expect(s.fin.at(-1)).toBe(1600);
    expect(nh.netSeries(base({ snaps: [{ d: '2026-12-01', v: 1 }] })).real).toBe(false);
  });
});
