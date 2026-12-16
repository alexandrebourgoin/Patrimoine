// Écran « Acheter ou placer ? » : simulateur isolé, ouvert depuis Immo & crédits. Calculs : js/features/rent-vs-buy-calc.ts.
// Saisie volontairement courte (demande de Julien, 16/12) : chaque information se saisit une fois, puis s'affiche en lecture seule
// là où elle resert (apport, taux et durée du crédit). Comparatif principal : acheter sa résidence principale ou rester locataire
// et placer ; l'investissement locatif est un scénario facultatif, en dernier. Tout le reste est fixé (voir RVB_FIXED).
// L'écran crée lui-même son conteneur (#s-rvb) et se dessine avant d'être affiché : rien à déclarer dans la page ni dans la navigation.
// Saisies enregistrées sous patrimoine-rvb-real / patrimoine-rvb-demo (seulement ce qui diffère des valeurs par défaut).

const RVB_KEY = () => 'patrimoine-rvb-' + (S.isDemo ? 'demo' : 'real');
const _rvbUi = { real: false };   // hors sauvegarde : montants en euros d'aujourd'hui (inflation déduite)

// Ce que l'utilisateur saisit
const RVB_SIMPLE_DEFAULTS = {
  apport: 60000, rent: 1200, rentGrowth: 1.8, horizon: 20,
  rpPrice: 320000, rpRate: 3.9, rpYears: 25, rpCharges: 3300, rpGrowth: 1.5,
  riskyRet: 6, safeRet: 2.5, riskyMode: 'pct' as 'pct' | 'amt', riskyVal: 100,
  withRental: false, lPrice: 160000, lRent: 680, lCharges: 1550, lKind: 'lmnp-micro' as 'nue-micro' | 'lmnp-micro', tmi: 30,
};
type RvbSimple = typeof RVB_SIMPLE_DEFAULTS;
// Ce qui est fixé pour garder un calcul simple (rappelé en bas de l'écran)
const RVB_FIXED: RvbInput = {
  rpNotary: 7.5, rpWorks: 0, rpIns: 0, rpGuarantee: 0, rpFileFees: 0, rpUpkeep: 0, rpHomeIns: 0, rpCondo: 0, tenantIns: 0,
  stockFees: 0, investShare: 100, envelope: 'pea', budget: 0, sellAtEnd: true, ira: true, saleFees: 5, inflation: 2, costGrowth: 3,
  lIns: 0, lGuarantee: 0, lFileFees: 0, lUpkeep: 0, lMgmt: 0, lGli: 0, lPno: 0, lCondo: 0, lWorks: 0,
};

function rvbRead(): Partial<RvbSimple> {
  try {
    const v = JSON.parse(localStorage.getItem(RVB_KEY()) || '{}');
    if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
    const out: Record<string, unknown> = {};
    (Object.keys(RVB_SIMPLE_DEFAULTS) as (keyof RvbSimple)[]).forEach(k => { if (v[k] !== undefined && typeof v[k] === typeof RVB_SIMPLE_DEFAULTS[k]) out[k] = v[k]; });
    return out as Partial<RvbSimple>;
  } catch (e) { return {}; }
}
function rvbWrite(input: Partial<RvbSimple>) {
  const diff: Record<string, unknown> = {};
  (Object.keys(input) as (keyof RvbSimple)[]).forEach(k => { if (input[k] !== undefined && input[k] !== RVB_SIMPLE_DEFAULTS[k]) diff[k] = input[k]; });
  try { if (Object.keys(diff).length) localStorage.setItem(RVB_KEY(), JSON.stringify(diff)); else localStorage.removeItem(RVB_KEY()); return true; }
  catch (e) { toast('Enregistrement impossible : ' + ((e as { message?: string } | null)?.message || 'erreur')); return false; }
}
const rvbSimple = (input: Partial<RvbSimple>): RvbSimple => ({ ...RVB_SIMPLE_DEFAULTS, ...input });

// Répartition de l'épargne placée : part en placements risqués (0 à 1), montants et rendement moyen
function rvbMix(q: RvbSimple) {
  const w = Math.max(0, Math.min(1, q.riskyMode === 'amt' ? (q.apport > 0 ? q.riskyVal / q.apport : 1) : q.riskyVal / 100));
  return { w, risky: q.apport * w, safe: q.apport * (1 - w), ret: w * q.riskyRet + (1 - w) * q.safeRet };
}
// Saisie simple → paramètres du moteur
function rvbEngineInput(q: RvbSimple): RvbInput {
  return { ...RVB_FIXED, horizon: Math.max(1, Math.min(40, Math.round(q.horizon))), savings: q.apport, rpDown: q.apport, rent: q.rent, rentGrowth: q.rentGrowth,
    rpPrice: q.rpPrice, rpRate: q.rpRate, rpYears: q.rpYears, rpTax: q.rpCharges, rpGrowth: q.rpGrowth, stockReturn: rvbMix(q).ret,
    withRental: q.withRental, lPrice: q.lPrice, lRent: q.lRent, lTax: q.lCharges, lGrowth: q.rpGrowth, regime: q.lKind, tmi: q.tmi,
    lDown: q.apport, lRate: q.rpRate, lYears: q.rpYears };
}

const _rvbEur = (v: number) => new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(Math.round(v));
const _rvbPct = (v: number) => `${(Math.round(v * 10) / 10).toLocaleString('fr-FR')} %`;
const RVB_COLORS = ['var(--accent)', 'var(--gain)', '#F59E0B'];
const RVB_NAMES = ['Acheter sa résidence', 'Louer et placer', 'Louer et investir dans un locatif'];

// Pourquoi un scénario l'emporte : les postes qui pèsent le plus, chiffrés sur l'horizon (ordres de grandeur, pas une comptabilité)
function rvbWhy(s: ReturnType<typeof rvbSimulate>, q: RvbSimple): { verdict: string; reasons: string[]; against: string } {
  const p = s.params, H = p.horizon, mix = rvbMix(q), r = mix.ret / 100, g = p.rpGrowth / 100;
  const sum = (base: number, gr: number) => { let t = 0; for (let y = 0; y < H; y++) t += base * Math.pow(1 + gr, y); return t; };
  const rentTot = sum(p.rent * 12, p.rentGrowth / 100), charges = sum(p.rpTax, p.costGrowth / 100);
  const interest = s.rp.interestTotal, fees = s.rp.notary + s.last.valueA * p.saleFees / 100;
  const priceGain = p.rpPrice * (Math.pow(1 + g, H) - 1), apportGain = q.apport * (Math.pow(1 + r, H) - 1);
  const items = [
    { v: rentTot, t: `les loyers versés pendant ${H} ans (${_rvbEur(rentTot)}) ne construisent aucun patrimoine` },
    { v: priceGain, t: `le logement prend ${_rvbEur(priceGain)} de valeur (${_rvbPct(p.rpGrowth)} par an)` },
    { v: -interest, t: `les intérêts du crédit coûtent ${_rvbEur(interest)} sur ${H} ans` },
    { v: -fees, t: `les frais de notaire et de revente coûtent ${_rvbEur(fees)}, perdus` },
    { v: -charges, t: `la taxe foncière et les charges coûtent ${_rvbEur(charges)} sur ${H} ans` },
    { v: -apportGain, t: `votre apport de ${_rvbEur(q.apport)}, placé à ${_rvbPct(mix.ret)} par an, rapporterait ${_rvbEur(apportGain)}` },
  ];
  const buyWins = s.last.netA >= s.last.netB, gap = Math.abs(s.last.netA - s.last.netB);
  const pro = items.filter(i => (buyWins ? i.v > 0 : i.v < 0)).sort((a, b) => Math.abs(b.v) - Math.abs(a.v));
  const con = items.filter(i => (buyWins ? i.v < 0 : i.v > 0)).sort((a, b) => Math.abs(b.v) - Math.abs(a.v));
  const reasons = pro.slice(0, 2).map(i => i.t.charAt(0).toUpperCase() + i.t.slice(1) + '.');
  const share = q.apport / Math.max(1, p.rpPrice);
  if (!buyWins && share >= 0.2 && mix.ret > p.rpGrowth)
    reasons.unshift(`Votre apport est conséquent : ${_rvbPct(share * 100)} du prix. Dans le logement, il ne rapporte que la hausse de l'immobilier (${_rvbPct(p.rpGrowth)} par an), contre ${_rvbPct(mix.ret)} placé.`);
  const monthly = s.rp.pmt + p.rpTax / 12;
  if (buyWins && monthly <= p.rent * 1.1)
    reasons.unshift(`Votre mensualité et vos charges (${_rvbEur(monthly)} par mois) coûtent à peine plus que le loyer (${_rvbEur(p.rent)}) : vous remboursez un bien au lieu de payer un loyer.`);
  if (!buyWins && mix.ret < p.rpRate)
    reasons.push(`Attention : vos placements rapportent moins (${_rvbPct(mix.ret)}) que le taux du crédit (${_rvbPct(p.rpRate)}) ; le résultat dépend surtout des frais et des loyers.`);
  const verdict = gap < 0.02 * Math.max(Math.abs(s.last.netA), Math.abs(s.last.netB), 1)
    ? `Sur ${H} ans, acheter et placer se valent à peu près (écart de ${_rvbEur(gap)}).`
    : buyWins ? `Sur ${H} ans, acheter vous laisse ${_rvbEur(gap)} de plus que louer et placer.`
      : `Sur ${H} ans, louer et placer vous laisse ${_rvbEur(gap)} de plus qu'acheter.`;
  const against = con[0] ? `En face : ${con[0].t}.` : '';
  return { verdict, reasons: reasons.slice(0, 3), against };
}

// Courbes du patrimoine net (si tout est vendu) année par année
function _rvbChartSVG(rows: readonly RvbRow[], real: boolean, withRental: boolean) {
  const W = 340, H = 150, pad = 4;
  const series = [rows.map(r => real ? r.realA : r.netA), rows.map(r => real ? r.realB : r.netB)];
  if (withRental) series.push(rows.map(r => real ? r.realC : r.netC));
  const all = series.flat(), min = Math.min(0, ...all), max = Math.max(...all, 1), n = rows.length;
  const x = (i: number) => pad + (W - 2 * pad) * (n > 1 ? i / (n - 1) : 0), y = (v: number) => H - pad - (H - 2 * pad) * (v - min) / (max - min || 1);
  const lines = series.map((s, j) => `<polyline fill="none" stroke="${RVB_COLORS[j]}" stroke-width="2.2" stroke-linejoin="round" points="${s.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')}"/>`).join('');
  const zero = min < 0 ? `<line x1="0" x2="${W}" y1="${y(0)}" y2="${y(0)}" stroke="var(--border)" stroke-dasharray="3 3"/>` : '';
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Patrimoine net de chaque scénario, année par année">${zero}${lines}</svg>
    <div class="row" style="justify-content:space-between;font-size:10px;color:var(--text3)"><span>an 1</span><span>max. ${_rvbEur(max)}</span><span>an ${n}</span></div>`;
}

// Lignes calculées, en lecture seule, sous chaque bloc de saisie
function rvbInfoHTML(q: RvbSimple) {
  const s = rvbSimulate(rvbEngineInput(q)), mix = rvbMix(q);
  return {
    rp: `Apport : <b>${_rvbEur(q.apport)}</b> · frais de notaire : <b>${_rvbEur(s.rp.notary)}</b> (7,5 %) · emprunt : <b>${_rvbEur(s.rp.loan)}</b> · mensualité : <b>${_rvbEur(s.rp.pmt)}</b>`,
    mix: `Sur votre apport de <b>${_rvbEur(q.apport)}</b> : <b>${_rvbEur(mix.risky)}</b> en placements risqués (${_rvbPct(mix.w * 100)}), <b>${_rvbEur(mix.safe)}</b> sans risque (${_rvbPct((1 - mix.w) * 100)}). Rendement moyen : <b>${_rvbPct(mix.ret)}</b> par an. Chaque mois, ce que vous ne dépensez pas pour vous loger est placé de la même façon.`,
    rental: `Apport : <b>${_rvbEur(q.apport)}</b> (le même) · crédit à <b>${_rvbPct(q.rpRate)}</b> sur <b>${q.rpYears} ans</b> (comme la résidence) · rendement brut : <b>${_rvbPct(s.rental.grossYield * 100)}</b>`,
  };
}

function rvbResultsHTML(input: Partial<RvbSimple>) {
  const q = rvbSimple(input), s = rvbSimulate(rvbEngineInput(q)), last = s.last, real = _rvbUi.real, H = s.params.horizon, wr = q.withRental;
  const nets = real ? [last.realA, last.realB, last.realC] : [last.netA, last.netB, last.netC];
  const shown = wr ? [0, 1, 2] : [0, 1], best = shown.reduce((b, i) => (nets[i] > nets[b] ? i : b), 0);
  const cards = shown.map(i => `<div class="rvb-card${i === best ? ' best' : ''}" style="--c:${RVB_COLORS[i]}"><div class="t-sm">${RVB_NAMES[i]}</div><div class="t-num rvb-big">${_rvbEur(nets[i])}</div>${i === best ? '<div class="rvb-tag">en tête</div>' : ''}</div>`).join('');
  const why = rvbWhy(s, q);
  const be = s.breakeven == null ? `L'achat ne rattrape pas la location placée en ${H} ans.` : s.breakeven === 1 ? "L'achat est devant dès la première année." : `L'achat passe devant à partir de la ${s.breakeven}e année.`;
  const f = s.rows[0], m = (v: number) => _rvbEur(v / 12);
  const rental = wr ? `<div class="t-sm" style="margin-top:8px">Locatif : ${last.netC >= Math.max(last.netA, last.netB) ? 'il finit en tête' : `il finit à ${_rvbEur(Math.max(last.netA, last.netB) - last.netC)} du meilleur scénario`}, avec un effort d'épargne de <b>${_rvbEur(s.rental.effortM)}</b> par mois la première année.</div>` : '';
  return `<div class="t-label">Patrimoine net dans ${H} ans, si tout est vendu${real ? ", en euros d'aujourd'hui" : ''}</div>
    <div class="rvb-cards${wr ? '' : ' two'}">${cards}</div>
    <div class="rvb-why">
      <div class="rvb-verdict">${why.verdict}</div>
      ${why.reasons.length ? `<ul>${why.reasons.map(t => `<li>${t}</li>`).join('')}</ul>` : ''}
      ${why.against ? `<div class="t-sm">${why.against}</div>` : ''}
    </div>
    <div class="rvb-chart">${_rvbChartSVG(s.rows, real, wr)}</div>
    <div class="t-sm" style="margin-top:6px">${be}</div>${rental}
    <label class="rvb-chk" style="margin-top:6px"><input type="checkbox" id="rvb-real"${real ? ' checked' : ''}> En euros d'aujourd'hui (inflation de 2 % déduite)</label>
    <div class="t-label" style="margin-top:14px">Le premier mois</div>
    <div class="rvb-table${wr ? '' : ' two'}">
      <div><span></span><b>Acheter</b><b>Louer</b>${wr ? '<b>Locatif</b>' : ''}</div>
      <div><span>Logement</span><span>${m(f.outA)}</span><span>${m(f.outB)}</span>${wr ? `<span>${m(f.outC)}</span>` : ''}</div>
      <div><span>Placé</span><span>${m(f.budget - f.outA)}</span><span>${m(f.budget - f.outB)}</span>${wr ? `<span>${m(f.budget - f.outC)}</span>` : ''}</div>
    </div>`;
}

// Champ numérique : clé, libellé, unité, pas
function _rvbNum(k: keyof RvbSimple, label: string, unit: string, step: number, q: RvbSimple) {
  return `<div class="form-field"><div class="form-label">${label} <span style="font-weight:400;color:var(--text3)">(${unit})</span></div><input class="form-input" type="number" inputmode="decimal" step="${step}" data-rvb="${k}" value="${q[k]}"></div>`;
}
function renderRvb() {
  const input = rvbRead(), q = rvbSimple(input), info = rvbInfoHTML(q);
  const seg = (v: 'pct' | 'amt', l: string) => `<span class="tap rvb-seg${q.riskyMode === v ? ' on' : ''}" data-rvb-mode="${v}" role="button">${l}</span>`;
  return `${backBarHTML('Immo & crédits')}
  <div class="px" style="padding-top:4px;padding-bottom:110px">
    <div style="font-size:20px;font-weight:800;letter-spacing:-.4px">Acheter ou placer ?</div>
    <div class="t-sm" style="margin:4px 0 12px">Acheter votre résidence principale, ou rester locataire et placer votre apport. À budget égal : ce qui n'est pas dépensé pour se loger est placé. Simulation simplifiée, pas un conseil personnalisé.</div>
    <div class="rvb-box"><div class="rvb-h">Votre situation</div><div class="rvb-fields">
      ${_rvbNum('apport', 'Apport', '€', 1000, q)}${_rvbNum('rent', 'Loyer actuel', '€/mois', 10, q)}${_rvbNum('rentGrowth', 'Hausse du loyer', '%/an', 0.1, q)}${_rvbNum('horizon', 'Horizon', 'ans', 1, q)}</div></div>
    <div class="rvb-box"><div class="rvb-h">Acheter votre résidence principale</div><div class="rvb-fields">
      ${_rvbNum('rpPrice', 'Prix du logement', '€', 5000, q)}${_rvbNum('rpRate', 'Taux du crédit', '%', 0.05, q)}${_rvbNum('rpYears', 'Durée du crédit', 'ans', 1, q)}
      ${_rvbNum('rpCharges', 'Taxe foncière et charges', '€/an', 100, q)}${_rvbNum('rpGrowth', "Hausse du prix de l'immobilier", '%/an', 0.1, q)}</div>
      <div class="t-sm rvb-ro" id="rvb-ro-rp">${info.rp}</div></div>
    <div class="rvb-box"><div class="rvb-h">Placer votre apport</div><div class="rvb-fields">
      ${_rvbNum('riskyRet', 'Rendement des placements risqués', '%/an', 0.1, q)}${_rvbNum('safeRet', 'Rendement sans risque', '%/an', 0.1, q)}
      <div class="form-field" style="grid-column:1/-1"><div class="form-label">Part placée en risqué</div>
        <div style="display:flex;gap:8px;align-items:center"><input class="form-input" type="number" inputmode="decimal" step="${q.riskyMode === 'pct' ? 5 : 1000}" data-rvb="riskyVal" value="${q.riskyVal}" style="flex:1"><div class="rvb-toggle">${seg('pct', '%')}${seg('amt', '€')}</div></div></div></div>
      <div class="t-sm rvb-ro" id="rvb-ro-mix">${info.mix}</div></div>
    <div class="rvb-box"><label class="rvb-chk" style="margin:0"><input type="checkbox" data-rvb="withRental"${q.withRental ? ' checked' : ''}> <b>Comparer aussi avec un investissement locatif</b></label>
      ${q.withRental ? `<div class="t-sm" style="margin:6px 0 0">Vous restez locataire et achetez un bien à louer ; le reste de l'apport est placé.</div><div class="rvb-fields">
      ${_rvbNum('lPrice', 'Prix du bien', '€', 5000, q)}${_rvbNum('lRent', 'Loyer perçu', '€/mois', 10, q)}${_rvbNum('lCharges', 'Taxe foncière et charges', '€/an', 50, q)}
      <div class="form-field"><div class="form-label">Location</div><select class="form-input" data-rvb="lKind"><option value="lmnp-micro"${q.lKind === 'lmnp-micro' ? ' selected' : ''}>Meublée</option><option value="nue-micro"${q.lKind === 'nue-micro' ? ' selected' : ''}>Vide</option></select></div>
      <div class="form-field"><div class="form-label">Tranche d'imposition</div><select class="form-input" data-rvb="tmi">${[0, 11, 30, 41, 45].map(t => `<option value="${t}"${q.tmi === t ? ' selected' : ''}>${t} %</option>`).join('')}</select></div></div>
      <div class="t-sm rvb-ro" id="rvb-ro-rental">${info.rental}</div>` : ''}</div>
    <div id="rvb-res" style="margin-top:18px">${rvbResultsHTML(input)}</div>
    <button class="confirm-cancel" id="rvb-reset" type="button" style="width:100%;height:44px;border-radius:12px;margin-top:16px;font-weight:700"${Object.keys(input).length ? '' : ' disabled'}>Revenir aux valeurs par défaut</button>
    <div class="t-sm" style="margin-top:12px;color:var(--text3)">Calcul simplifié : frais de notaire 7,5 %, frais de revente 5 %, charges +3 % par an, inflation 2 %. Sans assurance emprunteur, caution ni entretien. Gains des placements imposés à la sortie comme un PEA (prélèvements sociaux), puis un compte-titres au-delà de 150 000 €. Résidence principale : plus-value exonérée.</div>
  </div>`;
}

function _rvbReadField(el: HTMLInputElement | HTMLSelectElement): unknown {
  if (el instanceof HTMLInputElement && el.type === 'checkbox') return el.checked;
  if (el.tagName === 'SELECT') { const v = el.value; return /^\d+$/.test(v) ? Number(v) : v; }
  const n = Number(String(el.value).replace(',', '.'));
  return el.value.trim() === '' || !Number.isFinite(n) || n < 0 ? undefined : n;
}
function bindRvb(el: HTMLElement) {
  el.querySelector<HTMLElement>('#js-back')?.addEventListener('click', back);
  let timer: ReturnType<typeof setTimeout> | null = null;
  const refresh = () => {
    const input = rvbRead(), q = rvbSimple(input), info = rvbInfoHTML(q);
    const set = (id: string, h: string) => { const n = el.querySelector<HTMLElement>('#' + id); if (n) n.innerHTML = h; };
    set('rvb-ro-rp', info.rp); set('rvb-ro-mix', info.mix); set('rvb-ro-rental', info.rental);
    set('rvb-res', rvbResultsHTML(input));
    const reset = el.querySelector<HTMLButtonElement>('#rvb-reset'); if (reset) reset.disabled = !Object.keys(input).length;
  };
  const redraw = () => { const y = el.scrollTop; el.innerHTML = renderRvb(); bindRvb(el); el.scrollTop = y; };
  const update = (t: HTMLElement) => {
    if (t.id === 'rvb-real') { _rvbUi.real = (t as HTMLInputElement).checked; return refresh(); }
    const k = t.dataset.rvb as keyof RvbSimple | undefined; if (!k) return;
    const input = rvbRead() as Record<string, unknown>, v = _rvbReadField(t as HTMLInputElement);
    if (v === undefined) delete input[k]; else input[k] = v;
    rvbWrite(input as Partial<RvbSimple>);
    if (k === 'withRental') redraw(); else refresh();
  };
  el.addEventListener('input', e => { const t = e.target as HTMLElement; if (timer) clearTimeout(timer); timer = setTimeout(() => update(t), 250); });
  el.addEventListener('change', e => { const t = e.target as HTMLElement; if (timer) clearTimeout(timer); update(t); });
  // Part en risqué : en % ou en € (la valeur est convertie pour garder la même répartition)
  el.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-rvb-mode]'); if (!b) return;
    const mode = b.dataset.rvbMode === 'amt' ? 'amt' : 'pct', input = rvbRead(), q = rvbSimple(input);
    if (mode === q.riskyMode) return;
    const w = rvbMix(q).w;
    rvbWrite({ ...input, riskyMode: mode, riskyVal: mode === 'amt' ? Math.round(q.apport * w) : Math.round(w * 1000) / 10 });
    redraw();
  });
  el.querySelector<HTMLButtonElement>('#rvb-reset')?.addEventListener('click', () => {
    openConfirm('Revenir aux valeurs par défaut ? Les informations que vous avez saisies dans le simulateur seront effacées.', () => {
      try { localStorage.removeItem(RVB_KEY()); } catch (e) {}
      redraw();
      toast('Valeurs par défaut rétablies');
    }, 'Effacer');
  });
}

// Ouverture : conteneur créé au premier passage, écran dessiné puis affiché
function openRvb() {
  let el = document.getElementById('s-rvb');
  if (!el) {
    const ref = document.getElementById('s-immo'); if (!ref || !ref.parentElement) return;
    el = document.createElement('div'); el.id = 's-rvb'; el.className = 'screen no-nav';
    ref.parentElement.appendChild(el);
  }
  el.innerHTML = renderRvb();
  bindRvb(el);
  go('rvb');
}
// Entrée dans Immo & crédits (une ligne dans immo.ts) ; clic délégué au document
function rvbEntryHTML() {
  return `<button type="button" class="rvb-entry tap" data-rvb-open="1"><span><b>Acheter ou placer ?</b><span class="t-sm">Simulateur : résidence principale ou bourse, et investissement locatif</span></span><span aria-hidden="true">›</span></button>`;
}
document.addEventListener('click', e => { if ((e.target as HTMLElement | null)?.closest?.('[data-rvb-open]')) openRvb(); });
