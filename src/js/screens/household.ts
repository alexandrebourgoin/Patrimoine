// Bascule « Ma part / Foyer » : sur la carte Patrimoine de la Synthèse, et rappel sur l'Accueil en vue Foyer.
// Règles : js/features/household.ts ; calcul à 100 % : withFullShares (js/features/wealth.ts).
// Dépend, À L APPEL seulement, de S, masked, localStorage, wealthNow, toast.

// Vue Foyer active : choisie ET utile (au moins un compte, bien ou crédit partagé)
function householdActive() {
  try { return householdMode(localStorage) === 'household' && householdDiffers(wealthNow).differs; } catch (e) { return false; }
}

// Boutons de la carte Patrimoine (Synthèse) ; rien si tout est détenu à 100 %
function householdChipsHTML() {
  const h = householdDiffers(wealthNow);
  if (!h.differs) return '';
  const on = householdMode(localStorage) === 'household';
  const chip = (mode: string, label: string, sel: boolean) => `<button role="tab" class="syn-chip${sel ? ' on' : ''}" aria-selected="${sel}" data-foyer="${mode}">${label}</button>`;
  return `<div class="syn-chips" role="tablist" style="margin:10px 0 0">${chip('mine', 'Ma part', !on)}${chip('household', 'Foyer (100 %)', on)}</div>
    <div class="t-sm">${on ? `Comptes joints, biens et crédits partagés comptés en entier. Ma part : ${masked(h.mine)}.` : `Foyer, en comptant entiers les comptes joints, biens et crédits partagés : ${masked(h.household)}.`}</div>`;
}

// Accueil : en vue Foyer, le total du foyer sous le patrimoine net (qui reste à ma part, comme l'historique)
function householdHomeLineHTML() {
  if (!householdActive()) return '';
  const h = householdDiffers(wealthNow);
  return `<div class="tap" data-wgo="analysis" style="font-size:12px;color:rgba(255,255,255,.7);margin-top:4px">Foyer (100 %) : <b>${masked(h.household)}</b></div>`;
}

function bindHousehold(el: HTMLElement, rer: () => void) {
  el.querySelectorAll<HTMLElement>('[data-foyer]').forEach(b => b.addEventListener('click', () => {
    try { householdSetMode(localStorage, b.dataset.foyer === 'household' ? 'household' : 'mine'); }
    catch (e) { toast('Enregistrement impossible : stockage plein ?'); return; }
    rer();
    if (typeof renderScreen === 'function') renderScreen('dashboard');   // rappel du total du foyer sur l'Accueil
  }));
}
