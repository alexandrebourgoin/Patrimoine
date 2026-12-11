import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadClassic } from '../helpers/load-classic.js';

// Document minimal : assez pour créer, empiler et retirer la couche de confettis.
function makeDom() {
  const byId = new Map();
  const mk = tag => {
    const el = { tag, style: {}, children: [], attrs: {}, animations: [], removed: false,
      setAttribute(k, v) { this.attrs[k] = v; },
      appendChild(c) { this.children.push(c); return c; },
      animate(frames, opts) { this.animations.push({ frames, opts }); },
      remove() { this.removed = true; if (byId.get(this.id) === this) byId.delete(this.id); } };
    return el;
  };
  const body = mk('body');
  body.appendChild = c => { body.children.push(c); if (c.id) byId.set(c.id, c); return c; };
  return { createElement: mk, getElementById: id => byId.get(id) ?? null, body };
}

function load({ S = {}, net = 0, reduced = false, height = 600 } = {}) {
  const document = makeDom();
  const calls = { toast: [], haptic: [], saved: 0 };
  const state = { isDemo: false, currency: 'EUR', privacy: false, ...S };
  const api = loadClassic('js/features/celebrate.ts', {
    globals: {
      S: state,
      document,
      window: { matchMedia: () => ({ matches: reduced }), innerHeight: height },
      wealthNow: () => ({ net }),
      fmtCur: v => `${v} €`,
      toast: m => calls.toast.push(m),
      haptic: ms => calls.haptic.push(ms),
      saveSettings: () => { calls.saved++; },
    },
    exports: ['confettiPieces', 'confettiBurst', 'milestoneFloor', 'milestoneCheck', 'checkMilestone', 'versionEggMessage', 'versionEggTap'],
  });
  return { api, S: state, document, calls };
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe('milestoneFloor : palier rond inférieur', () => {
  it.each([
    [0, 0], [999, 0], [-5, 0], [NaN, 0], [Infinity, 0],
    [1000, 1000], [1499, 1000], [1500, 1500], [9999, 9500],
    [10000, 10000], [14999, 10000], [62000, 60000], [99999, 95000],
    [100000, 100000], [137000, 100000], [150000, 150000], [999999, 950000],
    [1000000, 1000000], [1499999, 1000000], [1500000, 1500000], [23400000, 20000000],
  ])('%s → %s', (v, expected) => {
    expect(load().api.milestoneFloor(v)).toBe(expected);
  });

  it('ne dépasse jamais la valeur et progresse avec elle', () => {
    const { api } = load();
    let last = 0;
    for (let v = 900; v < 3_000_000; v = Math.round(v * 1.037)) {
      const m = api.milestoneFloor(v);
      expect(m).toBeLessThanOrEqual(v);
      expect(m).toBeGreaterThanOrEqual(last);
      last = m;
    }
  });
});

describe('milestoneCheck : décision pure', () => {
  const { api } = load();
  it('premier passage : mémorise sans fêter', () => {
    expect(api.milestoneCheck(undefined, undefined, 'EUR', 137000)).toEqual({ value: 100000, celebrate: false });
  });
  it('changement de devise : mémorise sans fêter', () => {
    expect(api.milestoneCheck(100000, 'EUR', 'JPY', 22000000)).toEqual({ value: 20000000, celebrate: false });
  });
  it('palier supérieur franchi : fête', () => {
    expect(api.milestoneCheck(100000, 'EUR', 'EUR', 151000)).toEqual({ value: 150000, celebrate: true });
  });
  it('même palier : rien', () => {
    expect(api.milestoneCheck(100000, 'EUR', 'EUR', 149999)).toEqual({ value: 100000, celebrate: false });
  });
  it('repli puis rebond : le plus haut palier est conservé, pas de nouvelle fête', () => {
    const down = api.milestoneCheck(150000, 'EUR', 'EUR', 120000);
    expect(down).toEqual({ value: 150000, celebrate: false });
    expect(api.milestoneCheck(down.value, 'EUR', 'EUR', 152000)).toEqual({ value: 150000, celebrate: false });
  });
});

describe('checkMilestone : effets', () => {
  it('mode démo : ne touche à rien', () => {
    const { api, S, calls } = load({ S: { isDemo: true }, net: 500000 });
    api.checkMilestone();
    expect(S.milestone).toBeUndefined();
    expect(calls).toEqual({ toast: [], haptic: [], saved: 0 });
  });

  it('premier lancement : enregistre le palier actuel sans confettis ni message', () => {
    const { api, S, document, calls } = load({ net: 137000 });
    api.checkMilestone();
    expect(S).toMatchObject({ milestone: 100000, milestoneCcy: 'EUR' });
    expect(calls.saved).toBe(1);
    expect(calls.toast).toEqual([]);
    expect(document.getElementById('confetti')).toBeNull();
  });

  it('palier franchi : confettis, vibration, message avec le montant, sauvegarde', () => {
    const { api, S, document, calls } = load({ S: { milestone: 100000, milestoneCcy: 'EUR' }, net: 151000 });
    api.checkMilestone();
    expect(S.milestone).toBe(150000);
    expect(calls.saved).toBe(1);
    expect(calls.toast).toEqual(['Palier franchi : 150000 € 🎉']);
    expect(calls.haptic).toEqual([30]);
    expect(document.getElementById('confetti')).not.toBeNull();
  });

  it('mode discret : le message ne contient aucun montant', () => {
    const { api, calls } = load({ S: { milestone: 100000, milestoneCcy: 'EUR', privacy: true }, net: 151000 });
    api.checkMilestone();
    expect(calls.toast).toHaveLength(1);
    expect(calls.toast[0]).not.toMatch(/\d/);
  });

  it('palier inchangé : aucune écriture', () => {
    const { api, calls } = load({ S: { milestone: 100000, milestoneCcy: 'EUR' }, net: 120000 });
    api.checkMilestone();
    api.checkMilestone();
    expect(calls).toEqual({ toast: [], haptic: [], saved: 0 });
  });

  it('un deuxième appel après la fête ne la rejoue pas', () => {
    const { api, calls } = load({ S: { milestone: 100000, milestoneCcy: 'EUR' }, net: 151000 });
    api.checkMilestone();
    api.checkMilestone();
    expect(calls.toast).toHaveLength(1);
    expect(calls.saved).toBe(1);
  });
});

describe('confettis', () => {
  it('confettiPieces : n pièces, valeurs dans leurs bornes, couleurs en rotation', () => {
    const { api } = load();
    for (const r of [0, 0.5, 0.999999]) {
      const pieces = api.confettiPieces(12, () => r);
      expect(pieces).toHaveLength(12);
      for (const p of pieces) {
        expect(p.x).toBeGreaterThanOrEqual(10); expect(p.x).toBeLessThanOrEqual(90);
        expect(p.fall).toBeGreaterThanOrEqual(0.6); expect(p.fall).toBeLessThanOrEqual(1);
        expect(p.dur).toBeGreaterThanOrEqual(1400); expect(p.dur).toBeLessThanOrEqual(2400);
        expect(p.delay + p.dur).toBeLessThan(3000);   // la couche est retirée à 3 s
        expect(p.size).toBeGreaterThanOrEqual(6);
      }
    }
    const colors = api.confettiPieces(10, () => 0.5).map(p => p.color);
    expect(new Set(colors).size).toBe(5);
  });

  it('confettiBurst : une couche sans effet sur les touches, une pièce animée par confetti', () => {
    const { api, document } = load({ height: 600 });
    expect(api.confettiBurst(5, () => 0.5)).toBe(true);
    const box = document.getElementById('confetti');
    expect(box.style.pointerEvents ?? box.style.cssText).toMatch(/pointer-events:none/);
    expect(box.attrs['aria-hidden']).toBe('true');
    expect(box.children).toHaveLength(5);
    expect(box.children.every(c => c.animations.length === 1)).toBe(true);
    const last = box.children[0].animations[0].frames[1];
    expect(last.transform).toContain(`${0.8 * 600}px`);   // fall = 0.6 + 0.5 × 0.4 = 0.8 de la hauteur
  });

  it('la couche est retirée après 3 s, et une nouvelle rafale remplace la précédente', () => {
    const { api, document } = load();
    api.confettiBurst(3, () => 0.5);
    const first = document.getElementById('confetti');
    api.confettiBurst(3, () => 0.5);
    expect(first.removed).toBe(true);
    const second = document.getElementById('confetti');
    expect(second).not.toBe(first);
    vi.advanceTimersByTime(3000);
    expect(second.removed).toBe(true);
    expect(document.getElementById('confetti')).toBeNull();
  });

  it('mouvement réduit demandé : rien n\'est affiché', () => {
    const { api, document } = load({ reduced: true });
    expect(api.confettiBurst(5)).toBe(false);
    expect(document.getElementById('confetti')).toBeNull();
  });
});

describe('clin d\'œil sur la version', () => {
  const at = (iso) => new Date(iso);
  it('message selon le moment de la semaine', () => {
    const { api } = load();
    expect(api.versionEggMessage(at('2026-12-11T15:30:00'))).toContain('Vendredi après-midi');   // vendredi 14 h-18 h
    expect(api.versionEggMessage(at('2026-12-11T12:00:00'))).toContain('Vendredi après-midi');   // midi pile
    expect(api.versionEggMessage(at('2026-12-11T09:00:00'))).toContain("C'est vendredi");
    expect(api.versionEggMessage(at('2026-12-12T10:00:00'))).toContain('week-end');              // samedi
    expect(api.versionEggMessage(at('2026-12-13T10:00:00'))).toContain('week-end');              // dimanche
    expect(api.versionEggMessage(at('2026-12-09T10:00:00'))).toContain('Œuf de Pâques');         // mercredi
  });

  it('sept appuis rapprochés : confettis et message ; avant, seulement un compte à rebours', () => {
    const { api, calls, document } = load();
    const now = at('2026-12-11T16:00:00');
    const results = Array.from({ length: 7 }, () => api.versionEggTap(now));
    expect(results).toEqual([false, false, false, false, false, false, true]);
    expect(calls.toast).toEqual(['Encore 3…', 'Encore 2…', 'Encore 1…', 'Vendredi après-midi : on ne déploie pas, on admire 🍹']);
    expect(document.getElementById('confetti')).not.toBeNull();
  });

  it('les crédits s\'affichent 3,5 s après le message du jour, une seule fois même si la surprise est rejouée', () => {
    const { api, calls } = load();
    const now = at('2026-12-11T16:00:00');
    for (let i = 0; i < 7; i++) api.versionEggTap(now);
    expect(calls.toast.at(-1)).toContain('Vendredi après-midi');
    vi.advanceTimersByTime(3499);
    expect(calls.toast.filter(t => t.includes('JMU'))).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(calls.toast.at(-1)).toBe('Construit avec ❤️ par JMU · ABO · PWA');
    // rejouée aussitôt : l'ancienne échéance est annulée, un seul message de crédits par surprise
    for (let i = 0; i < 7; i++) api.versionEggTap(now);
    vi.advanceTimersByTime(1000);
    for (let i = 0; i < 7; i++) api.versionEggTap(now);
    vi.advanceTimersByTime(10000);
    expect(calls.toast.filter(t => t.includes('JMU'))).toHaveLength(2);   // 1re surprise + dernière, pas les trois
  });

  it('les appuis trop espacés ne comptent pas ; le compteur repart de zéro après la surprise', () => {
    const { api, calls } = load();
    for (let i = 0; i < 6; i++) api.versionEggTap();
    vi.advanceTimersByTime(2100);               // pause : on repart de zéro
    expect(api.versionEggTap()).toBe(false);
    expect(calls.toast.filter(t => !t.startsWith('Encore'))).toEqual([]);
    for (let i = 0; i < 5; i++) api.versionEggTap();
    expect(api.versionEggTap()).toBe(true);     // 7e appui de la nouvelle série
    expect(api.versionEggTap()).toBe(false);    // et ça recommence à 1
  });
});
