// Langue de l'application : français (par défaut) ou anglais (Réglages › Langue).
// L'interface est écrite en français ; en anglais, une couche de traduction remplace le texte AFFICHÉ, sans toucher aux écrans :
//   - textes et attributs visibles (placeholder, title, aria-label) traduits à l'insertion dans la page (MutationObserver),
//     d'après le dictionnaire I18N_EN (js/data/i18n-en.ts) : phrase exacte, modèle avec parties variables (« {} »), puis morceaux connus ;
//   - nombres, montants et dates : les formats « fr-FR » passent en « en-GB » (Intl, toLocaleString) ;
//   - textes dessinés dans les graphiques (canvas) traduits au moment du dessin.
// Les données saisies (noms de comptes, notes) ne sont traduites que si elles reprennent exactement un texte de l'appli.
// Chargé AVANT utils.ts : les formats de nombres et de dates créés au chargement suivent déjà la langue.

const APP_LANG_KEY = 'patrimoine-lang';
const APP_LANGS: readonly [string, string][] = [['fr', 'Français'], ['en', 'English']];
function appLangRead(): string { try { return localStorage.getItem(APP_LANG_KEY) === 'en' ? 'en' : 'fr'; } catch (e) { return 'fr'; } }
const APP_LANG = appLangRead();   // fixé au démarrage : changer de langue recharge l'application

// ── Traduction d'un texte ──
interface I18nTable { exact: Map<string, string>; english: Set<string>; patterns: { rx: RegExp; out: string; first: string; lit: number }[]; parts: { rx: RegExp; out: string }[] }
const _I18N_W = 'A-Za-zÀ-ÖØ-öø-ÿ';
function _i18nEsc(s: string) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
function _i18nNorm(s: string) { return s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/[\s\u00a0\u202f]+/g, ' ').trim(); }
// Partie variable collée à un mot (« compte{} », « an{} ») : une terminaison de pluriel ou d'accord, pas n'importe quel texte
const _I18N_SUFFIX = '(s|x|e|es|ée|ées|é|nt|[^A-Za-zÀ-ÿ].*?|)';   // terminaison, ou suite qui ne commence pas par une lettre
// dict : { texte français : texte anglais } ; « {} » marque une partie variable, reprise dans l'ordre par {0}, {1}… (ou « {} »)
function i18nBuild(dict: Readonly<Record<string, string>>): I18nTable {
  const t: I18nTable = { exact: new Map(), english: new Set(), patterns: [], parts: [] };
  for (let [fr, en] of Object.entries(dict)) {
    const k = _i18nNorm(fr);
    if (!k || !en) continue;
    en = en.replace(/&amp;/g, '&');
    if (!en.includes('{')) t.english.add(_i18nNorm(en));
    if (k.includes('{}')) {
      const pieces = k.split('{}');
      let n = 0;
      const out = en.replace(/\{(\d*)\}/g, (_m, d) => `{${d === '' ? n++ : d}}`);
      let src = '^' + _i18nEsc(pieces[0]), lastLit = pieces[0];
      for (let i = 1; i < pieces.length; i++) {
        // collée à un mot, ou à une partie variable elle-même collée à un mot (« an{}{} ») : terminaison seulement
        src += (/[A-Za-zÀ-ÿ]$/.test(lastLit) ? _I18N_SUFFIX : '(.*?)') + _i18nEsc(pieces[i]);
        if (pieces[i]) lastLit = pieces[i];
      }
      t.patterns.push({ rx: new RegExp(src + '$', 's'), out, first: pieces[0], lit: pieces.join('').length });
    } else {
      t.exact.set(k, en);
      // Morceau réutilisable dans un texte assemblé ('Ma part (' + x + ' %)') : au moins deux mots ou un mot accentué long
      if (/\s/.test(k) ? k.length >= 8 : (k.length >= 9 && /[À-ÿ]/.test(k))) t.parts.push({ rx: new RegExp(`(?<![${_I18N_W}])${_i18nEsc(k)}(?![${_I18N_W}])`, 'g'), out: en });
    }
  }
  // Modèles les plus précis d'abord (plus de texte fixe), morceaux les plus longs d'abord
  t.patterns.sort((a, b) => b.lit - a.lit);
  t.parts.sort((a, b) => b.rx.source.length - a.rx.source.length);
  return t;
}
const _I18N_LETTERS = /[A-Za-zÀ-ÿ]{2}/;
function i18nTranslate(t: I18nTable, text: string, depth = 0): string {
  if (!text || !(depth > 0 ? /[A-Za-zÀ-ÿ]/ : _I18N_LETTERS).test(text)) return text;
  const lead = text.match(/^[\s  ]*/)![0], trail = text.slice(lead.length).match(/[\s  ]*$/)![0];
  const core = _i18nNorm(text);
  const hit = t.exact.get(core);
  if (hit != null) return lead + hit + trail;
  if (t.english.has(core)) return text;   // déjà traduit (texte remis tel quel dans la page)
  if (depth < 3) for (const p of t.patterns) {
    if (p.first && !core.startsWith(p.first)) continue;
    const m = core.match(p.rx);
    // Modèle court (« {} compte{} ») : ses parties variables sont des nombres ou des noms, pas une phrase en minuscules
    if (m && p.lit < 10 && m.slice(1).some(g => /(^|\s)[a-zà-ÿ]{3,}/.test(g || ''))) continue;
    if (m) return lead + p.out.replace(/\{(\d+)\}/g, (_x, i) => i18nTranslate(t, m[+i + 1] ?? '', depth + 1)) + trail;
  }
  // Texte composé (« Assurance-vie · Action », « Valeur ↓ ») : chaque morceau traduit séparément
  for (const sep of depth > 0 ? [' · ', ' — ', ', '] : [' · ', ' — ']) {
    if (!core.includes(sep)) continue;
    const bits = core.split(sep), out = bits.map(b => i18nTranslate(t, b, depth + 1));
    if (out.some((o, i) => o !== bits[i])) return lead + out.join(sep) + trail;
  }
  const arrow = core.match(/^(.*?)\s*([↓↑›‹→←✓]+)$/);
  const num = core.match(/^(.*?[A-Za-zÀ-ÿ].*?)\s+([−+-]?[\d.,\s\u202f\u00a0]*\d ?%?)$/);   // « Croissance 50 % »
  if (num) { const o = i18nTranslate(t, num[1], depth + 1); if (o !== num[1]) return lead + o + ' ' + num[2] + trail; }
  if (arrow && arrow[1]) { const o = i18nTranslate(t, arrow[1], depth + 1); if (o !== arrow[1]) return lead + o + ' ' + arrow[2] + trail; }
  if (depth > 0) return text;
  let out = core, changed = false;
  for (const p of t.parts) { const r = out.replace(p.rx, p.out); if (r !== out) { out = r; changed = true; } }
  return changed ? lead + out + trail : text;
}

// ── Application à la page ──
let _i18nTable: I18nTable | null = null;
function i18nTable() { return _i18nTable || (_i18nTable = i18nBuild(typeof I18N_EN !== 'undefined' ? I18N_EN : {})); }
// Typographie anglaise : pas d'espace avant « : ; ! ? », virgule décimale des pourcentages écrits à la main (« 2,72 % »)
function _i18nTypo(s: string) { return s.replace(/(\d),(\d+)(?=\s?%)/g, '$1.$2').replace(/(\S)[ \u00a0\u202f]([:;!?])(?=\s|$)/g, '$1$2'); }
function tr(text: string) {
  if (APP_LANG !== 'en') return text;
  const out = i18nTranslate(i18nTable(), text);
  return /\d,\d|\s[:;!?]/.test(out) ? _i18nTypo(out) : out;
}
const _I18N_ATTRS = ['placeholder', 'title', 'aria-label'];
const _i18nDone = new WeakMap<Node, string>();   // hors sauvegarde : dernier texte posé par la traduction, pour ne pas retraduire
function _i18nText(n: Text) {
  const v = n.data;
  if (_i18nDone.get(n) === v) return;
  const p = n.parentElement;
  if (p && (p.closest('script,style,textarea,[contenteditable],[data-i18n-skip]'))) return;
  const out = tr(v);
  _i18nDone.set(n, out);
  if (out !== v) n.data = out;
}
function _i18nEl(el: Element) {
  for (const a of _I18N_ATTRS) {
    const v = el.getAttribute(a);
    if (v && _I18N_LETTERS.test(v)) { const out = tr(v); if (out !== v) el.setAttribute(a, out); }
  }
  if (el instanceof HTMLInputElement && (el.type === 'button' || el.type === 'submit') && el.value) el.value = tr(el.value);
}
function i18nApply(root: Node) {
  if (APP_LANG !== 'en' || !root) return;
  if (root.nodeType === 3) { _i18nText(root as Text); return; }
  if (root.nodeType !== 1 && root.nodeType !== 9 && root.nodeType !== 11) return;
  if (root.nodeType === 1) _i18nEl(root as Element);
  const w = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) { if (n.nodeType === 3) _i18nText(n as Text); else _i18nEl(n as Element); }
}

// ── Formats de nombres et de dates ──
function i18nLocale(loc: unknown) {
  if (APP_LANG !== 'en') return loc;
  if (loc === undefined || loc === 'fr-FR' || loc === 'fr' || loc === 'fr-CH') return 'en-GB';
  if (Array.isArray(loc)) return loc.map(l => (l === 'fr-FR' || l === 'fr' || l === 'fr-CH' ? 'en-GB' : l));
  return loc;
}
function _i18nPatchFormats() {
  const NF = Intl.NumberFormat, DF = Intl.DateTimeFormat;
  const wrap = <T extends Function>(Orig: T) => {
    const W = function (this: unknown, loc?: unknown, opt?: unknown) { return new (Orig as any)(i18nLocale(loc), opt); } as unknown as T;
    (W as any).prototype = (Orig as any).prototype;
    (W as any).supportedLocalesOf = (Orig as any).supportedLocalesOf;
    return W;
  };
  (Intl as any).NumberFormat = wrap(NF);
  (Intl as any).DateTimeFormat = wrap(DF);
  const num = Number.prototype.toLocaleString, date = Date.prototype.toLocaleDateString, dt = Date.prototype.toLocaleString, tm = Date.prototype.toLocaleTimeString;
  Number.prototype.toLocaleString = function (this: number, loc?: any, opt?: any) { return num.call(this, i18nLocale(loc) as any, opt); };
  Date.prototype.toLocaleDateString = function (this: Date, loc?: any, opt?: any) { return date.call(this, i18nLocale(loc) as any, opt); };
  Date.prototype.toLocaleString = function (this: Date, loc?: any, opt?: any) { return dt.call(this, i18nLocale(loc) as any, opt); };
  Date.prototype.toLocaleTimeString = function (this: Date, loc?: any, opt?: any) { return tm.call(this, i18nLocale(loc) as any, opt); };
  // Graphiques : légendes et étiquettes dessinées dans un canvas
  const C = typeof CanvasRenderingContext2D !== 'undefined' ? CanvasRenderingContext2D.prototype : null;
  if (C) {
    const fill = C.fillText, stroke = C.strokeText, measure = C.measureText;
    C.fillText = function (this: CanvasRenderingContext2D, t: string, x: number, y: number, mw?: number) { return mw === undefined ? fill.call(this, tr(String(t)), x, y) : fill.call(this, tr(String(t)), x, y, mw); };
    C.strokeText = function (this: CanvasRenderingContext2D, t: string, x: number, y: number, mw?: number) { return mw === undefined ? stroke.call(this, tr(String(t)), x, y) : stroke.call(this, tr(String(t)), x, y, mw); };
    C.measureText = function (this: CanvasRenderingContext2D, t: string) { return measure.call(this, tr(String(t))); };
  }
}

if (APP_LANG === 'en' && typeof document !== 'undefined') {
  _i18nPatchFormats();
  document.documentElement.lang = 'en';
  // Boîtes de dialogue natives éventuelles
  const _al = window.alert, _cf = window.confirm;
  window.alert = (m?: unknown) => _al.call(window, tr(String(m ?? '')));
  window.confirm = (m?: string) => _cf.call(window, tr(String(m ?? '')));
  const start = () => {
    i18nApply(document.body);
    if (document.title) document.title = tr(document.title);
    new MutationObserver(list => {
      for (const m of list) {
        if (m.type === 'characterData') _i18nText(m.target as Text);
        else if (m.type === 'attributes') _i18nEl(m.target as Element);
        else m.addedNodes.forEach(n => i18nApply(n));
      }
    }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: _I18N_ATTRS });
  };
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
}

