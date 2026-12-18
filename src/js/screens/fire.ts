// Section repliable « Indépendance financière » de la Synthèse, placée sous « Projection et objectifs » et reliée à elle
// (retour de Julien, 12/12) : capital visé selon les dépenses, puis date à laquelle la projection l'atteint, avec les mêmes
// hypothèses (patrimoine de départ, investissement programmé, rendements). Calculs : js/features/fire.ts (purs).
// Dépend, À L'APPEL seulement, de S, masked, esc, toast, go, _dayKey, localStorage, accCash, dcaMonthlyTotal,
// dcaProjectionBase, dcaProjectionSettings, dcaCapitalProjection, DCA_RETURN_MIN (js/features/dca-calc.ts).

// hors sauvegarde : section ouverte ou non (session)
const _fire = { open: false, info: false };   // info : explication « i » ouverte
const _fireMode = () => (S.isDemo ? 'demo' : 'real') as 'demo' | 'real';
// Dépenses du mois déjà données dans le profil investisseur (s'il existe) : reprises tant qu'aucune n'est saisie ici
const _fireProfileSpending = () => { const r = (S.user as { risk?: { spending?: number } } | undefined)?.risk; return r && r.spending! > 0 ? r.spending! : null; };
const _fireNum = (v: number | null | undefined) => v == null ? '' : String(Math.round(v));
// Montant arrondi (gros montants plus lisibles) ; masqué en mode discret
const _fireCur = (v: number) => S.privacy ? masked(v) : new Intl.NumberFormat('fr-FR', { style: 'currency', currency: S.currency || 'EUR', maximumFractionDigits: 0 }).format(v);
const _FIRE_MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const _firePct = (v: number) => String(v).replace('.', ',') + ' %';

// La projection de la Synthèse, telle qu'affichée juste au-dessus : départ, versement mensuel, rendements, fonction de projection
function _fireProjection() {
  try {
    const monthly = S.dca ? dcaMonthlyTotal(S.dca.programs || [], _dayKey(Date.now())) : 0;
    const set = dcaProjectionSettings(S.dca && S.dca.projection);
    const base = dcaProjectionBase(S.accounts, a => accCash(a));
    // Même formule que dcaProjectionRows : liquidités à leur taux, autres actifs + versements au taux des autres actifs
    const project: FireProject = (months, delta) => dcaCapitalProjection(base.liquid, 0, set.rl, months).value
      + dcaCapitalProjection(base.risk, monthly, Math.max(DCA_RETURN_MIN, set.rr + delta), months).value;
    return { monthly, set, base, project };
  } catch (e) { return null; }
}

function synFireHTML(d: { wealth: { financial: number } }) {
  const set = fireRead(localStorage, _fireMode());
  const spending = set.spending ?? _fireProfileSpending();
  const proj = _fireProjection();
  const today = _dayKey(Date.now());
  const plan = firePlan(proj ? proj.base.total : d.wealth.financial, { ...set, spending }, today, proj ? proj.project : null);
  const pct = plan ? Math.floor(plan.progress * 100) : 0;
  const when = (w: { months: number; years: number; year: number; month: number } | null, long = false) => !w ? 'pas avant 60 ans'
    : w.months === 0 ? 'déjà atteint'
    : long ? `${_FIRE_MONTHS[w.month - 1]} ${w.year} (dans ${w.years < 1 ? 'moins d\'un an' : Math.round(w.years) + ' ans'})`
    : `${w.year}`;
  const central = plan && plan.reach ? plan.reach.central : null;
  // Résumé : ce que l'on a sur ce qu'il faut, puis l'année d'arrivée selon la projection
  const sub = !plan ? 'Renseignez vos dépenses du mois'
    : plan.reached ? `Capital visé atteint : ${_fireCur(plan.current)} pour ${_fireCur(plan.target)} visés`
    : `${_fireCur(plan.target)} visés, soit ${pct} % aujourd'hui${plan.reach ? ` · ${central ? `atteint vers ${central.year}` : 'pas avant 60 ans'} d'après la projection` : ''}`;
  const rateChips = FIRE_RATES.map(r => `<button class="syn-chip${(plan ? plan.rate : (set.rate ?? 4)) === r ? ' on' : ''}" data-fire-rate="${r}">${_firePct(r)}</button>`).join('');
  const row = (a: string, b: string, strong = true) => `<div class="row" style="justify-content:space-between;gap:10px;font-size:13px;padding:3px 0"><span>${a}</span><span class="t-num"${strong ? ' style="font-weight:700"' : ''}>${b}</span></div>`;
  // Bouton « i » (retour de Julien, 12/12) : pas de paramètre d'inflation ni d'impôt, une explication à la demande
  const infoBtn = `<button type="button" id="js-fire-info" aria-expanded="${_fire.info}" aria-controls="js-fire-info-txt" aria-label="Ce que le calcul ne compte pas" style="width:18px;height:18px;border-radius:50%;border:1px solid var(--border);background:none;color:var(--text2);font:italic 700 11px/16px Georgia,serif;padding:0;margin-left:6px;cursor:pointer;vertical-align:1px">i</button>`;
  const infoTxt = `<div id="js-fire-info-txt" class="t-sm" style="line-height:1.5;margin:6px 0;padding:10px 12px;border-radius:10px;background:var(--bg2, rgba(127,127,127,.08));${_fire.info ? '' : 'display:none'}">Calcul volontairement simple. <b>Impôts</b> : non comptés, ils dépendent de la situation de chacun. <b>Inflation</b> : non comptée non plus ; pour raisonner en euros d'aujourd'hui, indiquez dans la projection des rendements nets d'inflation (par exemple 5 % au lieu de 7 % pour 2 % d'inflation). Le repère des 4 % vient d'études sur les marchés américains : un ordre de grandeur, pas une garantie. L'immobilier n'est pas compté.</div>`;
  const reach = plan && plan.reach && !plan.reached && proj ? `<div class="t-label" style="margin-top:14px">D'après votre projection${infoBtn}</div>${infoTxt}
      <div class="t-sm" style="line-height:1.5;margin:4px 0 6px">Avec ${proj.monthly > 0 ? `votre investissement programmé (${masked(proj.monthly)} par mois)` : 'aucun investissement programmé'} et les rendements de « Projection et objectifs » (autres actifs ${_firePct(proj.set.rr)} par an, liquidités ${_firePct(proj.set.rl)}), le capital visé serait atteint :</div>
      ${row('Central', when(plan.reach.central, true))}
      ${row(`Prudent (${_firePct(Math.max(DCA_RETURN_MIN, proj.set.rr - 3))})`, when(plan.reach.prudent, true), false)}
      ${row(`Optimiste (${_firePct(proj.set.rr + 3)})`, when(plan.reach.optimistic, true), false)}
      <div class="t-sm" style="margin-top:6px;color:var(--text3);line-height:1.5">Pour avancer la date : investir davantage chaque mois (<span class="tap" id="js-fire-dca" style="color:var(--accent);font-weight:600;cursor:pointer">${proj.monthly > 0 ? 'investissement programmé' : 'créer un investissement programmé'} ›</span>) ou revoir les rendements dans la projection.</div>` : '';
  const body = plan ? `<div style="margin-top:14px">
      ${row('Patrimoine financier aujourd\'hui', _fireCur(plan.current))}
      ${row('Capital visé', _fireCur(plan.target))}
      <div class="bar-track" style="margin:8px 0 4px" role="img" aria-label="${pct} % du capital visé"><div style="width:${(plan.progress * 100).toFixed(1)}%;background:var(--gain)"></div></div>
      <div class="t-sm" style="text-align:right">${pct} % du capital visé</div>
      ${plan.reached ? '<div class="t-sm" style="margin-top:8px">Capital visé atteint : vos placements couvriraient vos dépenses au taux de retrait choisi.</div>'
        : `<div class="t-sm" style="margin-top:8px;line-height:1.5">Concrètement : en retirant ${_firePct(plan.rate)} par an, vos placements paieraient déjà ${_fireCur(plan.current * plan.rate / 100 / 12)} par mois, soit ${pct} % de vos ${_fireCur(plan.target * plan.rate / 100 / 12)} de dépenses mensuelles. Il manque ${_fireCur(plan.target - plan.current)}.</div>`}
      ${reach}
    </div>` : '';
  return `<details class="syn-fold" id="syn-fire"${_fire.open ? ' open' : ''}><summary><span><b>Indépendance financière</b><br><span class="t-sm">${sub}</span></span></summary>
    <div class="syn-fold-body">
      <div class="t-sm" style="line-height:1.5">Le jour où vos placements peuvent payer vos dépenses : capital visé = dépenses de l'année ÷ taux de retrait. À 4 %, il faut 25 fois ses dépenses annuelles.</div>
      <label class="form-label" for="js-fire-spending" style="display:block;margin-top:10px">Dépenses du mois</label>
      <input class="form-input" id="js-fire-spending" inputmode="decimal" value="${esc(_fireNum(spending))}" placeholder="ex. 3 000">
      <div class="form-label" style="margin-top:10px">Taux de retrait</div>
      <div class="syn-chips" style="margin-top:6px">${rateChips}</div>
      ${body}
      ${reach ? '' : `<div class="t-sm" style="margin-top:10px">Ce que le calcul ne compte pas${infoBtn}</div>${infoTxt}`}
    </div></details>`;
}

function bindFire(el: HTMLElement, rer: () => void) {
  const box = el.querySelector<HTMLDetailsElement>('#syn-fire'); if (!box) return;
  box.addEventListener('toggle', () => { _fire.open = box.open; });
  const save = (rate?: number) => {
    const cur = fireRead(localStorage, _fireMode());
    const r = fireInput({ spending: box.querySelector<HTMLInputElement>('#js-fire-spending')?.value, rate: rate ?? cur.rate ?? 4 });
    if (r.error) { toast(r.error); return; }
    try { fireSave(localStorage, _fireMode(), r.settings!); } catch (e) { toast('Enregistrement impossible : stockage plein ?'); return; }
    rer();
  };
  box.querySelector<HTMLInputElement>('#js-fire-spending')?.addEventListener('change', () => save());
  box.querySelector<HTMLElement>('#js-fire-dca')?.addEventListener('click', () => go('dca'));
  // « i » : ouvre ou ferme l'explication sans redessiner la Synthèse
  box.querySelector<HTMLElement>('#js-fire-info')?.addEventListener('click', e => {
    e.preventDefault(); _fire.info = !_fire.info;
    const t = box.querySelector<HTMLElement>('#js-fire-info-txt'); if (t) t.style.display = _fire.info ? '' : 'none';
    (e.currentTarget as HTMLElement).setAttribute('aria-expanded', String(_fire.info));
  });   // le montant se règle dans l'investissement programmé
  box.querySelectorAll<HTMLElement>('[data-fire-rate]').forEach(b => b.addEventListener('click', () => save(Number(b.dataset.fireRate))));
}
