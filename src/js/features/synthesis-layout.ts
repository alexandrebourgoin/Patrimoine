// Synthèse personnalisable (12/12, demande de Julien) : ordre des sections et sections masquées.
// Règles pures (aucun accès au DOM) ; l'écran est dans js/screens/synthesis-layout.ts.
// Une section est désignée par une clé stable (« patrimoine », « exposition »…). Une section que l'appli ajoute
// plus tard, inconnue de l'ordre enregistré, apparaît à sa place par défaut : après la section qui la précède.

const STORE_SYN_LAYOUT = 'patrimoine-synthese';   // { order, hidden } : sauvegardé (préférence d'affichage)

interface SynLayout { order: string[]; hidden: string[] }

const _synKeys = (v: unknown) => Array.isArray(v) ? [...new Set(v.filter((k): k is string => typeof k === 'string' && k.length > 0 && k.length < 60))] : [];

// Lecture tolérante : absent ou illisible → ordre par défaut, rien de masqué
function synLayoutRead(storage: Pick<Storage, 'getItem'>): SynLayout {
  try {
    const raw = storage.getItem(STORE_SYN_LAYOUT);
    const o = raw ? JSON.parse(raw) : null;
    return o && typeof o === 'object' ? { order: _synKeys(o.order), hidden: _synKeys(o.hidden) } : { order: [], hidden: [] };
  } catch (e) { return { order: [], hidden: [] }; }
}
function synLayoutWrite(storage: Pick<Storage, 'setItem' | 'removeItem'>, layout: SynLayout | null) {
  if (!layout || (!layout.order.length && !layout.hidden.length)) { storage.removeItem(STORE_SYN_LAYOUT); return; }
  storage.setItem(STORE_SYN_LAYOUT, JSON.stringify({ order: _synKeys(layout.order), hidden: _synKeys(layout.hidden) }));
}

// Ordre d'affichage des sections présentes (present : ordre par défaut de l'appli)
function synLayoutOrder(present: readonly string[], layout: SynLayout) {
  const out = layout.order.filter(k => present.includes(k));
  present.forEach((k, i) => {
    if (out.includes(k)) return;
    // Section absente de l'ordre enregistré : juste après la section qui la précède par défaut
    const prev = present.slice(0, i).reverse().find(p => out.includes(p));
    out.splice(prev ? out.indexOf(prev) + 1 : 0, 0, k);
  });
  return out;
}

// Monter (dir = −1) ou descendre (dir = 1) une section parmi les sections affichées ; les masquées gardent leur place
function synLayoutMove(present: readonly string[], layout: SynLayout, key: string, dir: number): SynLayout {
  const order = synLayoutOrder(present, layout);
  const shown = order.filter(k => !layout.hidden.includes(k));
  const i = shown.indexOf(key), j = i + (dir < 0 ? -1 : 1);
  if (i < 0 || j < 0 || j >= shown.length) return { order, hidden: [...layout.hidden] };
  const a = order.indexOf(shown[i]), b = order.indexOf(shown[j]);
  [order[a], order[b]] = [order[b], order[a]];
  return { order, hidden: [...layout.hidden] };
}

// Masquer ou réafficher ; la dernière section affichée ne peut pas être masquée
function synLayoutToggle(present: readonly string[], layout: SynLayout, key: string): SynLayout {
  const order = synLayoutOrder(present, layout);
  if (layout.hidden.includes(key)) return { order, hidden: layout.hidden.filter(k => k !== key) };
  const shown = order.filter(k => !layout.hidden.includes(k));
  if (shown.length <= 1 || !shown.includes(key)) return { order, hidden: [...layout.hidden] };
  return { order, hidden: [...layout.hidden, key] };
}
