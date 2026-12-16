// Écran « Acheter, louer ou investir ? » : simulateur isolé, ouvert depuis Immo & crédits. Calculs : js/features/rent-vs-buy-calc.ts.
// L'écran crée lui-même son conteneur (#s-rvb) et se dessine avant d'être affiché : rien à déclarer dans la page ni dans la navigation.
// Hypothèses enregistrées sous patrimoine-rvb-real / patrimoine-rvb-demo (seulement ce qui diffère des valeurs par défaut).
// Dépend, À L'APPEL seulement, de S, go, back, backBarHTML, openConfirm, toast, esc, localStorage.

const RVB_KEY = () => 'patrimoine-rvb-' + (S.isDemo ? 'demo' : 'real');
const _rvbUi = { real: false };   // hors sauvegarde : montants en euros d'aujourd'hui (inflation déduite)

function rvbRead(): RvbInput {
  try { const v = JSON.parse(localStorage.getItem(RVB_KEY()) || '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch (e) { return {}; }
}
function rvbWrite(input: RvbInput) {
  const diff: Record<string, unknown> = {};
  (Object.keys(input) as (keyof RvbParams)[]).forEach(k => { if (input[k] !== undefined && input[k] !== (RVB_DEFAULTS as Record<string, unknown>)[k]) diff[k] = input[k]; });
  try { if (Object.keys(diff).length) localStorage.setItem(RVB_KEY(), JSON.stringify(diff)); else localStorage.removeItem(RVB_KEY()); return true; }
  catch (e) { toast('Enregistrement impossible : ' + ((e as { message?: string } | null)?.message || 'erreur')); return false; }
}

// Champs : [clé, libellé, unité, pas] ; 'sel:' liste de choix ; 'chk' case à cocher
type RvbField = [keyof RvbParams, string, string, number | string];
const RVB_GROUPS: { t: string; sub?: string; f: RvbField[] }[] = [
  { t: 'Votre situation', f: [
    ['horizon', 'Horizon', 'ans', 1], ['savings', 'Épargne de départ', '€', 1000], ['income', 'Revenus nets du foyer', '€/mois', 100],
    ['tmi', "Tranche marginale d'imposition", 'sel:0,11,30,41,45', ''], ['couple', 'Imposition commune (couple)', 'chk', ''],
    ['budget', 'Budget logement fixé (0 = le plus cher des trois)', '€/mois', 50], ['investShare', "Part de l'écart réellement placée", '%', 5],
    ['inflation', 'Inflation', '%/an', 0.1], ['sellAtEnd', "Tout vendre à l'horizon (frais et impôts de sortie)", 'chk', ''] ] },
  { t: 'Acheter sa résidence principale', f: [
    ['rpPrice', 'Prix du logement', '€', 5000], ['rpNotary', 'Frais de notaire', '%', 0.1], ['rpWorks', 'Travaux', '€', 1000],
    ['rpDown', 'Apport', '€', 1000], ['rpRate', 'Taux du crédit', '%', 0.05], ['rpYears', 'Durée du crédit', 'ans', 1], ['rpIns', 'Assurance emprunteur', '% du capital/an', 0.01],
    ['rpGuarantee', 'Caution', '% du prêt', 0.1], ['rpFileFees', 'Frais de dossier', '€', 100],
    ['rpTax', 'Taxe foncière', '€/an', 50], ['rpCondo', 'Charges de copropriété', '€/an', 50], ['rpHomeIns', 'Assurance habitation', '€/an', 10],
    ['rpUpkeep', 'Entretien', '% de la valeur/an', 0.1], ['rpGrowth', "Prix de l'immobilier", '%/an', 0.1], ['costGrowth', 'Hausse des charges', '%/an', 0.1] ] },
  { t: 'Rester locataire', f: [
    ['rent', 'Loyer charges comprises', '€/mois', 10], ['rentGrowth', 'Hausse des loyers (IRL)', '%/an', 0.1], ['tenantIns', 'Assurance habitation', '€/an', 10] ] },
  { t: 'Investir dans un locatif', sub: 'Scénario 3 : vous restez locataire et achetez un bien à louer.', f: [
    ['lPrice', 'Prix du bien', '€', 5000], ['lNotary', 'Frais de notaire', '%', 0.1], ['lWorks', 'Travaux', '€', 1000], ['lFurniture', 'Meubles (location meublée)', '€', 500],
    ['lDown', 'Apport', '€', 1000], ['lRate', 'Taux du crédit', '%', 0.05], ['lYears', 'Durée du crédit', 'ans', 1], ['lIns', 'Assurance emprunteur', '% du capital/an', 0.01],
    ['lGuarantee', 'Caution', '% du prêt', 0.1], ['lFileFees', 'Frais de dossier', '€', 100],
    ['lRent', 'Loyer perçu hors charges', '€/mois', 10], ['lVacancy', 'Vacance locative', '%', 0.5], ['lMgmt', 'Gestion par une agence', '% des loyers', 0.5], ['lGli', 'Garantie loyers impayés', '% des loyers', 0.1],
    ['lPno', 'Assurance propriétaire non occupant', '€/an', 10], ['lTax', 'Taxe foncière', '€/an', 50], ['lCondo', 'Charges non récupérables', '€/an', 50],
    ['lUpkeep', 'Entretien', '% de la valeur/an', 0.1], ['lCfe', 'CFE (meublé)', '€/an', 10], ['lAccountant', 'Comptable (LMNP au réel)', '€/an', 10], ['lGrowth', 'Prix de ce bien', '%/an', 0.1],
    ['regime', 'Régime fiscal', 'sel:nue-micro,nue-reel,jeanbrun,lmnp-micro,lmnp-reel', ''], ['landShare', 'Part du terrain (non amortissable)', '%', 1],
    ['jbRate', 'Jeanbrun : taux d\'amortissement', '%', 0.5], ['jbCap', 'Jeanbrun : plafond annuel', '€', 500],
    ['jbReintegrate', 'Jeanbrun : amortissements réintégrés dans la plus-value à la revente', 'chk', ''] ] },
  { t: 'Placer en bourse', f: [
    ['stockReturn', 'Rendement moyen', '%/an', 0.1], ['stockFees', 'Frais (enveloppe, fonds)', '%/an', 0.05], ['envelope', 'Enveloppe', 'sel:pea,cto,av', ''] ] },
  { t: 'Revente', f: [['saleFees', "Frais de vente (agence, diagnostics)", '% du prix', 0.5], ['ira', 'Indemnités de remboursement anticipé', 'chk', '']] },
];
const RVB_OPTION_LABELS: Record<string, string> = {
  'nue-micro': 'Location nue, micro-foncier', 'nue-reel': 'Location nue, réel (déficit foncier)', jeanbrun: 'Location nue, Jeanbrun (amortissement)',
  'lmnp-micro': 'Meublé (LMNP), micro-BIC', 'lmnp-reel': 'Meublé (LMNP), réel', pea: 'PEA (puis compte-titres au-delà de 150 000 €)', cto: 'Compte-titres', av: 'Assurance-vie',
  '0': '0 %', '11': '11 %', '30': '30 %', '41': '41 %', '45': '45 %',
};

const _rvbEur = (v: number) => new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(Math.round(v));
const _rvbSign = (v: number) => (v >= 0 ? '+' : '−') + _rvbEur(Math.abs(v));
const RVB_COLORS = ['var(--accent)', 'var(--gain)', '#F59E0B'];
const RVB_NAMES = ['Acheter sa résidence', 'Louer et placer', 'Louer et investir dans un locatif'];

function _rvbFieldHTML([k, label, unit, step]: RvbField, p: RvbParams) {
  const v = (p as Record<string, unknown>)[k];
  if (unit === 'chk') return `<label class="rvb-chk"><input type="checkbox" data-rvb="${k}"${v ? ' checked' : ''}> ${label}</label>`;
  if (unit.startsWith('sel:')) return `<div class="form-field"><div class="form-label">${label}</div><select class="form-input" data-rvb="${k}">${unit.slice(4).split(',')
    .map(o => `<option value="${o}"${String(v) === o ? ' selected' : ''}>${esc(RVB_OPTION_LABELS[o] || o)}</option>`).join('')}</select></div>`;
  return `<div class="form-field"><div class="form-label">${label} <span style="font-weight:400;color:var(--text3)">(${unit})</span></div><input class="form-input" type="number" inputmode="decimal" step="${step}" data-rvb="${k}" value="${v}"></div>`;
}

// Courbes du patrimoine net (si tout est vendu) année par année
function _rvbChartSVG(rows: readonly RvbRow[], real: boolean) {
  const W = 340, H = 150, pad = 4, series = [rows.map(r => real ? r.realA : r.netA), rows.map(r => real ? r.realB : r.netB), rows.map(r => real ? r.realC : r.netC)];
  const all = series.flat(), min = Math.min(0, ...all), max = Math.max(...all, 1), n = rows.length;
  const x = (i: number) => pad + (W - 2 * pad) * (n > 1 ? i / (n - 1) : 0), y = (v: number) => H - pad - (H - 2 * pad) * (v - min) / (max - min || 1);
  const lines = series.map((s, j) => `<polyline fill="none" stroke="${RVB_COLORS[j]}" stroke-width="2.2" stroke-linejoin="round" points="${s.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')}"/>`).join('');
  const zero = min < 0 ? `<line x1="0" x2="${W}" y1="${y(0)}" y2="${y(0)}" stroke="var(--border)" stroke-dasharray="3 3"/>` : '';
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Patrimoine net de chaque scénario, année par année">${zero}${lines}</svg>
    <div class="row" style="justify-content:space-between;font-size:10px;color:var(--text3)"><span>an 1</span><span>max. ${_rvbEur(max)}</span><span>an ${n}</span></div>`;
}

function rvbResultsHTML(p: RvbInput) {
  const s = rvbSimulate(p), last = s.last, real = _rvbUi.real, H = s.params.horizon;
  const nets = real ? [last.realA, last.realB, last.realC] : [last.netA, last.netB, last.netC];
  const best = nets.indexOf(Math.max(...nets));
  const cards = nets.map((v, i) => `<div class="rvb-card${i === best ? ' best' : ''}" style="--c:${RVB_COLORS[i]}"><div class="t-sm">${RVB_NAMES[i]}</div><div class="t-num rvb-big">${_rvbEur(v)}</div>${i === best ? '<div class="rvb-tag">en tête</div>' : ''}</div>`).join('');
  const be = s.breakeven == null ? `L'achat ne rattrape pas la location placée en ${H} ans.` : s.breakeven === 1 ? "L'achat est devant la location placée dès la première année." : `L'achat dépasse la location placée à partir de la ${s.breakeven}e année.`;
  const m = (v: number) => _rvbEur(v / 12), f = s.rows[0];
  const sens = rvbSensitivity(p);
  const flags = s.flags.includes('micro-foncier') ? '<div class="t-sm" style="color:var(--loss);margin-top:6px">Loyers au-delà de 15 000 € par an : le micro-foncier n\'est plus possible.</div>' : '';
  const debt = s.debtRatio.rp != null ? `<div class="t-sm" style="margin-top:6px">Taux d'endettement de l'achat : <b>${Math.round(s.debtRatio.rp * 100)} %</b> (repère des banques : 35 %).</div>` : '';
  return `<div class="t-label">Patrimoine net dans ${H} ans${s.params.sellAtEnd ? ', si tout est vendu' : ''}${real ? ", en euros d'aujourd'hui" : ''}</div>
    <div class="rvb-cards">${cards}</div>
    <div class="t-sm" style="margin:8px 0 4px;font-weight:600">${be}</div>
    <div class="rvb-chart">${_rvbChartSVG(s.rows, real)}</div>
    <label class="rvb-chk" style="margin-top:6px"><input type="checkbox" id="rvb-real"${real ? ' checked' : ''}> En euros d'aujourd'hui (inflation de ${String(s.params.inflation).replace('.', ',')} % déduite)</label>
    <div class="t-label" style="margin-top:16px">Le premier mois</div>
    <div class="rvb-table">
      <div><span></span><b>Acheter</b><b>Louer</b><b>Locatif</b></div>
      <div><span>Dépenses de logement</span><span>${m(f.outA)}</span><span>${m(f.outB)}</span><span>${m(f.outC)}</span></div>
      <div><span>Placé en bourse</span><span>${m(f.budget - f.outA)}</span><span>${m(f.budget - f.outB)}</span><span>${m(f.budget - f.outC)}</span></div>
    </div>
    <div class="t-sm" style="margin-top:6px">Mensualité de l'achat : <b>${_rvbEur(s.rp.pmt + s.rp.insM)}</b> assurance comprise, pour ${_rvbEur(s.rp.loan)} empruntés. Coûts qui ne construisent pas de patrimoine : <b>${_rvbEur(s.unrecoverable.buy)}</b>/mois en achetant (intérêts, assurance, taxe, charges, entretien, rendement perdu de l'apport), <b>${_rvbEur(s.unrecoverable.rent)}</b>/mois en louant.</div>
    <div class="t-sm" style="margin-top:6px">Locatif : rendement brut <b>${(s.rental.grossYield * 100).toFixed(1).replace('.', ',')} %</b>, effort d'épargne <b>${_rvbEur(s.rental.effortM)}</b>/mois la première année.</div>
    ${debt}${flags}
    <div class="t-label" style="margin-top:16px">Si une hypothèse change</div>
    <div class="rvb-table rvb-sens">
      <div><span>Écart achat − location placée</span><b>Moins</b><b>Plus</b></div>
      ${sens.lines.map(l => `<div><span>${esc(l.label)} (± ${String(l.step).replace('.', ',')} pt)</span><span class="${l.low.buy >= 0 ? 't-gain' : 't-loss'}">${_rvbSign(l.low.buy)}</span><span class="${l.high.buy >= 0 ? 't-gain' : 't-loss'}">${_rvbSign(l.high.buy)}</span></div>`).join('')}
    </div>
    <div class="t-sm" style="margin-top:6px">Aujourd'hui : ${_rvbSign(sens.base.buy)} pour l'achat, ${_rvbSign(sens.base.rental)} pour le locatif, face à la location placée.</div>`;
}

function renderRvb() {
  const input = rvbRead(), p = { ...RVB_DEFAULTS, ...input } as RvbParams;
  return `${backBarHTML('Immo & crédits')}
  <div class="px" style="padding-top:4px;padding-bottom:110px">
    <div style="font-size:20px;font-weight:800;letter-spacing:-.4px">Acheter, louer ou investir ?</div>
    <div class="t-sm" style="margin:4px 0 12px">Trois scénarios à budget égal : ce qui n'est pas dépensé pour se loger est placé en bourse. Simulation générale, pas un conseil personnalisé.</div>
    <div id="rvb-res">${rvbResultsHTML(input)}</div>
    <div class="t-label" style="margin-top:20px">Hypothèses</div>
    ${RVB_GROUPS.map((g, i) => `<details class="rvb-group"${i === 0 ? ' open' : ''}><summary>${g.t}</summary>${g.sub ? `<div class="t-sm" style="margin:4px 0 8px">${g.sub}</div>` : ''}<div class="rvb-fields">${g.f.map(f => _rvbFieldHTML(f, p)).join('')}</div></details>`).join('')}
    <button class="confirm-cancel" id="rvb-reset" type="button" style="width:100%;height:44px;border-radius:12px;margin-top:12px;font-weight:700"${Object.keys(input).length ? '' : ' disabled'}>Revenir aux valeurs par défaut</button>
    <div class="t-sm" style="margin-top:12px;color:var(--text3)">Règles fiscales vérifiées en décembre 2026 (prélèvements sociaux 17,2 % sur le foncier, 18,6 % sur les revenus du capital ; Jeanbrun ; LMNP ; plus-values immobilières). Non comptés : PTZ, prêts à paliers, travaux imposés par le DPE, revente avant l'horizon, succession, fiscalité suisse des frontaliers.</div>
  </div>`;
}

function _rvbReadField(el: HTMLInputElement | HTMLSelectElement): unknown {
  if (el instanceof HTMLInputElement && el.type === 'checkbox') return el.checked;
  if (el.tagName === 'SELECT') { const v = el.value; return /^\d+$/.test(v) ? Number(v) : v; }
  const n = Number(String(el.value).replace(',', '.'));
  return el.value.trim() === '' || !Number.isFinite(n) ? undefined : n;
}
function bindRvb(el: HTMLElement) {
  el.querySelector<HTMLElement>('#js-back')?.addEventListener('click', back);
  let timer: ReturnType<typeof setTimeout> | null = null;
  const update = (t: HTMLElement) => {
    if (t.id === 'rvb-real') { _rvbUi.real = (t as HTMLInputElement).checked; }
    else {
      const k = t.dataset.rvb as keyof RvbParams | undefined; if (!k) return;
      const input = rvbRead(), v = _rvbReadField(t as HTMLInputElement);
      if (v === undefined) delete input[k]; else (input as Record<string, unknown>)[k] = v;
      if (k === 'horizon' && typeof v === 'number') (input as Record<string, unknown>)[k] = Math.max(1, Math.min(40, Math.round(v)));
      rvbWrite(input);
      const reset = el.querySelector<HTMLButtonElement>('#rvb-reset'); if (reset) reset.disabled = !Object.keys(rvbRead()).length;
    }
    const res = el.querySelector<HTMLElement>('#rvb-res'); if (res) res.innerHTML = rvbResultsHTML(rvbRead());
  };
  el.addEventListener('input', e => { const t = e.target as HTMLElement; if (timer) clearTimeout(timer); timer = setTimeout(() => update(t), 250); });
  el.addEventListener('change', e => { const t = e.target as HTMLElement; if (timer) clearTimeout(timer); update(t); });
  el.querySelector<HTMLButtonElement>('#rvb-reset')?.addEventListener('click', () => {
    openConfirm('Revenir aux valeurs par défaut ? Les hypothèses que vous avez saisies dans le simulateur seront effacées.', () => {
      try { localStorage.removeItem(RVB_KEY()); } catch (e) {}
      el.innerHTML = renderRvb(); bindRvb(el);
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
  return `<button type="button" class="rvb-entry tap" data-rvb-open="1"><span><b>Acheter, louer ou investir ?</b><span class="t-sm">Simulateur : résidence principale, location et bourse, investissement locatif</span></span><span aria-hidden="true">›</span></button>`;
}
document.addEventListener('click', e => { if ((e.target as HTMLElement | null)?.closest?.('[data-rvb-open]')) openRvb(); });
