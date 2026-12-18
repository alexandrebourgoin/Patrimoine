import { describe, it, expect, vi } from 'vitest';
import { loadClassic } from '../helpers/load-classic.js';
import { El } from '../helpers/mini-dom.js';

// Utilitaires d'interface (js/core/ui.ts) : toast, journal de débogage, thème, vibration, presse-papiers.
// (La durée d'affichage du toast est déjà éprouvée dans toast.test.js.)

const THEMES_SRC = loadClassic('js/core/themes.ts', { exports: ['resolveTheme', 'THEME_BG'] });

function make({ S: s = {}, matchMedia, clipboard, vibrate, burgers = [], logEl = null, withMeta = true } = {}) {
  const S = { debug: false, _debugLog: [], screen: 'dashboard', ...s };
  const calls = [], timers = [];
  const toastEl = new El('div', { id: 'toast' });
  const root = new El('html'), meta = new El('meta', { name: 'theme-color', content: '#000' });
  const body = new El('body');
  body.appendChild = c => { calls.push(['body.append', c.tag]); return c; };
  body.removeChild = c => { calls.push(['body.remove', c.tag]); };
  const document = {
    getElementById: id => (id === 'toast' ? toastEl : id === 'js-debug-log' ? logEl : null),
    querySelectorAll: sel => (sel === '#js-burger-btn' ? burgers : []),
    querySelector: sel => (sel === 'meta[name="theme-color"]' && withMeta ? meta : null),
    documentElement: root, body, createElement: tag => Object.assign(new El(tag), { select() { calls.push(['select']); } }),
    execCommand: vi.fn(c => { calls.push(['execCommand', c]); }),
  };
  const navigator = { clipboard, vibrate };
  const window = matchMedia ? { matchMedia } : {};
  const globals = {
    S, document, navigator, window, ...THEMES_SRC, PU: { timeSince: ts => 'depuis:' + ts }, applyChartPalette: vi.fn(k => { calls.push(['applyChartPalette', k]); }),
    setTimeout: vi.fn((fn, ms) => { timers.push({ fn, ms }); return timers.length; }), clearTimeout: vi.fn(h => { calls.push(['clearTimeout', h]); }),
  };
  // execCommand vit sur document (document.execCommand('copy'))
  const m = loadClassic('js/core/ui.ts', { globals, exports: ['toast', 'toastDuration', 'timeSince', 'dbgLog', 'applyTheme', 'haptic', '_copyText', '_copyFallback'] });
  return { S, calls, timers, toastEl, root, meta, body, document, g: globals, ...m, names: () => calls.map(c => c[0]) };
}
const flush = () => new Promise(r => setTimeout(r, 0));

describe('toast', () => {
  it('affichez le message et lancez le minuteur de masquage (durée adaptée à la longueur)', () => {
    const t = make(); t.toast('Compte créé ✓');
    expect(t.toastEl.textContent).toBe('Compte créé ✓');
    expect(t.toastEl.classList.contains('show')).toBe(true);
    expect(t.timers).toHaveLength(1); expect(t.timers[0].ms).toBe(2400);
    t.toast('x'.repeat(140));
    expect(t.timers[1].ms).toBe(2400 + 100 * 50);
  });
  it('le minuteur retire la classe « show »', () => {
    const t = make(); t.toast('a');
    t.timers[0].fn();
    expect(t.toastEl.classList.contains('show')).toBe(false);
  });
  it('un nouveau message annule le minuteur du précédent (il ne fermera pas le nouveau trop tôt)', () => {
    const t = make(); t.toast('un'); t.toast('deux');
    expect(t.calls.filter(c => c[0] === 'clearTimeout').map(c => c[1])).toEqual([undefined, 1]);
    expect(t.toastEl.textContent).toBe('deux');
  });
});

describe('timeSince', () => {
  it('délègue à PU.timeSince', () => { expect(make().timeSince(123)).toBe('depuis:123'); });
});

describe('dbgLog : journal de débogage', () => {
  it('mode débogage éteint : rien n est enregistré', () => {
    const t = make(); t.dbgLog('[OK]', 'x');
    expect(t.S._debugLog).toEqual([]);
  });
  it('le plus récent en premier, formaté « tag message »', () => {
    const t = make({ S: { debug: true } }); t.dbgLog('[OK]', 'un'); t.dbgLog('[ERR]', 'deux');
    expect(t.S._debugLog).toEqual(['[ERR] deux', '[OK] un']);
  });
  it('plafonné à 80 lignes : on perd les plus anciennes', () => {
    const t = make({ S: { debug: true } });
    for (let i = 0; i < 90; i++) t.dbgLog('[INF]', 'n' + i);
    expect(t.S._debugLog).toHaveLength(80);
    expect(t.S._debugLog[0]).toBe('[INF] n89'); expect(t.S._debugLog.at(-1)).toBe('[INF] n10');
  });
  it('bloc de log visible (Réglages ouverts) : mis à jour en direct, couleur par préfixe, « < » échappé, aucun badge', () => {
    const logEl = new El('div', { id: 'js-debug-log' }), btn = new El('div', { id: 'js-burger-btn' });
    const t = make({ S: { debug: true, screen: 'settings' }, logEl, burgers: [btn] });
    t.S._debugLog.push('[WRN] vieux');
    t.dbgLog('[OK]', 'ok'); t.dbgLog('[ERR]', 'mal <b>'); t.dbgLog('[INF]', 'info');
    expect(logEl.innerHTML).toBe([
      '<span style="color:var(--text2)">[INF] info</span>',
      '<span style="color:var(--loss)">[ERR] mal &lt;b></span>',
      '<span style="color:var(--gain)">[OK] ok</span>',
      '<span style="color:#F59E0B">[WRN] vieux</span>',
    ].join('\n'));
    expect(btn.children).toHaveLength(0);
  });
  it('bloc de log visible alors qu\'on n\'est pas sur Réglages : le bloc est mis à jour, pas de badge', () => {
    const logEl = new El('div', { id: 'js-debug-log' }), btn = new El('div', { id: 'js-burger-btn' });
    const t = make({ S: { debug: true, screen: 'dashboard' }, logEl, burgers: [btn] });
    t.dbgLog('[OK]', 'x');
    expect(logEl.innerHTML).toContain('[OK] x'); expect(btn.children).toHaveLength(0);
  });
  it('ailleurs que dans Réglages : pastille orange sur chaque bouton ⚙, une seule fois', () => {
    const a = new El('div', { id: 'js-burger-btn' }), b = new El('div', { id: 'js-burger-btn' });
    const t = make({ S: { debug: true, screen: 'dashboard' }, burgers: [a, b] });
    t.dbgLog('[OK]', '1'); t.dbgLog('[OK]', '2');
    for (const btn of [a, b]) {
      expect(btn.querySelectorAll('.log-badge')).toHaveLength(1);
      expect(btn.style.position).toBe('relative');
      const badge = btn.querySelector('.log-badge');
      expect(badge.className).toBe('log-badge');
      expect(badge.style.cssText).toContain('background:#F59E0B'); expect(badge.style.cssText).toContain('pointer-events:none');
    }
  });
  it('dans Réglages sans bloc de log : pas de pastille (on est déjà au bon endroit)', () => {
    const btn = new El('div', { id: 'js-burger-btn' });
    const t = make({ S: { debug: true, screen: 'settings' }, burgers: [btn] });
    t.dbgLog('[OK]', 'x');
    expect(btn.children).toHaveLength(0);
  });
});

describe('applyTheme', () => {
  it('thème explicite : attribut data-theme, couleur de la barre du navigateur, palette des graphiques', () => {
    const t = make(); t.applyTheme('sable');
    expect(t.root.getAttribute('data-theme')).toBe('sable');
    expect(t.meta.getAttribute('content')).toBe(t.g.THEME_BG.sable);
    expect(t.calls.find(c => c[0] === 'applyChartPalette')).toEqual(['applyChartPalette', 'sable']);
  });
  it('sombre = thème par défaut : attribut vide', () => {
    const t = make(); t.applyTheme('dark');
    expect(t.root.getAttribute('data-theme')).toBe('');
    expect(t.meta.getAttribute('content')).toBe(t.g.THEME_BG.dark);
    expect(t.calls.find(c => c[0] === 'applyChartPalette')[1]).toBe('dark');
  });
  it('« auto » suit la préférence du système (sombre → sombre, clair → clair)', () => {
    const dark = make({ matchMedia: q => ({ matches: q.includes('dark') }) }); dark.applyTheme('auto');
    expect(dark.root.getAttribute('data-theme')).toBe(''); expect(dark.calls.find(c => c[0] === 'applyChartPalette')[1]).toBe('dark');
    const light = make({ matchMedia: () => ({ matches: false }) }); light.applyTheme('auto');
    expect(light.root.getAttribute('data-theme')).toBe('light'); expect(light.meta.getAttribute('content')).toBe(light.g.THEME_BG.light);
  });
  it('« auto » sans matchMedia : thème clair', () => {
    const t = make(); t.applyTheme('auto');
    expect(t.root.getAttribute('data-theme')).toBe('light');
  });
  it('thème inconnu : repli sur le sombre', () => {
    const t = make(); t.applyTheme('violet');
    expect(t.root.getAttribute('data-theme')).toBe(''); expect(t.calls.find(c => c[0] === 'applyChartPalette')[1]).toBe('dark');
  });
  it('page sans balise theme-color : pas d erreur', () => {
    const t = make({ withMeta: false });
    expect(() => t.applyTheme('light')).not.toThrow();
    expect(t.root.getAttribute('data-theme')).toBe('light');
  });
});

describe('haptic', () => {
  it('vibre 8 ms par défaut, ou la durée demandée', () => {
    const vibrate = vi.fn(); const t = make({ vibrate });
    t.haptic(); t.haptic(25);
    expect(vibrate.mock.calls).toEqual([[8], [25]]);
  });
  it('sans API de vibration (ordinateur) ou si elle lève : silencieux', () => {
    expect(() => make().haptic()).not.toThrow();
    expect(() => make({ vibrate: () => { throw new Error('refusé'); } }).haptic()).not.toThrow();
  });
});

describe('copiez dans le presse-papiers', () => {
  it('API disponible : texte copié puis message, sans repli', async () => {
    const written = []; const t = make({ clipboard: { writeText: async s => { written.push(s); } } });
    t._copyText('abc'); await flush();
    expect(written).toEqual(['abc']);
    expect(t.toastEl.textContent).toBe('Copié ✓');
    expect(t.names()).not.toContain('execCommand');
  });
  it('API refusée : repli par zone de texte cachée', async () => {
    const t = make({ clipboard: { writeText: async () => { throw new Error('refus'); } } });
    t._copyText('abc'); await flush();
    expect(t.calls.filter(c => ['body.append', 'select', 'execCommand', 'body.remove'].includes(c[0])).map(c => c[0])).toEqual(['body.append', 'select', 'execCommand', 'body.remove']);
    expect(t.toastEl.textContent).toBe('Copié ✓');
  });
  it('API absente (contexte non sécurisé) : repli immédiat', () => {
    const t = make(); t._copyText('abc');
    expect(t.names()).toContain('execCommand'); expect(t.toastEl.textContent).toBe('Copié ✓');
  });
  it('repli : zone de texte hors écran, invisible, contenant le texte, copiée puis retirée', () => {
    const appended = [];
    const t = make(); t.body.appendChild = c => { appended.push(c); return c; };
    t._copyFallback('contenu');
    expect(appended).toHaveLength(1);
    expect(appended[0].tag).toBe('textarea'); expect(appended[0].value).toBe('contenu');
    expect(appended[0].style).toMatchObject({ position: 'fixed', opacity: '0' });
    expect(t.calls.find(c => c[0] === 'execCommand')).toEqual(['execCommand', 'copy']);
    expect(t.calls.find(c => c[0] === 'body.remove')).toEqual(['body.remove', 'textarea']);
  });
});
