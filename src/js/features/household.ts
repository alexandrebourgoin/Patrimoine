// Vue « Ma part / Foyer » : afficher le patrimoine du foyer à 100 % (comptes joints, biens et crédits partagés) au lieu de MA part.
// Préférence enregistrée sous patrimoine-vue (sauvegardée). Le calcul à 100 % se fait avec withFullShares (js/features/wealth.ts),
// le temps du rendu seulement : l'historique et les performances restent à ma part.
// householdDiffers est pure ; householdMode / householdSetMode lisent et écrivent le stockage injecté.

const STORE_VIEW = 'patrimoine-vue';

function householdMode(storage: Pick<Storage, 'getItem'>): 'mine' | 'household' {
  try { const o = JSON.parse(storage.getItem(STORE_VIEW) || '{}'); return o && o.mode === 'household' ? 'household' : 'mine'; }
  catch (e) { return 'mine'; }
}
function householdSetMode(storage: Pick<Storage, 'setItem'>, mode: 'mine' | 'household') {
  storage.setItem(STORE_VIEW, JSON.stringify({ mode }));
}

// Le foyer diffère-t-il de ma part ? (au moins un compte, bien ou crédit partagé) → { differs, mine, household } (patrimoine net)
function householdDiffers(breakdown: () => { net: number; gross: number }) {
  const mine = breakdown(), household = withFullShares(breakdown);
  return { differs: Math.abs(household.gross - mine.gross) > 0.5 || Math.abs(household.net - mine.net) > 0.5, mine: mine.net, household: household.net };
}
