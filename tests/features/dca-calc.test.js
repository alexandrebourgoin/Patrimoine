import { describe, expect, it } from 'vitest';
import { loadClassic } from '../helpers/load-classic.js';

const D = loadClassic('js/features/dca-calc.ts', {
  exports: ['dcaYmd', 'dcaParseYmd', 'dcaValidYmd', 'DCA_FREQS', 'dcaFreqLabel', 'dcaPausedAt', 'dcaDueDates', 'dcaProgramAmount', 'dcaStatus',
    'dcaMonthly', 'dcaMonthlyTotal', 'dcaPending', 'dcaNext', 'dcaTotals', 'dcaSuggestQty', 'dcaNormalizeWeights', 'dcaWeightsToAmounts',
    'dcaAmountsToWeights', 'dcaIsIsin', 'dcaResolveLine', 'dcaMigrate', 'dcaProgramError', 'dcaGoalError', 'dcaCapitalProjection', 'dcaGoalCalc',
    'dcaDataError', 'dcaV1DataError', 'dcaProjectionSettings', 'dcaProjectionBase', 'dcaProjectionRows'],
});
const sum = a => a.reduce((s, v) => s + v, 0);
const prog = (over = {}) => ({ id: 'p1', name: 'ETF Monde', freq: 'month', day: 5, from: '2026-01-10', mode: 'amt',
  lines: [{ ticker: 'CW8', name: 'MSCI World', accId: 'a1', amount: 150 }, { ticker: 'PE500', name: 'S&P 500', accId: 'a1', amount: 50 }], done: {}, ...over });

describe('dates', () => {
  it('dcaYmd / dcaParseYmd : aller-retour en jour LOCAL', () => {
    expect(D.dcaYmd(new Date(2026, 10, 24, 23, 59))).toBe('2026-11-24');
    expect(D.dcaYmd(D.dcaParseYmd('2024-02-29'))).toBe('2024-02-29');
  });
  it('dcaValidYmd refuse les dates impossibles et les mauvais formats', () => {
    expect(D.dcaValidYmd('2024-02-29')).toBe(true);
    for (const bad of ['2025-02-29', '2024-13-01', '2024-4-1', '', undefined, 'demain']) expect(D.dcaValidYmd(bad), String(bad)).toBe(false);
  });
});

describe('répartition : pourcentages', () => {
  it('somme exactement 100 après normalisation (l\'arrondi est absorbé par la plus grande part)', () => {
    const w = D.dcaNormalizeWeights([33.333, 33.333, 33.334]);
    expect(sum(w)).toBe(100);
  });
  it('acceptez un total à 0,01 près, refuse au-delà', () => {
    expect(() => D.dcaNormalizeWeights([50, 49.995])).not.toThrow();
    expect(() => D.dcaNormalizeWeights([50, 49.98])).toThrow('Le total doit faire 100 %');
    expect(() => D.dcaNormalizeWeights([60, 60])).toThrow('Le total doit faire 100 %');
  });
  it.each([[[]], [[NaN, 100]], [[-10, 110]], [[Infinity]], [null]])('valeurs invalides %j', v => expect(() => D.dcaNormalizeWeights(v)).toThrow('Répartition invalide'));
});

describe('répartition : montants', () => {
  it('% → montants au centime', () => expect(D.dcaWeightsToAmounts([50, 45.2, 4.8], 1000)).toEqual([500, 452, 48]));
  it('montants → % : somme exactement 100', () => {
    expect(sum(D.dcaAmountsToWeights([500, 452, 48], 1000))).toBe(100);
    expect(D.dcaAmountsToWeights([500, 452, 48], 1000)).toEqual([50, 45.2, 4.8]);
  });
  it('3 × 33,33 € sur un budget de 100 € : valide (écart d\'un centime toléré), poids sommant 100', () => {
    const w = D.dcaAmountsToWeights([33.33, 33.33, 33.33], 100);
    expect(sum(w)).toBe(100);
    w.forEach(x => expect(x).toBeCloseTo(33.333, 2));
  });
  it('écart de plus d\'un centime refusé', () => {
    expect(() => D.dcaAmountsToWeights([33.33, 33.33, 33.31], 100)).toThrow('Le total des montants doit égaler le budget mensuel');
    expect(() => D.dcaAmountsToWeights([50, 60], 100)).toThrow('Le total des montants');
  });
  it('conversion aller-retour sans perte', () => {
    const w0 = [20, 30, 50], back = D.dcaAmountsToWeights(D.dcaWeightsToAmounts(w0, 777.77), 777.77);
    back.forEach((x, i) => expect(x).toBeCloseTo(w0[i], 1));
    expect(sum(back)).toBe(100);
  });
  it.each([[0], [-5], [NaN], [Infinity], [1e300]])('budget invalide %s', b => {
    expect(() => D.dcaWeightsToAmounts([100], b)).toThrow(RangeError);
    expect(() => D.dcaAmountsToWeights([100], b)).toThrow(RangeError);
  });
  it('montants invalides', () => expect(() => D.dcaAmountsToWeights([NaN, 100], 100)).toThrow('Répartition invalide'));
  it('tous les montants nuls : refusé (le total ne peut pas égaler le budget)', () => expect(() => D.dcaAmountsToWeights([0, 0], 100)).toThrow());
});

describe('ISIN', () => {
  it('format ISIN : 2 lettres, 9 alphanumériques, 1 chiffre', () => {
    expect(D.dcaIsIsin('IE00B4L5Y983')).toBe(true);
    for (const bad of ['MC', 'ie00b4l5y983', 'IE00B4L5Y98', 'IE00B4L5Y98X', '', null]) expect(D.dcaIsIsin(bad), String(bad)).toBe(false);
  });
  const lines = () => [{ ticker: 'IE00B4L5Y983', name: 'x', weight: 50, color: '#1' }, { ticker: 'MC', name: 'LVMH', weight: 50, color: '#2' }];
  it('dcaResolveLine remplace la ligne, marque résolu, gardez nom / symbole / devise', () => {
    const r = D.dcaResolveLine(lines(), 0, { ticker: 'iwda', name: 'iShares', yahooSymbol: 'IWDA.AS', currency: 'EUR' });
    expect(r[0]).toMatchObject({ ticker: 'IWDA', name: 'iShares', resolved: true, yahooSymbol: 'IWDA.AS', currency: 'EUR', weight: 50 });
    expect(r[1].ticker).toBe('MC');
  });
  it('refuse un titre déjà présent dans le plan (jamais de doublon), sans modifier les lignes d\'origine', () => {
    const src = lines();
    expect(() => D.dcaResolveLine(src, 0, { ticker: 'MC' })).toThrow('Un titre apparaît deux fois après résolution');
    expect(src[0].ticker).toBe('IE00B4L5Y983');
  });
  it('erreurs : ligne introuvable, ticker vide', () => {
    expect(() => D.dcaResolveLine(lines(), 5, { ticker: 'X' })).toThrow('Ligne introuvable');
    expect(() => D.dcaResolveLine(lines(), 0, { ticker: '  ' })).toThrow('Ticker résolu invalide');
    expect(() => D.dcaResolveLine(lines(), 0, null)).toThrow('Ticker résolu invalide');
  });
});

describe('échéances selon la fréquence', () => {
  it('mensuel : le jour du mois, à partir du mois de début (le 5 de janvier est avant le début du 10)', () => {
    expect(D.dcaDueDates(prog(), '2026-01-01', '2026-04-30')).toEqual(['2026-02-05', '2026-03-05', '2026-04-05']);
  });
  it('mensuel le 31 : ramené à la fin des mois courts', () => {
    expect(D.dcaDueDates(prog({ day: 31, from: '2026-01-01' }), '2026-01-01', '2026-04-30')).toEqual(['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30']);
  });
  it('trimestriel : tous les 3 mois à partir du mois de début', () => {
    expect(D.dcaDueDates(prog({ freq: 'quarter', day: 15, from: '2026-01-01' }), '2026-01-01', '2026-12-31')).toEqual(['2026-01-15', '2026-04-15', '2026-07-15', '2026-10-15']);
  });
  it('hebdomadaire : chaque lundi à partir du premier lundi suivant le début (le 1/12/2026 est un mardi)', () => {
    expect(D.dcaDueDates(prog({ freq: 'week', day: 1, from: '2026-12-01' }), '2026-12-01', '2026-12-31')).toEqual(['2026-12-07', '2026-12-14', '2026-12-21', '2026-12-28']);
  });
  it('toutes les 2 semaines, et fenêtre qui commence tard (calée sur le rythme, pas sur la fenêtre)', () => {
    const p = prog({ freq: '2weeks', day: 1, from: '2026-12-01' });
    expect(D.dcaDueDates(p, '2026-12-01', '2027-01-31')).toEqual(['2026-12-07', '2026-12-21', '2027-01-04', '2027-01-18']);
    expect(D.dcaDueDates(p, '2027-01-05', '2027-01-31')).toEqual(['2027-01-18']);
  });
  it('date de fin et pauses : aucune échéance après la fin ni pendant une pause', () => {
    expect(D.dcaDueDates(prog({ until: '2026-03-04' }), '2026-01-01', '2026-12-31')).toEqual(['2026-02-05']);
    const p = prog({ pauses: [{ from: '2026-03-01', to: '2026-05-01' }, { from: '2026-07-01' }] });
    expect(D.dcaDueDates(p, '2026-01-01', '2026-12-31')).toEqual(['2026-02-05', '2026-05-05', '2026-06-05']);
    expect(D.dcaPausedAt(p, '2026-04-10')).toBe(true);
    expect(D.dcaPausedAt(p, '2026-05-01')).toBe(false);
  });
  it('données incomplètes : aucune échéance plutôt qu\'une erreur', () => {
    expect(D.dcaDueDates(prog({ from: '' }), '2026-01-01', '2026-12-31')).toEqual([]);
    expect(D.dcaDueDates(null, '2026-01-01', '2026-12-31')).toEqual([]);
  });
  it('libellés', () => {
    expect(D.dcaFreqLabel(prog())).toBe('Chaque mois · le 5');
    expect(D.dcaFreqLabel(prog({ freq: 'week', day: 1 }))).toBe('Chaque lundi');
    expect(D.dcaFreqLabel(prog({ freq: '2weeks', day: 3 }))).toBe('Toutes les 2 semaines · mercredi');
    expect(D.dcaFreqLabel(prog({ freq: 'quarter', day: 15 }))).toBe('Chaque trimestre · le 15');
  });
});

describe('montants, état, échéances à valider, totaux', () => {
  it('montant par échéance, équivalent mensuel et total des DCA actifs', () => {
    expect(D.dcaProgramAmount(prog())).toBe(200);
    expect(D.dcaMonthly(prog({ freq: 'quarter' }))).toBeCloseTo(66.667, 2);
    expect(D.dcaMonthly(prog({ freq: 'week', day: 1 }))).toBeCloseTo(866.667, 2);
    const ps = [prog(), prog({ id: 'p2', freq: 'quarter' }), prog({ id: 'p3', until: '2026-02-01' }), prog({ id: 'p4', pauses: [{ from: '2026-05-01' }] })];
    expect(D.dcaMonthlyTotal(ps, '2026-06-01')).toBeCloseTo(266.67, 2);
  });
  it('état : actif, en pause, terminé', () => {
    expect(D.dcaStatus(prog(), '2026-06-01')).toBe('active');
    expect(D.dcaStatus(prog({ pauses: [{ from: '2026-05-01' }] }), '2026-06-01')).toBe('paused');
    expect(D.dcaStatus(prog({ until: '2026-05-01' }), '2026-06-01')).toBe('ended');
  });
  it('échéances oubliées : restent à faire tant qu\'elles ne sont ni faites ni sautées', () => {
    const p = prog({ done: { '2026-02-05': { status: 'done', amount: 200 }, '2026-03-05': { status: 'skipped' } } });
    expect(D.dcaPending(p, '2026-05-05')).toEqual(['2026-04-05', '2026-05-05']);
    expect(D.dcaPending({ ...p, trackFrom: '2026-05-01' }, '2026-05-05')).toEqual(['2026-05-05']);
    expect(D.dcaNext(p, '2026-05-05')).toBe('2026-06-05');
    expect(D.dcaNext(prog({ until: '2026-05-10' }), '2026-05-05')).toBeNull();
  });
  it('totaux : investi = échéances faites + reprise de l\'ancien plan', () => {
    const p = prog({ done: { '2026-02-05': { status: 'done', amount: 191.3 }, '2026-03-05': { status: 'skipped' } }, legacy: { count: 10, amount: 1000 } });
    expect(D.dcaTotals(p)).toEqual({ invested: 1191.3, done: 11, skipped: 1 });
  });
  it('quantité proposée : arrondie à l\'entier (titres), fractionnée (crypto)', () => {
    expect(D.dcaSuggestQty(50, 41.3, false)).toBe(1);
    expect(D.dcaSuggestQty(150, 545.2, false)).toBe(0);
    expect(D.dcaSuggestQty(300, 41.3, false)).toBe(7);
    expect(D.dcaSuggestQty(25, 90000, true)).toBe(0.00027777);
    expect(D.dcaSuggestQty(25, 0, true)).toBe(0);
  });
});

describe('migration de l\'ancien plan unique', () => {
  const v1 = { plans: [
    { from: '2025-01-10', budget: 100, day: 5, lines: [{ ticker: 'MC', name: 'LVMH', weight: 100, color: '#1' }] },
    { from: '2025-04-01', budget: 200, day: 15, lines: [{ ticker: 'CW8', weight: 75, color: '#1' }, { ticker: 'IE00B4L5Y983', isin: 'IE00B4L5Y983', resolved: false, weight: 25, color: '#2' }] },
  ], goals: [{ id: 'g1', name: 'Apport', target: 1000, date: '2030-01-01' }], projection: { rl: 2, rr: 6 } };
  it('un DCA mensuel avec la stratégie en vigueur, comptes à choisir, objectifs et projection gardés', () => {
    const d = D.dcaMigrate(v1, '2025-06-20');
    expect(d.v).toBe(2);
    expect(d.goals).toEqual(v1.goals);
    expect(d.projection).toEqual({ rl: 2, rr: 6 });
    expect(d.programs).toHaveLength(1);
    const p = d.programs[0];
    expect(p).toMatchObject({ name: 'Mon DCA', freq: 'month', day: 15, from: '2025-01-10', mode: 'amt' });
    expect(p.lines.map(l => [l.ticker, l.amount, l.accId])).toEqual([['CW8', 150, ''], ['IE00B4L5Y983', 50, '']]);
    expect(p.lines[1]).toMatchObject({ isin: 'IE00B4L5Y983', resolved: false });
  });
  it('les échéances passées ne deviennent pas « à faire » ; leur cumul théorique est repris', () => {
    const p = D.dcaMigrate(v1, '2025-06-20').programs[0];
    // fév. et mars le 5 (100 €), avril, mai, juin le 15 (200 €)
    expect(p.legacy).toEqual({ count: 5, amount: 800 });
    expect(D.dcaPending(p, '2025-06-20')).toEqual([]);
    expect(D.dcaPending(p, '2025-07-15')).toEqual(['2025-07-15']);
  });
  it('déjà en v2 ou vide', () => {
    const v2 = { v: 2, programs: [], goals: [] };
    expect(D.dcaMigrate(v2, '2025-06-20')).toBe(v2);
    expect(D.dcaMigrate({ plans: [], goals: [] }, '2025-06-20')).toEqual({ v: 2, programs: [], goals: [] });
  });
});

describe('validation du formulaire d\'un DCA', () => {
  const accounts = [{ id: 'a1' }, { id: 'a2' }];
  it('DCA valide', () => expect(D.dcaProgramError(prog(), accounts)).toBeNull());
  it.each([
    ['sans nom', { name: ' ' }, "Donnez un nom à l'investissement programmé"],
    ['fréquence inconnue', { freq: 'year' }, 'Choisissez une fréquence'],
    ['jour du mois 32', { day: 32 }, 'Jour du mois entre 1 et 31'],
    ['jour de semaine 8', { freq: 'week', day: 8 }, 'Choisissez le jour de la semaine'],
    ['date vide', { from: '' }, 'Indiquez une date de début valide'],
    ['sans titre', { lines: [] }, 'Ajoutez au moins un titre'],
    ['titre vide', { lines: [{ ticker: '', accId: 'a1', amount: 10 }] }, 'Choisissez le titre de chaque ligne'],
    ['doublon sur le même compte', { lines: [{ ticker: 'MC', accId: 'a1', amount: 10 }, { ticker: 'MC', accId: 'a1', amount: 5 }] }, 'Un titre apparaît deux fois sur le même compte'],
    ['compte manquant', { lines: [{ ticker: 'MC', accId: '', amount: 10 }] }, 'Choisissez le compte de chaque ligne'],
    ['compte supprimé', { lines: [{ ticker: 'MC', accId: 'zz', amount: 10 }] }, 'Choisissez le compte de chaque ligne'],
    ['montant nul', { lines: [{ ticker: 'MC', accId: 'a1', amount: 0 }] }, 'Indiquez un montant pour chaque ligne'],
  ])('refuse : %s', (_, over, msg) => expect(D.dcaProgramError(prog(over), accounts)).toBe(msg));
  it('le même titre sur deux comptes différents est accepté', () => {
    expect(D.dcaProgramError(prog({ lines: [{ ticker: 'MC', accId: 'a1', amount: 10 }, { ticker: 'MC', accId: 'a2', amount: 5 }] }), accounts)).toBeNull();
  });
});

describe('dcaDataError : données enregistrées (v2)', () => {
  const goal = (over = {}) => ({ id: 'g1', name: 'Apport', target: 1000, date: '2030-01-01', start: 0, rate: 4, ...over });
  it('absent, null ou vide : valide', () => {
    for (const ok of [undefined, null, {}, { v: 2, programs: [], goals: [] }]) expect(D.dcaDataError(ok)).toBeNull();
  });
  it('données complètes valides', () => expect(D.dcaDataError({ v: 2, programs: [prog({ pauses: [{ from: '2026-03-01', to: '2026-04-01' }], until: '2027-01-01' })], goals: [goal()], projection: { rl: 2, rr: 7 } })).toBeNull());
  it.each([
    ['chaîne', 'x', 'format inattendu'], ['tableau', [], 'format inattendu'],
    ['DCA non liste', { programs: 'x' }, 'liste des investissements programmés attendue'], ['objectifs non liste', { goals: {} }, 'liste des objectifs attendue'],
    ['DCA nul', { programs: [null] }, 'Investissement programmé n°1 invalide'],
    ['sans identifiant', { programs: [prog({ id: '' })] }, 'Investissement programmé n°1 : identifiant invalide'],
    ['fréquence inconnue', { programs: [prog({ freq: 'x' })] }, 'Investissement programmé n°1 : fréquence invalide'],
    ['jour de semaine 9', { programs: [prog({ freq: 'week', day: 9 })] }, 'Investissement programmé n°1 : jour invalide'],
    ['date impossible', { programs: [prog({ from: '2026-02-31' })] }, 'Investissement programmé n°1 : date de début invalide'],
    ['fin impossible', { programs: [prog({ until: 'x' })] }, 'Investissement programmé n°1 : date de fin invalide'],
    ['sans titre', { programs: [prog({ lines: [] })] }, 'Investissement programmé n°1 : aucun titre'],
    ['montant négatif', { programs: [prog({ lines: [{ ticker: 'MC', amount: -1 }] })] }, 'Investissement programmé n°1 : ligne invalide'],
    ['pause abîmée', { programs: [prog({ pauses: [{ from: 'x' }] })] }, 'Investissement programmé n°1 : pause invalide'],
    ['échéances abîmées', { programs: [prog({ done: [] })] }, 'Investissement programmé n°1 : échéances invalides'],
    ['second DCA invalide', { programs: [prog(), prog({ id: 'p2', freq: 'x' })] }, 'Investissement programmé n°2 : fréquence invalide'],
    ['objectif sans nom', { goals: [goal({ name: undefined })] }, 'objectif n°1 : identifiant ou nom invalide'],
    ['objectif cible nulle', { goals: [goal({ target: 0 })] }, 'objectif n°1 : montant cible invalide'],
    ['projection nulle', { projection: null }, 'hypothèses de projection invalides'],
  ])('refuse : %s', (_, data, msg) => expect(D.dcaDataError(data)).toBe(msg));
  it('ancien format : validé avant migration', () => {
    expect(D.dcaV1DataError({ plans: [{ from: '2024-01-01', budget: 100, day: 5, lines: [{ ticker: 'MC', weight: 100 }] }] })).toBeNull();
    expect(D.dcaV1DataError({ plans: [{ from: '2024-01-01', budget: 0, day: 5, lines: [] }] })).toBe('plan n°1 : budget invalide');
    expect(D.dcaV1DataError({ plans: 'x' })).toBe('liste des plans attendue');
  });
});

describe('validation des objectifs', () => {
  const goal = { name: 'Apport', target: 1000, date: '2030-01-01' };
  it('objectif valide et erreurs', () => {
    expect(D.dcaGoalError(goal)).toBeNull();
    expect(D.dcaGoalError({ ...goal, name: '' })).toBe("Donnez un nom à l'objectif");
    expect(D.dcaGoalError({ ...goal, target: NaN })).toBe('Indiquez un montant cible');
    expect(D.dcaGoalError({ ...goal, date: '' })).toBe('Indiquez une date cible valide');
  });
});

describe('dcaCapitalProjection', () => {
  it('taux nul : capital + versements', () => expect(D.dcaCapitalProjection(1000, 100, 0, 12).value).toBe(2200));
  it('effectif : 12 %/an sur un an sans versement = 1 120', () => expect(D.dcaCapitalProjection(1000, 0, 12, 12, 'effective').value).toBeCloseTo(1120, 8));
  it('nominal : 12 %/an = 1 %/mois, sur un an ≈ 1 126,83', () => expect(D.dcaCapitalProjection(1000, 0, 12, 12, 'nominal').value).toBeCloseTo(1126.8250, 3));
  it('versements de fin de mois : 100 €/mois à 12 % nominal sur un an ≈ 1 268,25', () => expect(D.dcaCapitalProjection(0, 100, 12, 12, 'nominal').value).toBeCloseTo(1268.2503, 3));
  it('0 mois : le capital, sans versement', () => expect(D.dcaCapitalProjection(500, 100, 7, 0).value).toBe(500));
  it('rendement négatif : le capital diminue', () => expect(D.dcaCapitalProjection(1000, 0, -10, 12).value).toBeCloseTo(900, 8));
  it('renvoie growth et annuity (utilisés pour le versement nécessaire)', () => {
    const r = D.dcaCapitalProjection(1000, 100, 0, 12);
    expect(r).toMatchObject({ growth: 1, annuity: 12 });
  });
  it('paramètres invalides', () => {
    expect(() => D.dcaCapitalProjection(NaN, 0, 0, 1)).toThrow(TypeError);
    expect(() => D.dcaCapitalProjection(1, 0, 0, 1.5)).toThrow(TypeError);
    expect(() => D.dcaCapitalProjection(1, 0, 0, -1)).toThrow(TypeError);
    expect(() => D.dcaCapitalProjection(1, 0, 0, 1, 'autre')).toThrow('Convention');
    expect(() => D.dcaCapitalProjection(1, 0, -100, 1)).toThrow(RangeError);
    expect(() => D.dcaCapitalProjection(1, 0, -1200, 1, 'nominal')).toThrow(RangeError);
  });
  it('résultat hors limites refusé', () => expect(() => D.dcaCapitalProjection(1e308, 1e308, 50, 12000)).toThrow(RangeError));
});

describe('dcaGoalCalc (aujourd\'hui = 15/01/2025)', () => {
  const T = '2025-01-15';
  it('sans rendement : versement mensuel nécessaire = reste / nb de mois', () => {
    const r = D.dcaGoalCalc({ date: '2026-01-15', target: 12000, start: 0, rate: 0 }, 100, T);
    expect(r).toMatchObject({ n: 12, proj: 1200, need: 1000, pct: 0, ok: false });
  });
  it('avec rendement : intérêts composés mensuels (12 %/an nominal = 1 %/mois)', () => {
    const r = D.dcaGoalCalc({ date: '2026-01-15', target: 2000, start: 1000, rate: 12 }, 0, T);
    expect(r.proj).toBeCloseTo(1126.83, 1);
    expect(r.pct).toBe(50);
  });
  it('versement nécessaire avec rendement : le projeté atteint exactement la cible', () => {
    const g = { date: '2030-01-15', target: 50000, start: 5000, rate: 5 };
    const r = D.dcaGoalCalc(g, 0, T);
    expect(D.dcaGoalCalc(g, r.need, T).proj).toBeCloseTo(50000, 4);
  });
  it('échéance dépassée : 0 mois, pas de versement nécessaire', () => {
    const r = D.dcaGoalCalc({ date: '2025-01-14', target: 5000, start: 300, rate: 0 }, 100, T);
    expect(r).toMatchObject({ n: 0, need: null, proj: 300 });
  });
  it('objectif déjà atteint : pct plafonné à 100 et ok = true', () => {
    expect(D.dcaGoalCalc({ date: '2026-01-15', target: 12000, start: 15000, rate: 0 }, 0, T)).toMatchObject({ pct: 100, ok: true });
  });
  it('capital déjà supérieur à la cible : versement nécessaire nul (jamais négatif)', () => {
    expect(D.dcaGoalCalc({ date: '2026-01-15', target: 100, start: 5000, rate: 0 }, 0, T).need).toBe(0);
  });
});

describe('projection du patrimoine', () => {
  it('réglages : défauts 2 % / 7 %, valeurs hors limites ou invalides écartées', () => {
    expect(D.dcaProjectionSettings(undefined)).toEqual({ rl: 2, rr: 7 });
    expect(D.dcaProjectionSettings({ rl: 1.5, rr: 6 })).toEqual({ rl: 1.5, rr: 6 });
    expect(D.dcaProjectionSettings({ rl: 51, rr: NaN })).toEqual({ rl: 2, rr: 7 });
    expect(D.dcaProjectionSettings({ rl: -50, rr: 50 })).toEqual({ rl: -50, rr: 50 });
  });
  const accs = [
    { value: 1000, observer: false, holdings: [{ type: 'Action', value: 600, valueRef: 600 }, { type: 'Cash', value: 100, valueRef: 100 }] },
    { value: 5000, observer: true, holdings: [] },
    { value: 400, observer: false, holdings: [] },
  ];
  it('base : comptes non observateurs ; liquidités = cash non investi + positions Cash ; le reste = autres actifs', () => {
    const base = D.dcaProjectionBase(accs, a => (a === accs[0] ? 300 : 0));
    expect(base).toEqual({ total: 1400, liquid: 400, risk: 1000 });
  });
  it('base : un compte joint compte pour ma part, liquidités comprises (12/12)', () => {
    const J = loadClassic('js/features/dca-calc.ts', { globals: { accShare: a => (a.share ? a.share / 100 : 1) }, exports: ['dcaProjectionBase'] });
    const base = J.dcaProjectionBase([{ value: 1000, share: 50, holdings: [{ type: 'Cash', value: 200 }] }, { value: 400, holdings: [] }], () => 100);
    expect(base).toEqual({ total: 900, liquid: 250, risk: 650 });   // (100 + 200) × 50 % + 100
  });
  it('base : valeur non finie refusée', () => {
    expect(() => D.dcaProjectionBase([{ value: Infinity, holdings: [] }], () => 0)).toThrow('Valorisation financière invalide');
  });
  it('lignes : 6 horizons, versements = mensuel × mois, scénarios ordonnés prudent ≤ central ≤ optimiste', () => {
    const rows = D.dcaProjectionRows({ total: 11000, liquid: 1000, risk: 10000 }, 500, { rl: 2, rr: 7 });
    expect(rows.map(r => r.years)).toEqual([1, 3, 5, 10, 15, 20]);
    expect(rows[0].contributions).toBe(6000);
    for (const r of rows) { expect(r.prudent).toBeLessThan(r.central); expect(r.central).toBeLessThan(r.optimistic); }
    expect(rows[5].central).toBeGreaterThan(rows[0].central);
  });
  it('à rendement nul partout, le central vaut capital + versements', () => {
    const [r1] = D.dcaProjectionRows({ total: 1000, liquid: 400, risk: 600 }, 100, { rl: 0, rr: 0 });
    expect(r1.central).toBeCloseTo(1000 + 1200 + 0, 6);   // −3 / +3 points écartent prudent et optimiste
  });
  it('sans versement : le versement nul n\'ajoute rien', () => {
    const rows = D.dcaProjectionRows({ total: 1000, liquid: 0, risk: 1000 }, 0, { rl: 2, rr: 7 });
    expect(rows[0].contributions).toBe(0);
    expect(rows[0].central).toBeCloseTo(1070, 6);
  });
  it('budget invalide refusé', () => {
    expect(() => D.dcaProjectionRows({ total: 1, liquid: 0, risk: 1 }, -1, { rl: 2, rr: 7 })).toThrow(TypeError);
    expect(() => D.dcaProjectionRows({ total: 1, liquid: 0, risk: 1 }, NaN, { rl: 2, rr: 7 })).toThrow(TypeError);
  });
  it('le rendement prudent est borné à −50 %', () => {
    expect(() => D.dcaProjectionRows({ total: 1, liquid: 0, risk: 1 }, 0, { rl: 0, rr: -50 })).not.toThrow();
  });
});
