import { describe, it, expect } from 'vitest';
import { loadClassic } from '../helpers/load-classic.js';

// Langue de l'application (js/core/i18n.ts) : traduction du texte affiché d'après le dictionnaire (js/data/i18n-en.ts).
const dict = loadClassic('js/data/i18n-en.ts', { exports: ['I18N_EN'] }).I18N_EN;
const store = {};
const ls = { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); } };
const I = loadClassic('js/core/i18n.ts', { globals: { localStorage: ls, I18N_EN: dict }, exports: ['i18nBuild', 'i18nTranslate', 'appLangRead', 'APP_LANG', 'tr', 'i18nLocale', '_i18nTypo'] });
const T = I.i18nBuild(dict);
const tx = s => I.i18nTranslate(T, s);

describe('langue', () => {
  it('français par défaut : rien n\'est traduit ni reformaté', () => {
    expect(I.APP_LANG).toBe('fr');
    expect(I.tr('Ajouter un compte')).toBe('Ajouter un compte');
    expect(I.i18nLocale('fr-FR')).toBe('fr-FR');
    store['patrimoine-lang'] = 'en'; expect(I.appLangRead()).toBe('en');
    store['patrimoine-lang'] = 'xx'; expect(I.appLangRead()).toBe('fr');
  });
  it('texte exact, espaces conservés autour', () => {
    expect(tx('Ajouter un compte')).toBe('Add an account');
    expect(tx('  Réglages ')).toBe('  Settings ');
    expect(tx('Ethereum &amp; tous les réseaux EVM')).toBe('Ethereum & all EVM networks');
  });
  it('parties variables, pluriels et ordre des parties', () => {
    expect(tx('3 comptes')).toBe('3 accounts');
    expect(tx('1 compte')).toBe('1 account');
    expect(tx('5 ans le 10 Jan 2027 · encore 26 j')).toBe('5 years on 10 Jan 2027 · 26 d to go');
    expect(tx('Voir les 18 mouvements')).toBe('See all 18 movements');
    expect(tx('2 titres à vérifier (règles du compte) : AIR, MC. Ils sont importés quand même et signalés dans « À surveiller » : corrigez ensuite leur type ou leur pays.'))
      .toBe('2 security(ies) to check (account rules): AIR, MC. They are imported anyway and flagged under “To watch”: then correct their type or country.');
  });
  it('une partie variable collée à un mot n\'avale pas la suite du mot', () => {
    expect(tx('Versement annuel')).toBe('Annual payment');
    expect(tx('01 Mar 2023 · Versement annuel')).toBe('01 Mar 2023 · Annual payment');
  });
  it('textes composés : « · », flèche de tri, libellé suivi d\'un nombre', () => {
    expect(tx('Assurance-Vie · Action')).toBe('Life insurance · Stock');
    expect(tx('Valeur ↓')).toBe('Value ↓');
    expect(tx('Pyramide du patrimoine : Spéculation 0 %, Croissance 50 %')).toBe('Wealth pyramid: Speculation 0 %, Growth 50 %');
  });
  it('un texte déjà anglais, un nombre ou une donnée inconnue restent tels quels', () => {
    expect(tx('Add an account')).toBe('Add an account');
    expect(tx('€1,234.50')).toBe('€1,234.50');
    expect(tx('Mon compte joint chez Zorglub')).toBe('Mon compte joint chez Zorglub');
  });
  it('typographie anglaise : pas d\'espace avant les deux-points, point décimal des pourcentages', () => {
    expect(I._i18nTypo('Gain : +2,72 %')).toBe('Gain: +2.72 %');
  });
  it('dictionnaire : chaque traduction reprend des parties qui existent', () => {
    const bad = Object.entries(dict).filter(([fr, en]) => {
      const n = (fr.match(/\{\}/g) || []).length;
      const used = [...en.matchAll(/\{(\d*)\}/g)].map((m, i) => (m[1] === '' ? i : +m[1]));
      return used.some(i => i >= n) || /\{\}/.test(fr) && !/\{\d*\}/.test(en);
    }).map(([fr]) => fr);
    expect(bad).toEqual([]);
  });
});
