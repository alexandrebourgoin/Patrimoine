import { beforeEach, describe, expect, it, vi } from 'vitest';
import '../../src/utils.ts';
import { loadClassic, fakeDocument } from '../helpers/load-classic.js';
import { El } from '../helpers/mini-dom.js';

// Règles des livrets (vrais modules) : plafond de versements, intérêts
const accPerf = loadClassic('js/features/account-perf.ts', { globals: { PU: globalThis.PU }, exports: ['accFlows'] });
const taxEnv = loadClassic('js/features/tax-envelope.ts', { globals: { ...accPerf }, exports: ['TAX_ENVELOPES', 'envelopeDepositRoom', 'envelopeDepositError'] });
const SAV = loadClassic('js/features/savings.ts', { globals: { ...taxEnv, ...accPerf }, exports: ['isSavingsAccount', 'savingsCeiling', 'savingsSummary', 'savingsDepositError', 'savingsRoomAt'] });

function makeDom() {
  const els = {}, handlers = {}, base = fakeDocument();
  const get = id => (els[id] ??= { id, value: '', innerHTML: '', textContent: '', classList: { on: new Set(), add(c) { this.on.add(c); }, remove(c) { this.on.delete(c); }, toggle(c, f) { f ? this.on.add(c) : this.on.delete(c); } }, focus() {}, querySelectorAll: () => [], addEventListener(t, f) { (handlers[id] ??= {})[t] = f; } });
  // Boutons Apport / Retrait / Intérêts : écouteurs attachés au chargement du module
  const btns = ['DEP', 'WIT', 'INT'].map(t => ({ dataset: { cftype: t }, classList: { add() {}, remove() {}, toggle() {} }, addEventListener(e, f) { this.click = f; } }));
  return { els, handlers, btns, document: { ...base, getElementById: get, querySelectorAll: sel => (sel === '[data-cftype]' ? btns : []) } };
}

describe('Apports / retraits : devise par mouvement', () => {
  let S, dom, toasts, api, acc, confirmation, dgClean;
  beforeEach(() => {
    acc = { id: 'a1', currency: 'EUR', cashflows: [], holdings: [], value: 0 };
    S = { currency: 'EUR', accounts: [acc] };
    dom = makeDom(); toasts = []; dgClean = vi.fn();
    for (const id of ['cf-modal-sheet', 'cf-modal-bg']) dom.document.getElementById(id).style = {};
    api = loadClassic('js/modals/cashflow.ts', {
      globals: {
        S, document: dom.document, PU: globalThis.PU, FX_RATES: { EUR: 1, USD: 1.08, GBP: 1.16 }, _dayKey: () => '2026-11-24', esc: s => String(s), fmtDate: d => d,
        maskedNative: (v, c) => `${v} ${c}`, fmtNative: (v, c) => `${v} ${c}`, toast: m => toasts.push(m), accTotal: () => 42, renderScreen() {}, refreshMain() {}, registerModal() {},
        ...SAV, ...taxEnv, toRefCcy: v => v, masked: v => String(v), envConvEur: v => v, maskedEur: v => String(v),
        dgClean, openConfirm(message, confirm, label, cancel) { confirmation = { message, confirm, label, cancel }; },
      },
      exports: ['openCfModal', 'renderCfList', 'cfEdit'],
    });
  });
  const submit = ({ amount = '100', ccy, date = '2026-11-01' } = {}) => {
    api.openCfModal('a1');
    dom.els['cf-amount'].value = amount; dom.els['cf-date'].value = date; dom.els['cf-note'].value = '';
    if (ccy) dom.els['cf-ccy'].value = ccy;
    dom.handlers['cf-submit'].click();
  };

  it('le sélecteur propose la devise du compte en premier puis les devises connues, présélectionne celle du compte', () => {
    acc.currency = 'USD';
    api.openCfModal('a1');
    expect(dom.els['cf-ccy'].value).toBe('USD');
    expect(dom.els['cf-ccy'].innerHTML.indexOf('>USD<')).toBeLessThan(dom.els['cf-ccy'].innerHTML.indexOf('>EUR<'));
    expect(dom.els['cf-ccy'].innerHTML).toContain('>GBP<');
  });
  it('un apport enregistre sa devise', () => {
    submit({ ccy: 'USD' });
    expect(acc.cashflows[0]).toMatchObject({ type: 'DEP', amount: 100, ccy: 'USD', date: '2026-11-01' });
    expect(acc.value).toBe(42);
    expect(toasts.at(-1)).toBe('Apport enregistré ✓');
  });
  it('par défaut, la devise du compte', () => {
    submit();
    expect(acc.cashflows[0].ccy).toBe('EUR');
  });
  it('un montant vide ou nul est refusé', () => {
    submit({ amount: '' });
    expect(acc.cashflows).toEqual([]);
    expect(toasts.at(-1)).toBe('Montant requis');
  });
  it('les mouvements sont triés par date', () => {
    submit({ date: '2026-11-10' }); submit({ date: '2026-11-01' });
    expect(acc.cashflows.map(c => c.date)).toEqual(['2026-11-01', '2026-11-10']);
  });
  it('la liste affiche chaque montant dans SA devise, et la devise du compte pour un apport ancien (sans devise)', () => {
    acc.cashflows = [{ id: 'x', date: '2026-01-01', type: 'DEP', amount: 50, ccy: 'USD' }, { id: 'y', date: '2026-01-02', type: 'WIT', amount: 20 }];
    api.openCfModal('a1');
    const html = dom.els['cf-list'].innerHTML;
    expect(html).toContain('+50 USD');
    expect(html).toContain('−20 EUR');
  });

  describe('livret : versement, retrait, intérêts et plafond', () => {
    beforeEach(() => { acc.type = 'LDDS'; acc.cashflows = [{ id: 'x', date: '2026-01-01', type: 'DEP', amount: 11000, ccy: 'EUR' }]; });
    it('ouverture : titre, bouton « Intérêts » visible, place restante sous le plafond', () => {
      api.openCfModal('a1');
      expect(dom.els['cf-title'].textContent).toBe('Versement / Retrait / Intérêts');
      expect(dom.els['cf-int-btn'].classList.on.has('hidden')).toBe(false);
      expect(dom.els['cf-cap'].textContent).toMatch(/^Plafond 12000 · encore 1000 à verser au \d\d\/\d\d\/\d{4} \(solde, intérêts compris\)\.$/);
    });
    it('un versement au-delà du plafond est refusé, sans rien enregistrer', () => {
      submit({ amount: '1500' });
      expect(acc.cashflows).toHaveLength(1);
      expect(toasts.at(-1)).toMatch(/^Plafond LDDS \(12.000 €\) : au .*, il reste 1.000 € à verser/);
      submit({ amount: '1000' });
      expect(acc.cashflows).toHaveLength(2);
      expect(toasts.at(-1)).toBe('Versement enregistré ✓');
    });
    it('les intérêts peuvent dépasser le plafond', () => {
      acc.cashflows[0].amount = 12000;
      api.openCfModal('a1');
      dom.btns[2].click();
      dom.els['cf-amount'].value = '204'; dom.els['cf-date'].value = '2026-12-31'; dom.els['cf-note'].value = '';
      dom.handlers['cf-submit'].click();
      expect(acc.cashflows.at(-1)).toMatchObject({ type: 'INT', amount: 204 });
      expect(toasts.at(-1)).toBe('Intérêts enregistrés ✓');
    });
  });
  it('compte-titres : pas de bouton « Intérêts », pas de plafond', () => {
    api.openCfModal('a1');
    expect(dom.els['cf-title'].textContent).toBe('Apport / Retrait');
    expect(dom.els['cf-int-btn'].classList.on.has('hidden')).toBe(true);
    expect(dom.els['cf-cap'].classList.on.has('hidden')).toBe(true);
  });
  it('modifier un mouvement : le formulaire se remplit, l\'enregistrement le REMPLACE (même identifiant, aucun doublon)', () => {
    acc.cashflows = [{ id: 'c1', date: '2024-03-04', type: 'DEP', amount: 15000, ccy: 'EUR', note: 'Ouverture' }];
    api.openCfModal('a1', acc.cashflows[0]);
    expect(dom.els['cf-amount'].value).toBe('15000');
    expect(dom.els['cf-date'].value).toBe('2024-03-04');
    expect(dom.els['cf-note'].value).toBe('Ouverture');
    expect(dom.els['cf-submit'].textContent).toBe('Enregistrer la modification');
    dom.els['cf-amount'].value = '14000'; dom.els['cf-date'].value = '2024-03-01';
    dom.handlers['cf-submit'].click();
    expect(acc.cashflows).toEqual([{ id: 'c1', date: '2024-03-01', type: 'DEP', amount: 14000, ccy: 'EUR', note: 'Ouverture' }]);
    expect(toasts.at(-1)).toBe('Mouvement modifié ✓');
  });
  it.each([{}, { id: 0 }])('édite uniquement la ligne ancienne sélectionnée (%j)', identity => {
    const one = { ...identity, type: 'WIT', amount: 20, date: '2024-02-01', ccy: 'EUR' };
    const two = { ...one, amount: 30 };
    acc.cashflows = [one, two];
    api.openCfModal('a1', two);
    dom.els['cf-amount'].value = '45';
    dom.handlers['cf-submit'].click();
    expect(acc.cashflows.map(c => c.amount)).toEqual([20, 45]);
    api.openCfModal('a1', two);
    expect(toasts.at(-1)).toBe('Mouvement introuvable');
  });
  it('modifier un retrait en apport (type), devise d\'origine gardée', () => {
    acc.cashflows = [{ id: 'c2', date: '2025-01-10', type: 'WIT', amount: 300, ccy: 'USD' }];
    api.openCfModal('a1'); api.cfEdit(acc.cashflows[0]);
    expect(dom.els['cf-ccy'].value).toBe('USD');
    dom.btns[0].click();   // Apport
    dom.handlers['cf-submit'].click();
    expect(acc.cashflows[0]).toMatchObject({ id: 'c2', type: 'DEP', amount: 300, ccy: 'USD' });
  });
  it('édite puis supprimez la ligne touchée dans la liste triée, même sans identifiant', () => {
    const older = { type: 'WIT', date: '2024-01-01', amount: 10 };
    acc.cashflows = [older, { type: 'WIT', date: '2024-02-01', amount: 20 }];
    const list = dom.els['cf-list'] = new El('div');
    api.openCfModal('a1');
    list.querySelector('[data-cfedit]').click();
    expect(dom.els['cf-amount'].value).toBe('20');
    list.querySelector('[data-cfdel]').click();
    expect(confirmation.message).toContain('Retrait · 20 EUR · 2024-02-01');
    expect(acc.cashflows).toHaveLength(2);
    expect(dom.els['cf-modal-sheet'].style.visibility).toBe('hidden');
    confirmation.cancel();
    expect(dom.els['cf-modal-sheet'].style.visibility).toBe('');
    expect(dom.els['cf-amount'].value).toBe('20');
    expect(acc.cashflows).toHaveLength(2);
    S.privacy = true;
    list.querySelector('[data-cfdel]').click();
    expect(confirmation.message).toBe('Supprimer ce mouvement ? Retrait · ● ● ● · 2024-02-01');
    confirmation.confirm();
    expect(acc.cashflows).toEqual([older]);
    expect(dgClean).toHaveBeenCalledWith(dom.els['cf-modal-sheet']);
    expect(dom.els['cf-submit'].textContent).toBe('Enregistrer');
  });
  it('actualisez le plafond du livret en conservant le brouillon sur une autre ligne', () => {
    acc.type = 'LDDS';
    const first = { type: 'DEP', date: '2026-01-01', amount: 20 };
    const other = { type: 'DEP', date: '2026-02-01', amount: 50 };
    acc.cashflows = [first, other];
    const list = dom.els['cf-list'] = new El('div');
    api.openCfModal('a1', other);
    dom.els['cf-amount'].value = '60';
    list.querySelectorAll('[data-cfdel]')[1].click();
    confirmation.confirm();
    expect(acc.cashflows).toEqual([other]);
    expect(dom.els['cf-cap'].textContent).toContain('encore 11950');
    expect(dom.els['cf-amount'].value).toBe('60');
    expect(dgClean).not.toHaveBeenCalled();
  });
  it('ne supprimez pas un mouvement qui a remplacé la ligne pendant la confirmation', () => {
    const original = { type: 'DEP', date: '2026-01-01', amount: 20 };
    acc.cashflows = [original];
    const list = dom.els['cf-list'] = new El('div');
    api.openCfModal('a1');
    list.querySelector('[data-cfdel]').click();
    const replacement = { ...original };
    acc.cashflows = [replacement];
    confirmation.confirm();
    expect(acc.cashflows[0]).toBe(replacement);
    expect(toasts.at(-1)).toBe('Mouvement introuvable');
    expect(dom.els['cf-modal-sheet'].style.visibility).toBe('');
  });
  it('« Annuler la modification » et la réouverture repartent sur un nouveau mouvement', () => {
    acc.cashflows = [{ id: 'c1', date: '2024-03-04', type: 'DEP', amount: 15000, ccy: 'EUR' }];
    api.openCfModal('a1'); api.cfEdit(acc.cashflows[0]);
    dom.handlers['cf-edit-cancel'].click();
    expect(dom.els['cf-amount'].value).toBe('');
    expect(dom.els['cf-submit'].textContent).toBe('Enregistrer');
    api.cfEdit(acc.cashflows[0]); api.openCfModal('a1');
    dom.els['cf-amount'].value = '50'; dom.els['cf-date'].value = '2026-11-01';
    dom.handlers['cf-submit'].click();
    expect(acc.cashflows).toHaveLength(2);
  });
});
