import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import '../../src/utils.ts';                         // expose globalThis.PU (comme dans le navigateur)
import { loadClassic } from '../helpers/load-classic.js';

const S = { isDemo: false, _histCache: {}, total: 0, wealth: [] };
const { buildSegs, sparkData, sparkSvg, donutSvg, genHistData, histSvg, _ptsFromRealSeries } =
  loadClassic('js/features/charts.ts', {
    globals: {
      S, totalWealth: () => S.total, loadWealth: () => S.wealth,
      _dayKey: d => globalThis.PU.dayKey(d), fmtCur: v => String(v),
    },
    exports: ['buildSegs', 'sparkData', 'sparkSvg', 'donutSvg', 'genHistData', 'histSvg', '_ptsFromRealSeries'],
  });

// « Aujourd'hui » figé au 15/06/2024 (heure locale) : les fenêtres de dates sont donc déterministes.
beforeEach(() => {
  vi.useFakeTimers(); vi.setSystemTime(new Date(2024, 5, 15, 12));
  Object.assign(S, { isDemo: false, _histCache: {}, total: 150, wealth: [] });
});
afterEach(() => { vi.useRealTimers(); });

describe('genHistData — courbe d\'évolution du patrimoine', () => {
  it('série réelle : forward-fill jour par jour, début comblé, dernier point ancré sur la valeur live', () => {
    // fenêtre 1S = 09/06 → 15/06 ; snapshots le 10/06 (100) et le 13/06 (120)
    S.wealth = [{ d: '2024-06-10', v: 100 }, { d: '2024-06-13', v: 120 }];
    const pts = genHistData('1S');
    expect([...pts]).toEqual([100, 100, 100, 100, 120, 120, 150]);
    expect(pts.real).toBe(true);
  });
  it('reprend la dernière valeur connue AVANT la fenêtre', () => {
    S.wealth = [{ d: '2024-06-01', v: 80 }, { d: '2024-06-14', v: 90 }];
    expect([...genHistData('1S')]).toEqual([80, 80, 80, 80, 80, 90, 150]);
  });
  it('périodes : 1S=7, 1M=30, 3M=90, 1A=365 points ; période inconnue → 30', () => {
    S.wealth = [{ d: '2024-06-10', v: 100 }, { d: '2024-06-13', v: 120 }];
    expect(genHistData('1S')).toHaveLength(7);
    expect(genHistData('1M')).toHaveLength(30);
    expect(genHistData('3M')).toHaveLength(90);
    expect(genHistData('1A')).toHaveLength(365);
    expect(genHistData('???')).toHaveLength(30);
  });
  it('moins de 2 snapshots → repli synthétique (pas de drapeau « real »), ancré sur le total', () => {
    S.wealth = [{ d: '2024-06-10', v: 100 }];
    const pts = genHistData('1M');
    expect(pts).toHaveLength(30);
    expect(pts.real).toBeUndefined();
    expect(pts[29]).toBe(150);
  });
  it('mode démo : ignore le store réel (ne mélange pas total démo + points réels)', () => {
    S.isDemo = true;
    S.wealth = [{ d: '2024-06-10', v: 100 }, { d: '2024-06-13', v: 120 }];
    const pts = genHistData('1S');
    expect(pts.real).toBeUndefined();
    expect(pts[6]).toBe(150);
  });
  it('la courbe synthétique est mise en cache (stable d\'un rendu à l\'autre)', () => {
    const a = genHistData('3M');
    expect(genHistData('3M')).toBe(a);
  });
});

describe('_ptsFromRealSeries — forward-fill d\'une série de clôtures', () => {
  const start = new Date(2024, 5, 9);   // 09/06 00:00 local
  it('weekends/jours sans clôture = dernière clôture ; début comblé ; dernier point = cours live', () => {
    const hist = { series: [{ d: '2024-06-10', c: 10 }, { d: '2024-06-12', c: 12 }] };
    expect(_ptsFromRealSeries(hist, start, 5, 99)).toEqual([10, 10, 10, 12, 99]);
  });
  it('utilisez la clôture précédant la fenêtre pour les premiers jours', () => {
    const hist = { series: [{ d: '2024-06-01', c: 5 }, { d: '2024-06-12', c: 12 }] };
    expect(_ptsFromRealSeries(hist, start, 5, 99)).toEqual([5, 5, 5, 12, 99]);
  });
});

describe('histSvg', () => {
  it('moins de 2 points → chaîne vide', () => {
    expect(histSvg([], 100, 50)).toBe('');
    expect(histSvg([1], 100, 50)).toBe('');
    expect(histSvg(null, 100, 50)).toBe('');
  });
  it('géométrie : marge 2 px, min en bas / max en haut, aire fermée sur le bas du graphique', () => {
    expect(histSvg([1, 2], 100, 50)).toContain('d="M2.0,48.0L98.0,2.0L98.0,50L2.0,50Z"');
  });
  it('couleur : gain si le dernier point ≥ le premier, perte sinon', () => {
    expect(histSvg([1, 2], 100, 50)).toContain('stroke="var(--gain)"');
    expect(histSvg([2, 1], 100, 50)).toContain('stroke="var(--loss)"');
  });
  it('série plate : pas de NaN (division par une amplitude nulle évitée)', () => {
    expect(histSvg([5, 5, 5], 100, 50)).not.toContain('NaN');
  });
});

describe('buildSegs', () => {
  it('respecte un indice de couleur explicite dans le nom du segment', () => {
    const segments = buildSegs({ '1': 30, Europe: 20 }, ['red', 'blue']);
    expect(segments.map(s => s.color)).toEqual(['blue', 'blue']);
  });
});

describe('donutSvg', () => {
  it('une tranche par segment, avec sa couleur et son décalage cumulé', () => {
    const svg = donutSvg([{ value: 50, color: '#aaa' }, { value: 50, color: '#bbb' }]);
    expect(svg).toContain('stroke="#aaa"');
    expect(svg).toContain('stroke="#bbb"');
    expect(svg).toContain('stroke-dashoffset="-144.51"');      // 2e tranche : moitié de la circonférence 2π·46
  });
  it('tranche minuscule : stroke-dasharray jamais négatif (régression v1.11.89 : donut entier d\'une seule couleur)', () => {
    const svg = donutSvg([{ value: 0.0001, color: '#aaa' }, { value: 100, color: '#bbb' }]);
    expect(svg).not.toMatch(/stroke-dasharray="-/);
    expect(svg).toContain('stroke-dasharray="0.00 ');
  });
  it('total nul (compte sans titres) : pas de NaN', () => {
    expect(donutSvg([{ value: 0, color: '#aaa' }])).not.toContain('NaN');
  });
});

describe('sparkData / sparkSvg', () => {
  it('sparkData : n points (22 par défaut), commencez ET finit à la valeur de base', () => {
    const d = sparkData(100);
    expect(d).toHaveLength(22);
    expect(d[0]).toBe(100);
    expect(d[21]).toBe(100);
    expect(sparkData(50, 10)).toHaveLength(10);
  });
  it('sparkSvg : vide sous 2 points ; aire en dégradé seulement si fill', () => {
    expect(sparkSvg([1], 80, 30)).toBe('');
    expect(sparkSvg([1, 2, 3], 80, 30)).toContain('linearGradient');
    expect(sparkSvg([1, 2, 3], 80, 30, '#f00', false)).not.toContain('linearGradient');
    expect(sparkSvg([1, 2, 3], 80, 30, '#f00')).toContain('stroke="#f00"');
  });
});

describe('graphique d\'un titre détenu : étiquettes lisibles', () => {
  const { stockChartSvg } = loadClassic('js/features/charts.ts', {
    globals: { S, getHistorySeries: () => null, fmtNative: v => v.toFixed(2) + ' €' },
    exports: ['stockChartSvg'],
  });
  it('PRU annoté à gauche, cours actuel à droite : jamais superposés', () => {
    const h = { ticker: 'MC', currentPrice: 734.2, avgBuyPrice: 682.5, currency: 'EUR', transactions: [{ date: '2024-01-10', type: 'BUY', qty: 1, price: 680 }] };
    const svg = stockChartSvg(h, 360, 120, '1A');
    expect(svg).toMatch(/<text x="4" [^>]*text-anchor="start"[^>]*>PRU 682,50<\/text>/);
    expect(svg).toMatch(/<text x="356" [^>]*text-anchor="end"[^>]*>734\.20 €<\/text>/);
  });
});

describe('graphique d\'un titre détenu : achats et ventes de la position', () => {
  const { stockChartSvg, stockChartTrades } = loadClassic('js/features/charts.ts', {
    globals: { S, getHistorySeries: () => null, fmtNative: v => v.toFixed(2) + ' $' },
    exports: ['stockChartSvg', 'stockChartTrades'],
  });
  const ago = n => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
  const coin = txs => ({ ticker: 'COIN', currentPrice: 98.09, avgBuyPrice: 141.54, currency: 'USD', transactions: txs });

  it('le même titre sur deux comptes : chaque graphique ne montre que les mouvements de SA position', () => {
    const degiro = coin([{ date: ago(20), type: 'BUY', qty: 20, price: 141.54 }]);
    const tr = coin([{ date: ago(10), type: 'BUY', qty: 5, price: 90 }, { date: ago(5), type: 'SELL', qty: 2, price: 99 }]);
    const a = stockChartSvg(degiro, 360, 120, '1M'), b = stockChartSvg(tr, 360, 120, '1M');
    expect(a.match(/class="sc-trade"/g)).toHaveLength(1);
    expect(a).toContain('>A 141,54<');
    expect(a).not.toContain('A 90,00');
    expect(b.match(/class="sc-trade"/g)).toHaveLength(2);
    expect(b).toContain('>A 90,00<');
    expect(b).toContain('>V 99,00<');
  });
  it('un mouvement antérieur à la période n\'est plus dessiné au bord gauche', () => {
    const h = coin([{ date: ago(200), type: 'BUY', qty: 20, price: 141.54 }, { date: ago(3), type: 'BUY', qty: 1, price: 95 }]);
    const start = new Date(); start.setHours(0, 0, 0, 0); start.setDate(start.getDate() - 29);
    expect(stockChartTrades(h, start, 30).map(m => m.tx.price)).toEqual([95]);
    expect(stockChartSvg(h, 360, 120, '1M').match(/class="sc-trade"/g)).toHaveLength(1);
    expect(stockChartSvg(h, 360, 120, '1A').match(/class="sc-trade"/g)).toHaveLength(2);
  });
  it('le point est au prix payé (dans le cadre même hors de la courbe) ; dividendes exclus', () => {
    const h = coin([{ date: ago(3), type: 'BUY', qty: 1, price: 1000 }, { date: ago(2), type: 'DIV', qty: 1, price: 0.5 }]);
    const svg = stockChartSvg(h, 360, 120, '1M');
    expect(svg.match(/class="sc-trade"/g)).toHaveLength(1);
    expect(svg).toMatch(/class="sc-trade" cx="[\d.]+" cy="8\.0"/);   // 1000 = plus haut de l'échelle → en haut du cadre
    expect(svg).toMatch(/>A 1[\s\u202f]000</);
  });
  it('étiquettes lisibles : jamais superposées ; faute de place, le point reste sans étiquette', () => {
    const txs = Array.from({ length: 12 }, (_, i) => ({ date: ago(3), type: 'BUY', qty: 1, price: 100 + i * 0.1 }));
    const svg = stockChartSvg(coin(txs), 360, 120, '1M');
    expect(svg.match(/class="sc-trade"/g)).toHaveLength(12);
    const boxes = [...svg.matchAll(/<rect x="([\d.]+)" y="([\d.-]+)" width="([\d.]+)" height="13"/g)].map(m => m.slice(1).map(Number));
    expect(boxes.length).toBeLessThan(12);
    boxes.forEach((p, i) => boxes.slice(i + 1).forEach(q => {
      const overlap = p[0] < q[0] + q[2] && q[0] < p[0] + p[2] && p[1] < q[1] + 13 && q[1] < p[1] + 13;
      expect(overlap).toBe(false);
    }));
  });
  it('mode confidentialité : points sans prix', () => {
    S.privacy = true;
    const svg = stockChartSvg(coin([{ date: ago(3), type: 'BUY', qty: 1, price: 95 }]), 360, 120, '1M');
    S.privacy = false;
    expect(svg).toContain('class="sc-trade"');
    expect(svg).not.toContain('A 95');
  });
});

describe('chartWidth — largeur d\'un graphique', () => {
  const widthFor = (innerWidth, margin) => loadClassic('js/features/charts.ts', {
    globals: { S, window: { innerWidth } }, exports: ['chartWidth'],
  }).chartWidth(margin);

  it('téléphone : largeur de la fenêtre moins la marge ; grand écran : plafonné à 480', () => {
    expect(widthFor(375, 72)).toBe(303);
    expect(widthFor(375)).toBe(375);
    expect(widthFor(1024, 72)).toBe(408);
    expect(widthFor(1024)).toBe(480);
  });
  it('fenêtre pas encore dimensionnée (innerWidth = 0) : jamais de largeur négative ni nulle (régression « -72 »)', () => {
    expect(widthFor(0, 72)).toBe(160);
    expect(widthFor(0)).toBe(160);
    expect(widthFor(undefined, 72)).toBe(160);
    expect(widthFor(100, 72)).toBe(160);
  });
});

describe('historique crypto dans la devise de la position', () => {
  const FX = { EUR: 1, USD: 1.1 };
  const C = loadClassic('js/features/charts.ts', { globals: { S, PU: { toRefCcy: (v, f, fx, t) => v * fx[t] / fx[f] }, FX_RATES: FX }, exports: ['_histInCcy'] });
  const hist = (extra) => ({ series: [{ d: '2026-12-01', c: 110 }], currency: 'EUR', ...extra });
  it('ancienne série crypto (en USD, sans cgCcy) d\'une position en EUR : convertie', () => {
    expect(C._histInCcy(hist(), { type: 'Crypto', currency: 'EUR' }).series[0].c).toBeCloseTo(100);
  });
  it('série déjà dans la bonne devise, ou action : inchangée', () => {
    expect(C._histInCcy(hist({ cgCcy: 'EUR' }), { type: 'Crypto', currency: 'EUR' }).series[0].c).toBe(110);
    expect(C._histInCcy(hist(), { type: 'Action', currency: 'EUR' }).series[0].c).toBe(110);
    expect(C._histInCcy(null, { currency: 'EUR' })).toBe(null);
  });
});
