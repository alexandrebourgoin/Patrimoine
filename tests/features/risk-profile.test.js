import { describe, it, expect } from 'vitest';
import { loadClassic } from '../helpers/load-classic.js';

// Profil investisseur (js/features/risk-profile.ts) : score → profil, garde-fous âge et horizon, allocation cible conseillée,
// part risquée, pyramide du patrimoine, règles de base.
const R = loadClassic('js/features/risk-profile.ts', {
  exports: ['RISK_PROFILES', 'RISK_QUESTIONS', 'riskAgeCap', 'riskAnswersError', 'riskProfileResult', 'riskAllocation', 'riskIsSuggested',
    'riskTargetRisky', 'riskCurrentRisky', 'riskPyramid', 'riskRules', 'riskProfileById', 'riskProfileDrift'],
});
const TODAY = '2026-12-11';
const ans = (o = {}) => ({ birthYear: 1990, horizon: 3, reaction: 2, loss: 2, ...o });

describe('questionnaire', () => {
  it('3 questions à choix de 4 réponses, plus l\'année de naissance et les dépenses', () => {
    expect(R.RISK_QUESTIONS.map(q => q.key)).toEqual(['horizon', 'reaction', 'loss']);
    R.RISK_QUESTIONS.forEach(q => expect(q.options).toHaveLength(4));
  });
  it('contrôle des réponses : année plausible, chaque question, dépenses positives et facultatives', () => {
    expect(R.riskAnswersError(ans(), TODAY)).toBe('');
    expect(R.riskAnswersError(ans({ birthYear: 2020 }), TODAY)).toMatch(/année de naissance/);
    expect(R.riskAnswersError(ans({ birthYear: 85 }), TODAY)).toMatch(/année de naissance/);
    expect(R.riskAnswersError(ans({ loss: undefined }), TODAY)).toBe('Répondez à chaque question');
    expect(R.riskAnswersError(ans({ reaction: 4 }), TODAY)).toBe('Répondez à chaque question');
    expect(R.riskAnswersError(ans({ spending: -1 }), TODAY)).toMatch(/positif/);
    expect(R.riskAnswersError(ans({ spending: 2500 }), TODAY)).toBe('');
  });
});

describe('profil', () => {
  it('score horizon + réaction + perte : 0-2 Prudent, 3-4 Équilibré, 5-7 Dynamique, 8-9 Offensif', () => {
    const id = o => R.riskProfileResult(ans({ birthYear: 2001, ...o }), TODAY).profile.id;   // 25 ans : plafond 85 %
    expect(id({ horizon: 1, reaction: 1, loss: 0 })).toBe('prudent');
    expect(id({ horizon: 1, reaction: 2, loss: 1 })).toBe('equilibre');
    expect(id({ horizon: 3, reaction: 2, loss: 2 })).toBe('dynamique');
    expect(id({ horizon: 3, reaction: 3, loss: 3 })).toBe('offensif');
  });
  it('âge : plafond « 110 − âge » arrondi à 5, jamais sous 20 % ; le profil descend sous le plafond', () => {
    expect(R.riskAgeCap(26)).toBe(85);
    expect(R.riskAgeCap(52)).toBe(60);
    expect(R.riskAgeCap(95)).toBe(20);
    const r = R.riskProfileResult(ans({ birthYear: 1974 }), TODAY);   // 52 ans, réponses « Dynamique »
    expect(r.scored.id).toBe('dynamique');
    expect(r.profile.id).toBe('equilibre');
    expect(r.reason).toBe('age');
    expect(r.age).toBe(52);
    const old = R.riskProfileResult(ans({ birthYear: 1946, reaction: 3, loss: 3 }), TODAY);   // 80 ans
    expect(old.profile.id).toBe('prudent');
  });
  it('horizon de moins de 2 ans : toujours Prudent, même jeune et sans peur des baisses', () => {
    const r = R.riskProfileResult(ans({ birthYear: 2000, horizon: 0, reaction: 3, loss: 3 }), TODAY);
    expect(r.profile.id).toBe('prudent');
    expect(r.reason).toBe('horizon');
  });
  it('sans garde-fou déclenché : pas de raison affichée', () => {
    expect(R.riskProfileResult(ans({ birthYear: 1995 }), TODAY).reason).toBe('');
  });
});

describe('allocation cible conseillée', () => {
  it.each([['prudent', 25], ['equilibre', 50], ['dynamique', 70], ['offensif', 85]])('%s : total 100, part risquée %i %%', (id, risky) => {
    const a = R.riskAllocation(id);
    expect(Object.values(a).reduce((s, x) => s + x, 0)).toBe(100);
    expect(R.riskTargetRisky(a)).toBe(risky);
    Object.values(a).forEach(x => expect(x).toBeGreaterThanOrEqual(0));
  });
  it('Équilibré : 10 liquidités, 25 fonds euros, 15 obligations, 35 ETF, 12 actions, 3 crypto', () => {
    expect(R.riskAllocation('equilibre')).toEqual({ Cash: 10, 'Fonds euros': 25, Obligation: 15, ETF: 35, Action: 12, Crypto: 3 });
    expect(R.riskAllocation('prudent').Crypto).toBe(0);
  });
  it('reconnaît une allocation identique à celle conseillée (pas avec l\'immobilier ou une valeur changée)', () => {
    const a = R.riskAllocation('equilibre');
    expect(R.riskIsSuggested({ ...a, set: true }, 'equilibre')).toBe(true);
    expect(R.riskIsSuggested({ ...a, ETF: 40, Action: 7, set: true }, 'equilibre')).toBe(false);
    expect(R.riskIsSuggested({ ...a, immo: true }, 'equilibre')).toBe(false);
    expect(R.riskIsSuggested(undefined, 'equilibre')).toBe(false);
  });
  it('part risquée actuelle : actions, ETF et crypto parmi les placements (immobilier exclu, négatifs ignorés)', () => {
    expect(R.riskCurrentRisky({ Actions: 300, 'ETF / Fonds': 200, Crypto: 100, Cash: 400, Immobilier: 5000, 'Fonds euros': -50 })).toBe(60);
    expect(R.riskCurrentRisky({ Immobilier: 1000 })).toBe(null);
  });
});

describe('pyramide du patrimoine', () => {
  it('immobilier selon l\'usage, net des crédits : résidence en Stabilité, locatif et SCPI en Croissance', () => {
    const byAsset = { Cash: 100, 'Fonds euros': 200, Obligations: 100, Actions: 300, 'ETF / Fonds': 200, Crypto: 100, Immobilier: 700 + 50, Autres: 50 };
    const props = [{ kind: 'main', net: 500 }, { kind: 'rental', net: 200 }];   // SCPI = 750 − 700 = 50
    const p = R.riskPyramid(byAsset, props);
    const v = Object.fromEntries(p.levels.map(l => [l.key, l.value]));
    expect(v).toEqual({ spec: 100, growth: 300 + 200 + 200 + 50 + 50, stable: 200 + 100 + 500, safe: 100 });
    expect(p.total).toBe(1800);
    expect(p.levels.reduce((s, l) => s + l.pct, 0)).toBeCloseTo(100);
    expect(p.levels.map(l => l.label)).toEqual(['Spéculation', 'Croissance', 'Stabilité', 'Sécurité']);
  });
  it('un bien dont les crédits dépassent la valeur compte pour 0 ; patrimoine vide → total 0', () => {
    const p = R.riskPyramid({ Cash: 100, Immobilier: -50 }, [{ kind: 'main', net: -50 }]);
    expect(p.levels.find(l => l.key === 'stable').value).toBe(0);
    expect(R.riskPyramid({}, []).total).toBe(0);
  });
  it('une résidence secondaire compte en Stabilité', () => {
    const p = R.riskPyramid({ Immobilier: 300 }, [{ kind: 'secondary', net: 300 }]);
    expect(p.levels.find(l => l.key === 'stable').value).toBe(300);
  });
});

describe('règles de base', () => {
  const base = { byAsset: { Cash: 6000, Actions: 2000, 'ETF / Fonds': 8000, Crypto: 500 }, liquid: 6000, spending: 2000, horizon: 3, positions: [
    { name: 'MSCI World', value: 8000, diversified: true }, { name: 'Air Liquide', value: 2000, diversified: false }] };
  const rule = (o, k) => R.riskRules({ ...base, ...o }).find(r => r.key === k);
  it('épargne de précaution : mois de dépenses, manque chiffré, ou invitation à donner ses dépenses', () => {
    expect(rule({}, 'reserve').ok).toBe(true);
    expect(rule({}, 'reserve').title).toContain('3 mois');
    const low = rule({ liquid: 2000 }, 'reserve');
    expect(low.ok).toBe(false);
    expect(low.text).toMatch(/manque environ 4\s000/);
    expect(rule({ spending: undefined }, 'reserve').ok).toBe(null);
  });
  it('spéculatif au-delà de 10 % du patrimoine signalé', () => {
    expect(rule({}, 'spec').ok).toBe(true);
    expect(rule({ byAsset: { ...base.byAsset, Crypto: 4000 } }, 'spec').ok).toBe(false);
  });
  it('ligne trop lourde : titre non diversifié au-delà de 15 % des placements (les ETF ne comptent pas)', () => {
    const r = rule({}, 'concentration');
    expect(r.ok).toBe(false);
    expect(r.title).toContain('Air Liquide (20 %)');
    expect(rule({ positions: [{ name: 'MSCI World', value: 8000, diversified: true }] }, 'concentration').ok).toBe(true);
  });
  it('horizon court et trop d\'actifs risqués : signalé', () => {
    expect(rule({ horizon: 0 }, 'horizon').ok).toBe(false);
    expect(rule({ horizon: 0, byAsset: { Cash: 900, Actions: 100 } }, 'horizon').ok).toBe(true);
    expect(rule({}, 'horizon').ok).toBe(true);
  });
});

describe('profil que l\'âge fait changer (12/12)', () => {
  it('Dynamique enregistré à 42 ans → Équilibré à 43 ans (plafond 110 − âge)', () => {
    const r = { ...ans({ birthYear: 1983 }), id: 'dynamique', at: '2025-06-01' };
    expect(R.riskProfileResult(r, '2025-06-01').profile.id).toBe('dynamique');
    expect(R.riskProfileDrift(r, '2025-06-01')).toBe(null);
    const d = R.riskProfileDrift(r, '2026-12-11');
    expect([d.from.id, d.to.id]).toEqual(['dynamique', 'equilibre']);
  });
  it('rien sans profil, ni quand le profil enregistré est déjà prudent', () => {
    expect(R.riskProfileDrift(null, TODAY)).toBe(null);
    expect(R.riskProfileDrift({ ...ans({ birthYear: 1940 }), id: 'prudent' }, TODAY)).toBe(null);
  });
});
