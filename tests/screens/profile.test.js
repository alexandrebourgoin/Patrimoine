import { beforeEach, describe, expect, it } from 'vitest';
import '../../src/utils.ts';
import { loadClassic } from '../helpers/load-classic.js';
import { parseHTML } from '../helpers/mini-dom.js';

// Écrans « Profil investisseur » et « Règles de base » (js/screens/profile.ts), avec les vrais calculs de js/features/risk-profile.ts.
const RISK = ['RISK_PROFILES', 'RISK_QUESTIONS', 'riskAgeCap', 'riskAnswersError', 'riskProfileResult', 'riskAllocation', 'riskIsSuggested',
  'riskTargetRisky', 'riskCurrentRisky', 'riskPyramid', 'riskRules', 'riskProfileById', 'riskProfileDrift'];
const risk = loadClassic('js/features/risk-profile.ts', { exports: RISK });
const TODAY = '2026-12-11';

let S, d, syn, calls;
const HW = {};
const load = () => loadClassic('js/screens/profile.ts', {
  globals: {
    ...risk, S, _syn: syn, SCREEN_BIND: {}, _dayKey: () => TODAY, esc: s => globalThis.PU.esc(s), masked: v => v.toFixed(0) + ' €',
    analysisNow: () => d, imRead: () => [], wealthProperties: () => [], accShare: () => 1, accPocket: a => (/crypto/i.test(a.type) ? 'Crypto' : 'Bourse'),
    synTargetsDefined: t => !!(t && t.set), renderScreen: id => calls.push(['render', id]), go: id => calls.push(['go', id]), back: () => calls.push(['back']),
    saveData: () => calls.push(['save']), toast: m => calls.push(['toast', m]), openConfirm: (m, cb) => { calls.push(['confirm', m]); cb(); },
    HOME_WATCH: HW,
  },
  exports: ['renderProfile', 'renderBasics', '_rp', '_rpReadStep'],
});
beforeEach(() => {
  S = { user: { name: '' }, targets: {}, privacy: false };
  syn = { edit: false, tgt: false, prefill: null };
  calls = [];
  d = { byAsset: { Cash: 3000, 'ETF / Fonds': 6000, Actions: 3000, Crypto: 1000 }, accs: [
    { type: 'PEA', holdings: [{ name: 'MSCI World', type: 'ETF', valueRef: 6000 }, { name: 'Air Liquide', type: 'Action', valueRef: 3000 }] },
    { type: 'Crypto / Exchange', holdings: [{ name: 'Bitcoin', type: 'Crypto', valueRef: 1000 }] }] };
});
const answered = { birthYear: 1974, horizon: 3, reaction: 2, loss: 2, spending: 2000 };

describe('profil investisseur', () => {
  it('sans profil : présentation, « Commencer », lien vers les règles de base', () => {
    const html = load().renderProfile();
    expect(html).toContain('Quel investisseur êtes-vous ?');
    expect(html).toContain('id="rp-start"');
    expect(html).toContain('id="rp-basics"');
  });
  it('questionnaire : une question par écran, progression, précédent dès la 2e, dernière question facultative', () => {
    const m = load();
    m._rp.step = 0;
    let html = m.renderProfile();
    expect(html).toContain('Question 1 sur 5');
    expect(html).toContain('id="rp-year"');
    expect(html).not.toContain('id="rp-prev"');
    m._rp.step = 2;
    html = m.renderProfile();
    expect(html).toContain('Vos placements perdent 20 %');
    expect((html.match(/class="rp-opt[" ]/g) || []).length).toBe(4);
    expect(html).toContain('id="rp-prev"');
    m._rp.step = 4;
    html = m.renderProfile();
    expect(html).toContain('Combien dépensez-vous par mois');
    expect(html).toContain('id="rp-skip"');
    expect(html).toContain('Voir mon profil');
  });
  it('le brouillon garde les réponses ; une réponse cochée est réaffichée', () => {
    const m = load();
    m._rp.step = 2; m._rp.draft = { birthYear: 1990, horizon: 3, reaction: 1 };
    const html = m.renderProfile();
    expect(html).toMatch(/<label class="rp-opt on">\s*<input type="radio" name="rp-reaction" value="1" checked>/);
  });
  it('lecture d\'une étape : année refusée si implausible, dépenses vides = pas de dépenses', () => {
    const m = load();
    const el = v => ({ querySelector: () => ({ value: v }) });
    m._rp.step = 0; m._rp.draft = {};
    expect(m._rpReadStep(el('2019'))).toMatch(/année de naissance/);
    expect(m._rpReadStep(el('1985'))).toBe('');
    expect(m._rp.draft.birthYear).toBe(1985);
    m._rp.step = 4;
    expect(m._rpReadStep(el(''))).toBe('');
    expect('spending' in m._rp.draft).toBe(false);
    expect(m._rpReadStep(el('-3'))).toMatch(/positif/);
    expect(m._rpReadStep(el('2 500'.replace(' ', '')))).toBe('');
    expect(m._rp.draft.spending).toBe(2500);
  });
  it('résultat : profil ajusté pour l\'âge expliqué, allocation conseillée, choix utiliser / personnaliser, mention', () => {
    const m = load();
    m._rp.step = 5; m._rp.draft = { ...answered };
    const html = m.renderProfile();
    expect(html).toContain('<div class="rp-profile">Équilibré</div>');
    expect(html).toMatch(/Vos réponses donnaient <b>Dynamique<\/b> ; à 52 ans, on garde au plus <b>60 %<\/b>/);
    expect(html).toContain('50 % risqués');
    expect(html).toContain('id="rp-apply"');
    expect(html).toContain('Je préfère la personnaliser');
    expect(html).toContain('pas un conseil en investissement personnalisé');
    expect(html).not.toContain('id="rp-restart"');
  });
  it('profil enregistré : résultat affiché, « Refaire le questionnaire », allocation déjà appliquée reconnue', () => {
    S.user.risk = { ...answered, id: 'equilibre', at: TODAY };
    S.targets = { ...risk.riskAllocation('equilibre'), set: true };
    const html = load().renderProfile();
    expect(html).toContain('id="rp-restart"');
    expect(html).toContain('Allocation cible déjà appliquée ✓');
    S.targets = { ...risk.riskAllocation('equilibre'), ETF: 45, Action: 2, set: true };
    expect(load().renderProfile()).toContain('Votre allocation cible actuelle est personnalisée.');
  });
});

describe('règles de base', () => {
  it('règles vérifiées sur le patrimoine, pyramide, réflexes ; invitation au questionnaire sans profil', () => {
    const html = load().renderBasics();
    expect(html).toContain('Votre patrimoine face aux règles');
    expect(html).toContain('Indiquez vos dépenses du mois');
    expect(html).toMatch(/Ligne la plus lourde : Air Liquide \(30 %\)/);
    expect(html).toContain('Spéculatif : 8 % du patrimoine');
    expect(html).toContain('La pyramide du patrimoine');
    ['Spéculation · 8 %', 'Croissance · 69 %', 'Stabilité · 0 %', 'Sécurité · 23 %'].forEach(t => expect(html).toContain(t));
    expect(html).toContain('id="rp-go-profile"');
    expect(html).toContain('Une épargne de précaution d\'abord');
  });
  it('avec un profil : épargne de précaution comparée aux dépenses du mois', () => {
    S.user.risk = { ...answered, id: 'equilibre', at: TODAY };
    const html = load().renderBasics();
    expect(html).toContain('Épargne de précaution : 1,5 mois de dépenses');
    expect(html).toMatch(/manque environ 3\s000/);
    expect(html).not.toContain('id="rp-go-profile"');
  });
  it('mode discret : montants de la pyramide masqués par masked()', () => {
    const html = load().renderBasics();
    expect(html).toContain('<span class="t-num">1000 €</span>');
  });
});

describe('Accueil : profil à revoir (12/12)', () => {
  it('signalé quand l\'âge a fait baisser le profil enregistré, rien sinon', () => {
    load();
    S.user.risk = { birthYear: 1983, horizon: 3, reaction: 2, loss: 2, id: 'dynamique', at: '2025-06-01' };
    expect(HW.riskProfile()).toEqual([{ level: 'info', go: 'profile', text: 'Profil investisseur à revoir', sub: 'Avec votre âge : Dynamique → Équilibré' }]);
    S.user.risk = { birthYear: 1983, horizon: 3, reaction: 2, loss: 2, id: 'equilibre', at: TODAY };
    expect(HW.riskProfile()).toEqual([]);
    S.user.risk = undefined;
    expect(HW.riskProfile()).toEqual([]);
  });
});

describe('menu Profil : informations personnelles', () => {
  const mount = (extra = {}) => {
    const m = loadClassic('js/screens/profile.ts', {
      globals: { ...extra, refreshMain: () => calls.push(['refresh']), ...risk, S, _syn: syn, SCREEN_BIND: globalThis.__pfBind = {}, _dayKey: () => TODAY, esc: s => globalThis.PU.esc(s), masked: v => v.toFixed(0) + ' €',
        synTargetsDefined: t => !!(t && t.set), renderScreen: id => calls.push(['render', id]), go: id => calls.push(['go', id]), back: () => calls.push(['back']),
        saveData: () => calls.push(['save']), toast: m2 => calls.push(['toast', m2]), openConfirm: () => {}, HOME_WATCH: HW, navLabel: () => 'Profil', backBarHTML: () => '' },
      exports: ['renderProfile', '_rp', 'PROFILE_TAX_RESIDENCES', 'profileCrossBorder'],
    });
    const el = parseHTML(`<div>${m.renderProfile()}</div>`);
    globalThis.__pfBind.profile(el);
    return { m, el };
  };
  it('affiche nom, année de naissance, résidence fiscale et frontalier, puis le profil investisseur', () => {
    S.user = { name: 'Julien', birthYear: 1985, taxResidence: 'FR', workCountry: 'CH' };
    const { el } = mount();
    expect(el.querySelector('#pf-name').getAttribute('value')).toBe('Julien');
    expect(el.querySelector('#pf-year').getAttribute('value')).toBe('1985');
    expect(el.querySelector('#pf-res option[selected]').getAttribute('value')).toBe('FR');
    expect(el.querySelector('#pf-work option[selected]').getAttribute('value')).toBe('CH');
    expect(el.querySelector('#pf-cross').textContent).toBe('Frontalier : résidence fiscale en France, travail en Suisse.');
    expect(el.textContent).toContain('Profil investisseur');
    expect(el.textContent).toContain('Quel investisseur êtes-vous ?');
  });
  it('modifications enregistrées ; l\'année de naissance est reportée dans le profil investisseur', () => {
    S.user = { name: '', risk: { ...answered, id: 'dynamique', at: TODAY } };
    const { el } = mount();
    const res = el.querySelector('#pf-res'); res.value = 'CH'; res.fire('change', { target: res });
    expect(S.user.taxResidence).toBe('CH');
    const y = el.querySelector('#pf-year'); y.value = '1990'; y.fire('change', { target: y });
    expect(S.user.birthYear).toBe(1990);
    expect(S.user.risk.birthYear).toBe(1990);
    y.value = '12'; y.fire('change', { target: y });
    expect(S.user.birthYear).toBe(1990);
    expect(calls).toContainEqual(['toast', 'Indiquez votre année de naissance (4 chiffres)']);
    expect(calls.filter(c => c[0] === 'save').length).toBe(2);
  });
  it('« Commencer » reprend l\'année déjà saisie ; le questionnaire enregistre l\'année dans les informations personnelles', () => {
    S.user = { name: '', birthYear: 1980 };
    const { m, el } = mount();
    el.querySelector('#rp-start').click();
    expect(m._rp.draft.birthYear).toBe(1980);
  });
  it('Préférences : devise d\'affichage EUR / USD / CHF ; un clic change la devise et rafraîchit', () => {
    S.currency = 'EUR';
    const { el } = mount();
    expect(el.querySelectorAll('[data-pf-cur]').map(b => b.getAttribute('data-pf-cur'))).toEqual(['EUR', 'USD', 'CHF']);
    expect(el.querySelector('[data-pf-cur="EUR"]').getAttribute('class')).toContain(' on');
    el.querySelector('[data-pf-cur="CHF"]').click();
    expect(S.currency).toBe('CHF');
    expect(calls).toContainEqual(['refresh']);
    expect(calls).toContainEqual(['toast', 'Devise : CHF']);
  });
  it('Préférences : passe par la fonction des Réglages quand elle existe', () => {
    S.currency = 'EUR';
    const got = [];
    globalThis.appCurrencySet = c => got.push(c);
    try { const { el } = mount(); el.querySelector('[data-pf-cur="USD"]').click(); el.querySelector('[data-pf-cur="EUR"]').click(); }
    finally { delete globalThis.appCurrencySet; }
    expect(got).toEqual(['USD']);   // même devise : rien
    expect(S.currency).toBe('EUR');
  });
});

describe('menu Profil : frontalier déduit des deux pays', () => {
  it('résidence et travail dans le même pays : pas frontalier ; pays différents : frontalier ; « Autre pays » ou inconnu : non', () => {
    const m = loadClassic('js/screens/profile.ts', { globals: { ...risk, S, _syn: syn, SCREEN_BIND: {}, _dayKey: () => TODAY, esc: s => String(s), masked: v => String(v), HOME_WATCH: HW }, exports: ['profileCrossBorder'] });
    expect(m.profileCrossBorder({ taxResidence: 'CH', workCountry: 'CH' })).toBe(false);
    expect(m.profileCrossBorder({ taxResidence: 'FR', workCountry: 'CH' })).toBe(true);
    expect(m.profileCrossBorder({ taxResidence: 'FR', workCountry: 'OTHER' })).toBe(false);
    expect(m.profileCrossBorder({ taxResidence: 'FR' })).toBe(false);
  });
  it('changer le pays de travail met à jour la mention sans redessiner', () => {
    S.user = { name: '', taxResidence: 'CH' };
    const m = loadClassic('js/screens/profile.ts', {
      globals: { ...risk, S, _syn: syn, SCREEN_BIND: globalThis.__pfBind2 = {}, _dayKey: () => TODAY, esc: s => String(s), masked: v => String(v), synTargetsDefined: () => false,
        renderScreen: () => {}, go: () => {}, back: () => {}, saveData: () => {}, toast: () => {}, openConfirm: () => {}, HOME_WATCH: HW, navLabel: () => 'Profil', backBarHTML: () => '' },
      exports: ['renderProfile'] });
    const el = parseHTML(`<div>${m.renderProfile()}</div>`);
    globalThis.__pfBind2.profile(el);
    expect(el.querySelector('#pf-cross').getAttribute('hidden')).not.toBeNull();
    const res = el.querySelector('#pf-res'); res.value = 'FR'; res.fire('change', { target: res });
    const w = el.querySelector('#pf-work'); w.value = 'CH'; w.fire('change', { target: w });
    expect(S.user.workCountry).toBe('CH');
    expect(el.querySelector('#pf-cross').hidden).toBe(false);
    expect(el.querySelector('#pf-cross').textContent).toContain('Frontalier');
  });
});
