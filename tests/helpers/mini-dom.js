// DOM minimal pour tester les écrans (HTML rendu + écouteurs attachés par SCREEN_BIND) sans jsdom (la CI n'installe que vitest).
// Gère : balises/attributs/classes/data-*, querySelector(All) (#id, .classe, [attr], [attr=val], [attr*=val|^=|$=], balise, composés, listes « , »
// et descendants « a b »), closest, classList, dataset, événements avec remontée (délégation), innerHTML/textContent lisibles et
// modifiables (réaffecter innerHTML ne reparse PAS : les écrans testés ne relisent que ce qu'ils écrivent).

const VOID = new Set(['input', 'br', 'img', 'hr', 'meta', 'link', 'col', 'source']);
const TAG_RE = /<(\/?)([a-zA-Z][\w-]*)((?:\s+[\w:.-]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+))?)*)\s*(\/?)>/g;
const ATTR_RE = /([\w:.-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
const camel = s => s.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
const decode = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');

export class El {
  constructor(tag, attrs = {}, parent = null) {
    this.tag = tag; this.attrs = attrs; this.parent = parent; this.children = []; this.listeners = {};
    this._text = null; this._inner = null; this.style = {}; this.value = attrs.value ?? ''; this.focus = () => {}; this.blur = () => {}; this.scrollIntoView = () => {}; this.placeholder = attrs.placeholder ?? ''; this.className0 = attrs.class || '';
    const cls = new Set((attrs.class || '').split(/\s+/).filter(Boolean));
    this.classList = {
      add: (...c) => c.forEach(x => cls.add(x)), remove: (...c) => c.forEach(x => cls.delete(x)), contains: c => cls.has(c),
      toggle: (c, f) => { const on = f === undefined ? !cls.has(c) : !!f; on ? cls.add(c) : cls.delete(c); return on; },
      get list() { return [...cls]; },
    };
    this.dataset = {};
    for (const [k, v] of Object.entries(attrs)) if (k.startsWith('data-')) this.dataset[camel(k.slice(5))] = v;
    this.id = attrs.id || '';
  }
  get className() { return this.classList.list.join(' '); }
  set className(v) { this.classList.list.forEach(c => this.classList.remove(c)); String(v).split(/\s+/).filter(Boolean).forEach(c => this.classList.add(c)); }
  getAttribute(n) { return this.attrs[n] ?? null; }
  setAttribute(n, v) { this.attrs[n] = String(v); if (n.startsWith('data-')) this.dataset[camel(n.slice(5))] = String(v); }
  get textContent() { return this._text ?? (this.children.map(c => (typeof c === 'string' ? c : c.textContent)).join('')); }
  set textContent(v) { this._text = String(v); }
  get innerHTML() { return this._inner ?? ''; }
  // Réaffecter innerHTML reparse : les anciens enfants disparaissent (et leurs écouteurs avec eux), comme dans un vrai navigateur.
  set innerHTML(v) {
    this._inner = String(v); this._text = null;
    this.children = parseHTML(this._inner).children; for (const c of this.children) if (typeof c !== 'string') c.parent = this;
  }
  appendChild(c) { c.parent = this; this.children.push(c); this._inner = null; return c; }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter(c => c !== this); this.parent = null; }
  all() { const out = []; for (const c of this.children) if (typeof c !== 'string') { out.push(c, ...c.all()); } return out; }
  querySelectorAll(sel) { return this.all().filter(e => matchesList(e, sel, this)); }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  matches(sel) { return matchesList(this, sel, null); }
  closest(sel) { for (let e = this; e; e = e.parent) if (e.matches(sel)) return e; return null; }
  addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); }
  removeEventListener(type, fn) { this.listeners[type] = (this.listeners[type] || []).filter(f => f !== fn); }
  // Déclenche l'événement sur cet élément puis le fait remonter (comme un clic réel capté par une délégation).
  fire(type, extra = {}) {
    const ev = { type, target: this, preventDefault() {}, stopPropagation() { this._stop = true; }, ...extra };
    for (let e = this; e && !ev._stop; e = e.parent) { ev.currentTarget = e; for (const f of e.listeners[type] || []) f(ev); if (typeof e['on' + type] === 'function') e['on' + type](ev); }
    return ev;
  }
  click(extra) { return this.fire('click', extra); }
}

function compound(e, c) {
  const re = /^([a-zA-Z][\w-]*)?((?:[#.][\w-]+|\[[^\]]+\])*)$/; const m = re.exec(c); if (!m) throw new Error(`sélecteur non géré : ${c}`);
  if (m[1] && e.tag !== m[1].toLowerCase()) return false;
  for (const p of m[2].match(/[#.][\w-]+|\[[^\]]+\]/g) || []) {
    if (p[0] === '#') { if (e.id !== p.slice(1)) return false; }
    else if (p[0] === '.') { if (!e.classList.contains(p.slice(1))) return false; }
    else {
      const [, k, op, v] = /^\[([\w:.-]+)(?:([*^$]?)=["']?([^"'\]]*)["']?)?\]$/.exec(p); if (!(k in e.attrs)) return false;
      const x = e.attrs[k];
      if (v !== undefined && !(op === '*' ? x.includes(v) : op === '^' ? x.startsWith(v) : op === '$' ? x.endsWith(v) : x === v)) return false;
    }
  }
  return true;
}
function matchesList(e, sel, scope) {
  return sel.split(',').some(one => {
    const parts = one.trim().split(/\s+/);
    if (!compound(e, parts.at(-1))) return false;
    let cur = e.parent;
    for (let i = parts.length - 2; i >= 0; i--) { while (cur && cur !== scope && !compound(cur, parts[i])) cur = cur.parent; if (!cur || cur === scope) return false; cur = cur.parent; }
    return true;
  });
}

/** Parse un HTML rendu et renvoie l'élément racine (un <div> fictif qui contient tout), avec innerHTML = le HTML d'origine. */
export function parseHTML(html) {
  const root = new El('div'); root._inner = html;
  let cur = root, last = 0, m; TAG_RE.lastIndex = 0;
  const text = s => { if (s) cur.children.push(decode(s)); };
  while ((m = TAG_RE.exec(html))) {
    text(html.slice(last, m.index)); last = TAG_RE.lastIndex;
    const [, close, tag, rawAttrs, self] = m, t = tag.toLowerCase();
    if (close) { for (let e = cur; e && e !== root; e = e.parent) if (e.tag === t) { cur = e.parent; break; } continue; }
    const attrs = {}; let a; ATTR_RE.lastIndex = 0;
    while ((a = ATTR_RE.exec(rawAttrs))) attrs[a[1]] = decode(a[2] ?? a[3] ?? a[4] ?? '');
    const el = new El(t, attrs, cur); cur.children.push(el);
    if (!self && !VOID.has(t)) cur = el;
  }
  text(html.slice(last));
  return root;
}
