import { describe, it, expect } from 'vitest';
import '../../src/utils.ts';
import { loadClassic } from '../helpers/load-classic.js';

const F = loadClassic('js/features/fire.ts', { exports: ['FIRE_RATES', 'firePlan', 'fireRead', 'fireSave', 'fireInput'] });
// La vraie projection de la Synthèse (js/features/dca-calc.ts)
const D = loadClassic('js/features/dca-calc.ts', { exports: ['dcaProjectionBase', 'dcaProjectionSettings', 'dcaCapitalProjection', 'DCA_RETURN_MIN'] });
const store = init => ({ getItem: k => (k in init ? init[k] : null), setItem() {} });
// Comptes : 200 000 € dont 20 000 € de liquidités
const ACCOUNTS = [{ id: 'a', value: 200000, holdings: [] }];
const make = (init, { user = { name: '' }, monthly = 0, privacy = false, projection, accounts = ACCOUNTS, cash = 20000 } = {}) => loadClassic('js/screens/fire.ts', {
  globals: { ...F, ...D, S: { isDemo: false, user, privacy, accounts, dca: { programs: [], projection } }, localStorage: store(init),
    masked: v => (privacy ? '●●●' : `${Math.round(v)} €`), esc: s => globalThis.PU.esc(s), _dayKey: () => '2026-12-11',
    dcaMonthlyTotal: () => monthly, accCash: () => cash },
  exports: ['synFireHTML'],
});
const W = { wealth: { financial: 200000 } };
const norm = h => h.replace(/[\u202f\u00a0]/g, ' ');

describe('section « Indépendance financière » reliée à la projection (12/12)', () => {
  it('sans dépenses : invitation à les saisir', () => {
    expect(make({}).synFireHTML(W)).toContain('Renseignez vos dépenses du mois');
  });
  it('dépenses du profil investisseur reprises tant qu aucune n est saisie ici', () => {
    const h = norm(make({}, { user: { name: '', risk: { spending: 2000 } } }).synFireHTML({ wealth: { financial: 0 } }));
    expect(h).toContain('600 000 € visés');
    expect(h).toContain('vos placements paieraient déjà 667 € par mois');   // départ = patrimoine de la projection (200 000 €)
  });
  it('date d arrivée lue dans la projection : même départ, même investissement programmé, mêmes rendements', () => {
    const h = norm(make({ 'patrimoine-fire-real': '{"spending":4000,"rate":4}' }, { monthly: 1500, projection: { rl: 2, rr: 7 } }).synFireHTML(W));
    expect(h).toContain('1 200 000 € visés, soit 16 % aujourd\'hui');
    expect(h).toContain('Patrimoine financier aujourd\'hui');
    expect(h).toContain('D\'après votre projection');
    expect(h).toContain('votre investissement programmé (1500 € par mois)');
    expect(h).toContain('autres actifs 7 % par an, liquidités 2 %');
    expect(h).toContain('Prudent (4 %)');
    expect(h).toContain('Optimiste (10 %)');
    // central : 180 000 € à 7 % + 1 500 €/mois, 20 000 € à 2 % → 1,2 M€ en 2046 (vérifié avec dcaCapitalProjection)
    const year = +h.match(/atteint vers (\d{4}) d'après la projection/)[1];
    const m = (year - 2026) * 12;
    const v = (mm) => D.dcaCapitalProjection(20000, 0, 2, mm).value + D.dcaCapitalProjection(180000, 1500, 7, mm).value;
    expect(v(m + 12)).toBeGreaterThanOrEqual(1200000);
    expect(v(Math.max(0, m - 12))).toBeLessThan(1200000);
    expect(h).toContain('js-fire-dca');
    expect(h).not.toContain('À 2 % par an');     // plus de rendements propres à la section
  });
  it('bouton « i » : impôts et inflation non comptés, expliqués à la demande, sans paramètre en plus (12/12)', () => {
    const h = norm(make({ 'patrimoine-fire-real': '{"spending":4000}' }, { monthly: 1500 }).synFireHTML(W));
    expect(h).toContain('id="js-fire-info"');
    expect(h).toContain('aria-expanded="false"');
    expect(h).toMatch(/id="js-fire-info-txt"[^>]*display:none/);
    expect(h).toContain('<b>Impôts</b> : non comptés, ils dépendent de la situation de chacun');
    expect(h).toContain('rendements nets d\'inflation');
    expect(h).not.toContain('la date prudente est le repère le plus sûr');
    expect(h).not.toContain('inflation"');   // aucun champ d'inflation
    // capital déjà atteint : l'explication reste accessible
    expect(norm(make({ 'patrimoine-fire-real': '{"spending":500}' }).synFireHTML(W))).toContain('Ce que le calcul ne compte pas');
  });
  it('investir davantage avance la date', () => {
    const y = mo => +norm(make({ 'patrimoine-fire-real': '{"spending":4000}' }, { monthly: mo, projection: { rl: 2, rr: 7 } }).synFireHTML(W)).match(/atteint vers (\d{4})/)[1];
    expect(y(3000)).toBeLessThan(y(500));
  });
  it('aucun investissement programmé : la projection sans versements, lien pour en créer un', () => {
    const h = make({ 'patrimoine-fire-real': '{"spending":3000,"rate":4}' }).synFireHTML(W);
    expect(h).toContain('aucun investissement programmé');
    expect(h).toContain('créer un investissement programmé');
  });
  it('capital atteint', () => {
    expect(norm(make({ 'patrimoine-fire-real': '{"spending":500,"rate":4}' }).synFireHTML(W))).toContain('Capital visé atteint : 200 000 € pour 150 000 € visés');
  });
  it('projection indisponible : pas de date, le reste s affiche', () => {
    const h = norm(make({ 'patrimoine-fire-real': '{"spending":3000}' }, { cash: NaN }).synFireHTML(W));
    expect(h).toContain('900 000 € visés');
    expect(h).not.toContain('D\'après votre projection');
  });
  it('mode discret : aucun montant en clair', () => {
    const h = norm(make({ 'patrimoine-fire-real': '{"spending":3000}' }, { privacy: true, monthly: 500 }).synFireHTML(W));
    expect(h).not.toMatch(/\d{3} \d{3} €/);
    expect(h).toContain('●●● visés, soit 22 %');
  });
});
