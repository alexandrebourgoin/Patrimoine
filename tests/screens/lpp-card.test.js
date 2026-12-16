import { describe, it, expect } from 'vitest';
import '../../src/utils.ts';
import { loadClassic } from '../helpers/load-classic.js';

const L = loadClassic('js/features/lpp.ts', { exports: ['LPP_TYPE', 'LPP_BUYIN_LOCK_YEARS', 'isLppAccount', 'lppCertificateInput', 'lppSummary', 'lppCertificateStale'] });
const g = {
  ...L,
  S: { privacy: false },
  esc: s => globalThis.PU.esc(s),
  fmtDate: s => globalThis.PU.fmtDate(s),
  maskedNative: (v, c) => `${Math.round(v)} ${c}`,
  _dayKey: () => '2026-12-11',
  savingsBalanceAt: () => 70000,
};
const C = loadClassic('js/screens/lpp.ts', { globals: g, exports: ['lppCardHTML'] });
const acc = (o = {}) => ({ id: 'l1', type: L.LPP_TYPE, currency: 'CHF', value: 70000, holdings: [], ...o });

describe('carte « Certificat de prévoyance »', () => {
  it('absente sur un autre type de compte', () => {
    expect(C.lppCardHTML({ id: 'x', type: 'Livret A' })).toBe('');
  });
  it('sans certificat : invitation à le saisir', () => {
    const h = C.lppCardHTML(acc());
    expect(h).toContain('Certificat de prévoyance');
    expect(h).toContain('Saisir le certificat');
  });
  it('avec certificat : chiffres, rente mensuelle, écart avec le solde, délai de 3 ans après un rachat', () => {
    const h = C.lppCardHTML(acc({ lpp: { date: '2026-01-01', avoir: 82000, capital: 410000, pension: 24000, buyIn: 85000 } }));
    expect(h).toContain('410000 CHF');
    expect(h).toContain('soit 2000 CHF par mois');
    expect(h).toContain('inférieur de 12000 CHF');
    expect(h).toContain(`pendant ${L.LPP_BUYIN_LOCK_YEARS} ans`);
    expect(h).not.toContain('15 mois');
  });
  it('certificat de plus de 15 mois : signalé', () => {
    expect(C.lppCardHTML(acc({ lpp: { date: '2025-06-30', capital: 1 } }))).toContain('plus de 15 mois');
  });
});

describe('carte « Certificat de prévoyance » : confirmations (16/12/2026)', () => {
  // Faux écran : chaque bouton et champ garde ses écouteurs pour être déclenché
  const setup = () => {
    const calls = { confirm: null, render: 0, saved: 0, toasts: [] };
    const node = () => ({ l: {}, addEventListener(t, fn) { (this.l[t] ??= []).push(fn); }, fire(t) { (this.l[t] || []).forEach(f => f()); } });
    const nodes = { '#js-lpp-cancel': node(), '#js-lpp-del': node(), '#js-lpp-edit': node(), '#js-lpp-save': node() };
    const inputs = [node(), node()];
    const el = { querySelector: s => nodes[s] || null, querySelectorAll: s => (s === 'input[id^="js-lpp-"]' ? inputs : []) };
    const B = loadClassic('js/screens/lpp.ts', {
      globals: { ...g, renderScreen: () => { calls.render++; }, saveAccounts: () => { calls.saved++; return true; }, toast: m => calls.toasts.push(m),
        openConfirm: (msg, fn, ok) => { calls.confirm = { msg, fn, ok }; } },
      exports: ['bindLppCard'],
    });
    return { B, el, nodes, inputs, calls };
  };
  it('« Effacer » demande confirmation avant de supprimer le certificat', () => {
    const t = setup(), a = acc({ lpp: { date: '2026-01-01', avoir: 82000 } });
    t.B.bindLppCard(t.el, a);
    t.nodes['#js-lpp-del'].fire('click');
    expect(a.lpp).toBeDefined();
    expect(t.calls.confirm.msg).toBe(`Effacer le certificat du ${globalThis.PU.fmtDate('2026-01-01')} ? L'avoir, le capital, la rente et le rachat saisis seront supprimés.`);
    t.calls.confirm.fn();
    expect(a.lpp).toBeUndefined();
    expect(t.calls.toasts).toEqual(['Certificat effacé']);
  });
  it('« Annuler » sans saisie : sort sans question ; après une saisie : demande confirmation', () => {
    let t = setup(); t.B.bindLppCard(t.el, acc());
    t.nodes['#js-lpp-cancel'].fire('click');
    expect(t.calls.confirm).toBe(null); expect(t.calls.render).toBe(1);
    t = setup(); t.B.bindLppCard(t.el, acc());
    t.inputs[0].fire('input');
    t.nodes['#js-lpp-cancel'].fire('click');
    expect(t.calls.render).toBe(0);
    expect(t.calls.confirm.msg).toBe('Vous avez commencé une saisie. Abandonner sans enregistrer ?');
    t.calls.confirm.fn();
    expect(t.calls.render).toBe(1);
  });
});
