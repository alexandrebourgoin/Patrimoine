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
    exports: ['confettiPieces', 'confettiBurst', 'milestoneFloor', 'milestoneCheck', 'checkMilestone', 'versionEggMessage', 'versionEggScroll', 'versionEggTap'],
  });
  return { api, S: state, document, calls };
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe('milestoneFloor : tranche de 50 000 inférieure', () => {
  it.each([
    [0, 0], [999, 0], [49999, 0], [-5, 0], [NaN, 0], [Infinity, 0],
    [50000, 50000], [62000, 50000], [99999, 50000],
    [100000, 100000], [137000, 100000], [150000, 150000], [999999, 950000],
    [1000000, 1000000], [1499999, 1450000], [1500000, 1500000], [23400000, 23400000], [23449999, 23400000],
  ])('%s → %s', (v, expected) => {
    expect(load().api.milestoneFloor(v)).toBe(expected);
  });

  it('ne dépasse jamais la valeur, progresse avec elle et reste multiple de 50 000', () => {
    const { api } = load();
    let last = 0;
    for (let v = 900; v < 30_000_000; v = Math.round(v * 1.037)) {
      const m = api.milestoneFloor(v);
      expect(m).toBeLessThanOrEqual(v);
      expect(m).toBeGreaterThanOrEqual(last);
      expect(m % 50000).toBe(0);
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
    expect(api.milestoneCheck(100000, 'EUR', 'JPY', 22040000)).toEqual({ value: 22000000, celebrate: false });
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

  it('premier lancement : enregistrez le palier actuel sans confettis ni message', () => {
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

  it('confettiPieces : une pluie longue étale les départs sans dépasser sa durée', () => {
    const { api } = load();
    const late = api.confettiPieces(5, () => 0.999999, 5600);
    expect(Math.max(...late.map(p => p.delay))).toBeGreaterThan(5000);
    for (const r of [0, 0.5, 0.999999]) {
      for (const p of api.confettiPieces(8, () => r, 5600)) expect(p.delay + p.dur).toBeLessThanOrEqual(8000);
    }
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

  it('une pluie longue reste affichée jusqu\'à la fin de la dernière pièce, puis disparaît', () => {
    const { api, document } = load();
    api.confettiBurst(5, () => 0.5, 5600);
    const box = document.getElementById('confetti');
    vi.advanceTimersByTime(8349);
    expect(box.removed).toBe(false);
    vi.advanceTimersByTime(1);
    expect(box.removed).toBe(true);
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

  it('sept appuis rapprochés : confettis 8 s et générique défilant ; avant, seulement un compte à rebours', () => {
    const { api, calls, document } = load();
    const now = at('2026-12-11T16:00:00');
    const results = Array.from({ length: 7 }, () => api.versionEggTap(now));
    expect(results).toEqual([false, false, false, false, false, false, true]);
    expect(calls.toast).toEqual(['Encore 3…', 'Encore 2…', 'Encore 1…']);   // le message du jour défile, il n'est plus un toast
    const confetti = document.getElementById('confetti');
    expect(confetti.children).toHaveLength(220);
    expect(Math.max(...confetti.children.map(c => c.animations[0].opts.delay))).toBeGreaterThan(4000);   // une vraie pluie
    expect(document.getElementById('egg-scroll')).not.toBeNull();
    expect(calls.haptic).toEqual([30]);
  });

  it('le générique : message du jour, puis crédits, centrés, du bas vers le haut en 8 s, retiré ensuite', () => {
    const { api, document } = load({ height: 600 });
    for (let i = 0; i < 7; i++) api.versionEggTap(at('2026-12-11T16:00:00'));
    const box = document.getElementById('egg-scroll');
    expect(box.style.cssText).toMatch(/pointer-events:none/);
    expect(box.attrs['aria-hidden']).toBe('true');
    const col = box.children[0];
    expect(col.style.cssText).toMatch(/text-align:center/);
    expect(col.children.map(c => c.textContent)).toEqual([
      'Vendredi après-midi : on ne déploie pas, on admire 🍹', 'Construit avec ❤️ par', 'JMU · ABO · PWA']);
    const sizes = col.children.map(c => Number(/font-size:(\d+)px/.exec(c.style.cssText)[1]));
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(22);   // gros, lisible
    const [move] = col.animations;
    expect(move.opts).toMatchObject({ duration: 8000, easing: 'linear' });
    expect(move.frames[0].transform).toBe('translateY(600px)');   // part du bas de l'écran
    expect(move.frames[1].transform).toBe('translateY(-300px)');  // finit au-dessus (hauteur de repli 300 px en test)
    expect(box.animations[0].opts.duration).toBe(8000);           // fondu d'entrée et de sortie du fond
    vi.advanceTimersByTime(8299);
    expect(box.removed).toBe(false);
    vi.advanceTimersByTime(1);
    expect(box.removed).toBe(true);
  });

  it('rejouer la surprise remplace le générique en cours', () => {
    const { api, document } = load();
    for (let i = 0; i < 7; i++) api.versionEggTap();
    const first = document.getElementById('egg-scroll');
    for (let i = 0; i < 7; i++) api.versionEggTap();
    expect(first.removed).toBe(true);
    expect(document.getElementById('egg-scroll')).not.toBe(first);
  });

  it('mouvement réduit : pas de défilement ni de confettis, mais le message puis les crédits en messages', () => {
    const { api, calls, document } = load({ reduced: true });
    const now = at('2026-12-11T16:00:00');
    for (let i = 0; i < 7; i++) api.versionEggTap(now);
    expect(document.getElementById('egg-scroll')).toBeNull();
    expect(document.getElementById('confetti')).toBeNull();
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

  it('versionEggScroll : sans animation disponible, rien ne reste à l\'écran', () => {
    const { api, document } = load();
    const create = document.createElement;
    document.createElement = tag => { const el = create(tag); if (tag === 'div') el.animate = undefined; return el; };
    expect(api.versionEggScroll([{ text: 'x', size: 20 }])).toBe(false);
    expect(document.getElementById('egg-scroll')).toBeNull();
  });

  it('les appuis trop espacés ne comptent pas ; le compteur repart de zéro après la surprise', () => {
    const { api, calls } = load();
    for (let i = 0; i < 6; i++) api.versionEggTap();
    vi.advanceTimersByTime(2100);               // pause : on repart de zéro
    expect(api.versionEggTap()).toBe(false);
    expect(calls.toast.filter(t => !t.startsWith('Encore'))).toEqual([]);   // la série interrompue n'a rien déclenché
    for (let i = 0; i < 5; i++) api.versionEggTap();
    expect(api.versionEggTap()).toBe(true);     // 7e appui de la nouvelle série
    expect(api.versionEggTap()).toBe(false);    // et ça recommence à 1
  });
});
