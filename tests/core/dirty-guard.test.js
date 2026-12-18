import { describe, expect, it, vi } from 'vitest';
import { loadClassic } from '../helpers/load-classic.js';

// Saisie en cours (js/core/dirty-guard.ts) : une fenêtre modifiée demande confirmation avant de se fermer.
function el(id, cls = [], show = false) {
  const on = new Set(cls.concat(show ? ['show'] : []));
  return { id, dataset: {}, style: {}, textContent: id === 'confirm-cancel' ? 'Annuler' : '',
    classList: { contains: c => on.has(c), add: c => on.add(c), remove: c => on.delete(c) },
    matches: sel => sel.split(',').some(s => s.startsWith('.') && on.has(s.slice(1))),
    closest(sel) { return this.matches(sel) ? this : null; } };
}
function setup({ confirmOpen = false } = {}) {
  const sheet = el('cf-modal-sheet', ['add-modal-sheet'], true), bg = el('cf-modal-bg', ['add-modal-bg'], true);
  const other = el('changelog-modal-sheet', ['add-modal-sheet'], true);
  const conf = el('confirm-sheet', ['confirm-sheet'], confirmOpen), cancel = el('confirm-cancel');
  const byId = { 'confirm-sheet': conf, 'confirm-cancel': cancel };
  const calls = { confirm: null, closeConfirm: 0 };
  const document = {
    getElementById: id => byId[id] || null,
    querySelectorAll: sel => (sel.includes('add-modal-sheet') ? [other, sheet] : sel.includes('add-modal-bg') ? [bg] : []),
  };
  const api = loadClassic('js/core/dirty-guard.ts', {
    globals: { document, window: undefined, MutationObserver: undefined,
      openConfirm: (msg, ok, label, cancel) => { calls.confirm = { msg, ok, label, cancel, cancelText: byId['confirm-cancel'].textContent }; },
      closeConfirm: () => { calls.closeConfirm++; } },
    exports: ['dirtyGuard', 'dgMark', 'dgDirtySheet', 'dgClean', 'DG_CLOSE'],
  });
  return { api, sheet, bg, other, cancel, calls };
}

describe('saisie en cours', () => {
  it('fenêtre intacte : rien à confirmer, la fermeture se fait', () => {
    const t = setup(); const proceed = vi.fn();
    expect(t.api.dirtyGuard(proceed)).toBe(false);
    expect(t.calls.confirm).toBeNull();
  });
  it('fenêtre modifiée : confirmation (fenêtre et fond masqués, bouton « Continuer la saisie »)', () => {
    const t = setup(); const proceed = vi.fn();
    t.api.dgMark(t.sheet);
    expect(t.api.dgDirtySheet()).toBe(t.sheet);
    expect(t.api.dirtyGuard(proceed)).toBe(true);
    expect(t.calls.confirm.msg).toBe('Vous avez commencé une saisie dans cette fenêtre. Abandonner sans enregistrer ?');
    expect(t.calls.confirm.label).toBe('Abandonner');
    expect(t.calls.confirm.cancelText).toBe('Continuer la saisie');
    expect(t.sheet.style.visibility).toBe('hidden'); expect(t.bg.style.visibility).toBe('hidden');
    expect(proceed).not.toHaveBeenCalled();
  });
  it('« Continuer la saisie » : la fenêtre revient, toujours modifiée ; « Abandonner » : fermez et la remet intacte', () => {
    const t = setup(); const proceed = vi.fn();
    t.api.dgMark(t.sheet); t.api.dirtyGuard(proceed);
    t.calls.confirm.cancel();
    expect(t.sheet.style.visibility).toBe(''); expect(t.cancel.textContent).toBe('Annuler');
    expect(t.api.dgDirtySheet()).toBe(t.sheet);
    t.api.dirtyGuard(proceed); t.calls.confirm.ok();
    expect(proceed).toHaveBeenCalledTimes(1);
    expect(t.api.dgDirtySheet()).toBeNull();
    expect(t.cancel.textContent).toBe('Annuler');
  });
  it('les boutons « Retour » / « Annuler » qui ferment une fenêtre passent aussi par la confirmation (16/12/2026)', () => {
    const t = setup();
    expect(t.api.DG_CLOSE.split(',')).toEqual(expect.arrayContaining(['[id$="-close"]', '.oa-x', '#oa-exec-cancel', '#csv-cancel-btn']));
  });
  it('fenêtres en lecture seule (nouveautés…) jamais marquées', () => {
    const t = setup();
    t.api.dgMark(t.other);
    expect(t.api.dgDirtySheet()).toBeNull();
  });
  it('simulateur de remboursement anticipé : des champs mais rien à enregistrer, jamais de confirmation', () => {
    const t = setup(); const proceed = vi.fn();
    t.other.id = 'er-sheet';   // même fenêtre ouverte que « other », sous l'identifiant du simulateur
    t.api.dgMark(t.other);
    expect(t.api.dgDirtySheet()).toBeNull();
    expect(t.api.dirtyGuard(proceed)).toBe(false);
    expect(t.calls.confirm).toBeNull();
  });
  it('retour / Échap pendant la confirmation : fermez seulement la confirmation', () => {
    const t = setup({ confirmOpen: true }); const proceed = vi.fn();
    t.api.dgMark(t.sheet);
    expect(t.api.dirtyGuard(proceed)).toBe(true);
    expect(t.calls.closeConfirm).toBe(1);
    expect(proceed).not.toHaveBeenCalled();
  });
});
