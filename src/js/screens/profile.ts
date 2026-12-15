// Écran « Profil » : informations personnelles (nom, année de naissance, résidence fiscale, frontalier) puis profil investisseur
// (questionnaire → profil → allocation cible conseillée) ; écran « Règles de base » (règles vérifiées sur le patrimoine + pyramide).
// Calculs : js/features/risk-profile.ts (purs).
// Enregistrés dans S.user (sauvegardé avec les comptes) : name, birthYear, taxResidence, workCountry ;
// « Frontalier » n'est pas saisi : il se déduit d'un pays de travail différent de la résidence fiscale (profileCrossBorder). profil dans S.user.risk ;
// allocation cible dans S.targets. L'année de naissance est la même pour les deux parties (ex. disponibilité du 3a, transmission).

// hors sauvegarde : brouillon du questionnaire en cours (étape et réponses), gardé si on quitte l'écran et qu'on y revient
const _rp: { step: number; draft: Partial<RiskAnswers>; err: string } = { step: -1, draft: {}, err: '' };
const _RP_STEPS = 5;   // 0 : année de naissance · 1-3 : questions à choix · 4 : dépenses du mois

// Accueil « À surveiller » : profil que l'âge a fait baisser depuis son enregistrement (js/features/risk-profile.ts)
if (typeof HOME_WATCH !== 'undefined') HOME_WATCH.riskProfile = () => {
  const d = S.user && S.user.risk ? riskProfileDrift(S.user.risk, _dayKey(Date.now())) : null;
  return d ? [{ level: 'info', go: 'profile', text: 'Profil investisseur à revoir', sub: `Avec votre âge : ${d.from.label} → ${d.to.label}` }] : [];
};

function _rpToday() { return _dayKey(Date.now()); }
function _rpRecord(): RiskProfileRecord | null {
  const r = S.user && S.user.risk;
  return r && riskProfileById(r.id) && !riskAnswersError(r, _rpToday()) ? r : null;
}

function _rpProgress(step: number) {
  return `<div class="rp-progress" aria-label="Question ${step + 1} sur ${_RP_STEPS}">${Array.from({ length: _RP_STEPS }, (_, i) => `<span class="${i <= step ? 'on' : ''}"></span>`).join('')}</div>
    <div class="t-sm" style="margin:8px 0 4px">Question ${step + 1} sur ${_RP_STEPS}</div>`;
}
function _rpNav(step: number, nextLabel = 'Suivant', canSkip = false) {
  return `<div class="rp-nav">${step > 0 ? '<button class="rp-btn ghost" id="rp-prev">Précédent</button>' : '<span></span>'}
    <button class="rp-btn" id="rp-next">${nextLabel}</button></div>
    ${canSkip ? '<button class="syn-link" id="rp-skip" style="display:block;margin:8px auto 0">Passer cette question</button>' : ''}`;
}

function _rpQuestionHTML(step: number) {
  const d = _rp.draft;
  let body = '';
  if (step === 0) {
    body = `<h2 class="rp-q">Quelle est votre année de naissance ?</h2>
      <p class="t-sm rp-why">Plus on approche de la retraite, moins on garde d'actifs risqués : l'âge plafonne votre profil.</p>
      <input class="form-input rp-input" id="rp-year" type="number" inputmode="numeric" min="1900" max="2100" placeholder="ex : 1985" value="${d.birthYear || ''}">`;
  } else if (step <= 3) {
    const q = RISK_QUESTIONS[step - 1], cur = d[q.key];
    body = `<h2 class="rp-q">${esc(q.title)}</h2>
      <div class="rp-opts" role="radiogroup">${q.options.map(([t, s], i) => `<label class="rp-opt${cur === i ? ' on' : ''}">
        <input type="radio" name="rp-${q.key}" value="${i}" ${cur === i ? 'checked' : ''}><span><b>${esc(t)}</b><span class="t-sm">${esc(s)}</span></span></label>`).join('')}</div>`;
  } else {
    body = `<h2 class="rp-q">Combien dépensez-vous par mois, environ ?</h2>
      <p class="t-sm rp-why">Loyer ou crédit, courses, factures… Sert à vérifier votre épargne de précaution (3 à 6 mois de dépenses). Facultatif.</p>
      <input class="form-input rp-input" id="rp-spend" type="number" inputmode="decimal" min="0" step="50" placeholder="ex : 2500" value="${d.spending != null ? d.spending : ''}">`;
  }
  return `${_rpProgress(step)}${body}
    ${_rp.err ? `<div class="rp-err" role="alert">${esc(_rp.err)}</div>` : ''}
    ${_rpNav(step, step === _RP_STEPS - 1 ? 'Voir mon profil' : 'Suivant', step === _RP_STEPS - 1)}`;
}

function _rpAllocRows(alloc: Record<string, number>) {
  const rows: [string, string, string][] = [['Cash', 'Liquidités', 'Livrets, compte courant'], ['Fonds euros', 'Fonds euros', 'Assurance-vie, capital garanti'],
    ['Obligation', 'Obligations', 'Fonds obligataires'], ['ETF', 'ETF / Fonds', 'Indices larges, déjà diversifiés'], ['Action', 'Actions', 'Titres en direct'], ['Crypto', 'Crypto', 'Spéculatif']];
  return rows.filter(([k]) => alloc[k] > 0).map(([k, l, s]) => `<div class="rp-alloc-row"><i style="background:${_rpColor(k)}"></i>
    <span class="flex1">${l}<br><span class="t-sm">${s}</span></span><b class="t-num">${alloc[k]} %</b></div>`).join('');
}
function _rpColor(k: string) {
  return ({ Cash: '#C084FC', 'Fonds euros': '#A78BFA', Obligation: '#7C8CF8', ETF: '#00C2CB', Action: 'var(--accent)', Crypto: '#F5A524' } as Record<string, string>)[k] || 'var(--text2)';
}

function _rpResultHTML(rec: RiskAnswers, saved: boolean) {
  const r = riskProfileResult(rec, _rpToday()), alloc = riskAllocation(r.profile.id);
  const why = r.reason === 'age' ? `Vos réponses donnaient <b>${r.scored.label}</b> ; à ${r.age} ans, on garde au plus <b>${r.cap} %</b> d'actifs risqués (règle « 110 − âge »).`
    : r.reason === 'horizon' ? `Vos réponses donnaient <b>${r.scored.label}</b> ; comme vous pouvez avoir besoin de cet argent d'ici 2 ans, on reste prudent.` : '';
  const scale = RISK_PROFILES.map(p => `<span class="${p.id === r.profile.id ? 'on' : ''}">${p.label}</span>`).join('');
  const custom = saved && synTargetsDefined(S.targets) && !riskIsSuggested(S.targets, r.profile.id);
  return `<div class="wl-card">
      <div class="t-sm">Votre profil</div>
      <div class="rp-profile">${r.profile.label}</div>
      <div class="rp-scale">${scale}</div>
      <p class="rp-text">${r.profile.text}${why ? '<br>' + why : ''}</p>
    </div>
    <div class="syn-card">
      <div class="syn-label" style="display:flex;justify-content:space-between"><span>Allocation cible conseillée</span><span style="color:var(--text)">${r.profile.risky} % risqués</span></div>
      ${_rpAllocRows(alloc)}
    </div>
    <div class="px" style="display:flex;flex-direction:column;gap:8px;margin-bottom:10px">
      ${custom ? '<div class="t-sm" style="text-align:center">Votre allocation cible actuelle est personnalisée.</div>' : ''}
      <button class="rp-btn" id="rp-apply">${saved && !custom && synTargetsDefined(S.targets) ? 'Allocation cible déjà appliquée ✓' : 'Utiliser cette allocation cible'}</button>
      <button class="syn-link" id="rp-custom" style="min-height:44px">Je préfère la personnaliser</button>
      ${saved ? '<button class="syn-link" id="rp-restart" style="min-height:44px;color:var(--text2)">Refaire le questionnaire</button>' : ''}
    </div>
    <button class="syn-fold syn-fold-btn" id="rp-basics"><span><b>Les règles de base</b><br><span class="t-sm">Épargne de précaution, pyramide du patrimoine…</span></span></button>
    <p class="t-sm px" style="margin:0 0 24px">Indication générale, pas un conseil en investissement personnalisé.</p>`;
}

// Résidences fiscales proposées (code pays ISO)
const PROFILE_TAX_RESIDENCES: readonly [string, string][] = [['FR', 'France'], ['CH', 'Suisse'], ['BE', 'Belgique'], ['LU', 'Luxembourg'], ['DE', 'Allemagne'], ['IT', 'Italie'], ['OTHER', 'Autre pays']];
// Frontalier : travaille dans un autre pays que celui de sa résidence fiscale (les deux connus, « Autre pays » exclu)
function profileCrossBorder(u?: Partial<AppState['user']> | null) {
  const r = u && u.taxResidence, w = u && u.workCountry;
  return !!(r && w && r !== 'OTHER' && w !== 'OTHER' && r !== w);
}
function _pfCountryOpts(sel?: string) {
  return `<option value=""${sel ? '' : ' selected'}>À choisir</option>` + PROFILE_TAX_RESIDENCES.map(([c, l]) => `<option value="${c}"${sel === c ? ' selected' : ''}>${l}</option>`).join('');
}
function _pfCrossNote(u: Partial<AppState['user']>) {
  if (!profileCrossBorder(u)) return '';
  const name = (c?: string) => (PROFILE_TAX_RESIDENCES.find(x => x[0] === c) || ['', ''])[1];
  return `Frontalier : résidence fiscale en ${name(u.taxResidence)}, travail en ${name(u.workCountry)}.`;
}
function _pfYearOk(y: number) { const now = Number(_rpToday().slice(0, 4)); return Number.isInteger(y) && y >= now - 110 && y <= now - 15; }
function _pfPersonalHTML() {
  const u = (S.user || {}) as AppState['user'];
  const by = u.birthYear || (u.risk && u.risk.birthYear) || '';
  return `<div class="syn-card pf-perso">
      <div class="syn-label">Informations personnelles</div>
      <label class="pf-row"><span>Nom</span><input class="form-input" id="pf-name" value="${esc(u.name || '')}" placeholder="Votre nom" autocomplete="name"></label>
      <label class="pf-row"><span>Année de naissance</span><input class="form-input" id="pf-year" type="number" inputmode="numeric" min="1900" max="2100" placeholder="ex : 1985" value="${by}"></label>
      <label class="pf-row"><span>Résidence fiscale</span><select class="form-input" id="pf-res">${_pfCountryOpts(u.taxResidence)}</select></label>
      <label class="pf-row"><span>Pays de travail</span><select class="form-input" id="pf-work">${_pfCountryOpts(u.workCountry)}</select></label>
      <div class="t-sm pf-cross" id="pf-cross"${profileCrossBorder(u) ? '' : ' hidden'} style="margin-top:4px;font-weight:700">${_pfCrossNote(u)}</div>
      <div class="t-sm" style="margin-top:6px">Servent aux règles des comptes (disponibilité du 3e pilier, transmission de l'assurance-vie) et au profil investisseur. Restent sur cet appareil et dans vos sauvegardes.</div>
    </div>`;
}

// Préférences : devise d'affichage (Réglages › Devise la propose aussi tant que les deux écrans coexistent)
const PROFILE_CURRENCIES: readonly string[] = ['EUR', 'USD', 'CHF'];
function _pfPrefsHTML() {
  const cur = S.currency || 'EUR';
  return `<div class="syn-card pf-perso" style="margin-top:12px">
      <div class="syn-label">Préférences</div>
      <div class="pf-row"><span>Devise</span><div class="cur-opts" role="group" aria-label="Devise d'affichage">${PROFILE_CURRENCIES.map(c => `<button type="button" class="cur-opt tap${cur === c ? ' on' : ''}" data-pf-cur="${c}">${c}</button>`).join('')}</div></div>
      <div class="t-sm" style="margin-top:6px">Tous les totaux sont affichés dans cette devise ; chaque compte garde la sienne.</div>
    </div>`;
}
// Change la devise d'affichage : la fonction des Réglages si elle existe (conversion de l'historique), sinon le changement simple
function profileSetCurrency(ccy: string) {
  if (!PROFILE_CURRENCIES.includes(ccy) || ccy === (S.currency || 'EUR')) return;
  const g = globalThis as { appCurrencySet?: (c: string) => void };
  if (typeof g.appCurrencySet === 'function') { g.appCurrencySet(ccy); return; }
  S.currency = ccy; refreshMain(); toast('Devise : ' + ccy);
}

function renderProfile() {
  const rec = _rpRecord();
  const head = backBarHTML('Retour') + `<div class="module-sub" style="padding-top:4px"><b style="font-size:20px;color:var(--text)">${navLabel('profile')}</b></div>`;
  if (_rp.step >= 0 && _rp.step < _RP_STEPS) return head + `<div class="px rp-wrap">${_rpQuestionHTML(_rp.step)}</div>`;
  if (_rp.step === _RP_STEPS) return head + _rpResultHTML(_rp.draft as RiskAnswers, false);
  const inv = '<div class="t-section px" style="margin:18px 0 8px">Profil investisseur</div>';
  if (rec) return head + _pfPersonalHTML() + _pfPrefsHTML() + inv + _rpResultHTML(rec, true);
  return head + _pfPersonalHTML() + _pfPrefsHTML() + inv + `<div class="px rp-wrap">
    <h2 class="rp-q">Quel investisseur êtes-vous ?</h2>
    <p class="rp-text">5 questions, une minute : votre âge, quand vous aurez besoin de votre argent et comment vous vivez les baisses. On en déduit votre profil et une <b>allocation cible</b> conseillée, que vous pouvez ensuite personnaliser.</p>
    <p class="t-sm">Pas de question de connaissances : seulement votre tolérance au risque.</p>
    <button class="rp-btn" id="rp-start" style="margin-top:16px;width:100%">Commencer</button>
    <button class="syn-link" id="rp-basics" style="display:block;margin:14px auto 0;min-height:44px">Lire d'abord les règles de base</button></div>`;
}

// Lit l'étape affichée dans le brouillon → message d'erreur ou ''
function _rpReadStep(el: HTMLElement) {
  const d = _rp.draft, step = _rp.step;
  if (step === 0) {
    const y = Number((el.querySelector<HTMLInputElement>('#rp-year')?.value || '').trim());
    d.birthYear = Number.isInteger(y) && y > 0 ? y : undefined;
    const now = Number(_rpToday().slice(0, 4));
    return d.birthYear && d.birthYear >= now - 110 && d.birthYear <= now - 15 ? '' : 'Indiquez votre année de naissance (4 chiffres)';
  }
  if (step <= 3) {
    const q = RISK_QUESTIONS[step - 1], c = el.querySelector<HTMLInputElement>(`input[name="rp-${q.key}"]:checked`);
    if (c) d[q.key] = Number(c.value);
    return Number.isInteger(d[q.key]) ? '' : 'Choisissez une réponse';
  }
  const raw = (el.querySelector<HTMLInputElement>('#rp-spend')?.value || '').trim().replace(',', '.');
  if (!raw) { delete d.spending; return ''; }
  const v = Number(raw);
  if (!(Number.isFinite(v) && v >= 0)) return 'Les dépenses du mois doivent être un montant positif';
  d.spending = v;
  return '';
}

function _rpSave(rec: RiskAnswers) {
  const r = riskProfileResult(rec, _rpToday());
  S.user = { ...S.user, birthYear: rec.birthYear, risk: { ...rec, id: r.profile.id, at: _rpToday() } };
  return r;
}

SCREEN_BIND.profile = function (el) {
  const rer = () => renderScreen('profile');
  el.querySelector<HTMLElement>('#js-back')?.addEventListener('click', back);
  el.querySelector<HTMLButtonElement>('#rp-start')?.addEventListener('click', () => {
    if (S.user && S.user.birthYear && !_rp.draft.birthYear) _rp.draft.birthYear = S.user.birthYear;   // déjà saisie dans les informations personnelles
    _rp.step = 0; _rp.err = ''; rer();
  });
  // Informations personnelles : enregistrées à chaque modification. L'année de naissance est reportée dans le profil investisseur.
  const setUser = (patch: Partial<AppState['user']>, msg: string) => { S.user = { ...S.user, ...patch }; saveData(); toast(msg); };
  el.querySelector<HTMLInputElement>('#pf-name')?.addEventListener('change', e => { setUser({ name: (e.target as HTMLInputElement).value.trim() }, 'Nom mis à jour'); });
  el.querySelector<HTMLInputElement>('#pf-year')?.addEventListener('change', e => {
    const raw = (e.target as HTMLInputElement).value.trim(), y = Number(raw);
    if (!raw) { const u = { ...S.user }; delete u.birthYear; S.user = u; saveData(); toast('Année de naissance effacée'); return; }
    if (!_pfYearOk(y)) { toast('Indiquez votre année de naissance (4 chiffres)'); return; }
    const risk = S.user.risk ? { ...S.user.risk, birthYear: y } : undefined;
    setUser(risk ? { birthYear: y, risk: { ...risk, id: riskProfileResult(risk, _rpToday()).profile.id } } : { birthYear: y }, 'Année de naissance enregistrée');
    rer();
  });
  el.querySelectorAll<HTMLButtonElement>('[data-pf-cur]').forEach(b => b.addEventListener('click', () => { profileSetCurrency(b.dataset.pfCur || ''); rer(); }));
  // Résidence fiscale et pays de travail : la mention « Frontalier » se met à jour sans redessiner l'écran
  const cross = () => { const n = el.querySelector<HTMLElement>('#pf-cross'); if (n) { n.textContent = _pfCrossNote(S.user); n.hidden = !profileCrossBorder(S.user); } };
  el.querySelector<HTMLSelectElement>('#pf-res')?.addEventListener('change', e => { setUser({ taxResidence: (e.target as HTMLSelectElement).value || undefined }, 'Résidence fiscale enregistrée'); cross(); });
  el.querySelector<HTMLSelectElement>('#pf-work')?.addEventListener('change', e => { setUser({ workCountry: (e.target as HTMLSelectElement).value || undefined }, 'Pays de travail enregistré'); cross(); });
  el.querySelector<HTMLButtonElement>('#rp-restart')?.addEventListener('click', () => {
    const r = _rpRecord(); _rp.draft = r ? { birthYear: r.birthYear, horizon: r.horizon, reaction: r.reaction, loss: r.loss, spending: r.spending } : {};
    _rp.step = 0; _rp.err = ''; rer();
  });
  el.querySelectorAll<HTMLElement>('#rp-basics').forEach(b => b.addEventListener('click', () => go('basics')));
  // Toucher une réponse passe tout de suite à la question suivante (un geste de moins), même si elle était déjà cochée
  el.querySelectorAll<HTMLInputElement>('.rp-opt input').forEach(i => i.addEventListener('click', () => {
    el.querySelectorAll('.rp-opt').forEach(l => l.classList.toggle('on', l.contains(i)));
    _rp.err = _rpReadStep(el); if (!_rp.err) { _rp.step++; rer(); }
  }));
  el.querySelector<HTMLButtonElement>('#rp-prev')?.addEventListener('click', () => { _rpReadStep(el); _rp.err = ''; _rp.step = Math.max(0, _rp.step - 1); rer(); });
  const next = () => { _rp.err = _rpReadStep(el); if (!_rp.err) _rp.step++; rer(); };
  el.querySelector<HTMLButtonElement>('#rp-next')?.addEventListener('click', next);
  el.querySelectorAll<HTMLInputElement>('.rp-input').forEach(i => i.addEventListener('keydown', e => { if (e.key === 'Enter') next(); }));
  el.querySelector<HTMLButtonElement>('#rp-skip')?.addEventListener('click', () => { delete _rp.draft.spending; _rp.err = ''; _rp.step++; rer(); });
  // Résultat : appliquer (après confirmation si une allocation personnalisée serait remplacée) ou personnaliser
  const finish = () => { _rp.step = -1; _rp.draft = {}; };
  el.querySelector<HTMLButtonElement>('#rp-apply')?.addEventListener('click', () => {
    const rec = _rp.step === _RP_STEPS ? _rp.draft as RiskAnswers : _rpRecord();
    if (!rec) return;
    const id = riskProfileResult(rec, _rpToday()).profile.id;
    const apply = () => {
      _rpSave(rec); S.targets = { ...riskAllocation(id), set: true }; saveData(); finish();
      toast('Allocation cible enregistrée ✓'); go('analysis');
    };
    if (synTargetsDefined(S.targets) && !riskIsSuggested(S.targets, id)) openConfirm("Remplacer votre allocation cible actuelle par celle conseillée ?", apply, 'Remplacer');
    else apply();
  });
  el.querySelector<HTMLButtonElement>('#rp-custom')?.addEventListener('click', () => {
    const rec = _rp.step === _RP_STEPS ? _rp.draft as RiskAnswers : _rpRecord();
    if (!rec) return;
    const r = _rpSave(rec); saveData(); finish();
    // La saisie de la Synthèse part de l'allocation actuelle si elle est personnalisée, sinon de celle conseillée
    if (!synTargetsDefined(S.targets) || riskIsSuggested(S.targets, r.profile.id)) _syn.prefill = riskAllocation(r.profile.id);
    _syn.edit = true; _syn.tgt = true; go('analysis');
  });
};

// ── Écran « Règles de base » ──
function _rpRuleIcon(ok: boolean | null) {
  return `<span class="rp-rule-ic ${ok === true ? 'ok' : ok === false ? 'warn' : 'info'}" aria-hidden="true">${ok === true ? '✓' : ok === false ? '!' : 'i'}</span>`;
}
function renderBasics() {
  const d = analysisNow(), today = _rpToday(), rec = _rpRecord();
  const props = wealthProperties(imRead(), today).map(({ p, c }) => ({ kind: p.kind, net: c.myValue - c.myDebt }));
  const positions: { name: string; value: number; diversified: boolean }[] = [];
  d.accs.forEach(a => (a.holdings || []).forEach(h => {
    const v = Number(h.valueRef ?? h.value) * accShare(a);
    if (v > 0) positions.push({ name: h.name || h.ticker || '', value: v, diversified: h.type !== 'Action' && h.type !== 'Crypto' && accPocket(a) !== 'Crypto' });
  }));
  const rules = riskRules({ byAsset: d.byAsset, liquid: Math.max(0, d.byAsset.Cash || 0), spending: rec?.spending, horizon: rec?.horizon, positions });
  const pyr = riskPyramid(d.byAsset, props);
  const widths = [46, 64, 82, 100], colors = ['#F5A524', 'var(--accent)', '#A78BFA', 'var(--gain)'];
  const pyramid = pyr.levels.map((l, i) => `<div class="rp-pyr-lvl" style="width:${widths[i]}%;background:${colors[i]}">
      <b>${l.label} · ${pyr.total > 0 ? l.pct.toFixed(0) + ' %' : '—'}</b><span>${l.desc}</span>${pyr.total > 0 ? `<span class="t-num">${masked(l.value)}</span>` : ''}</div>`).join('');
  const warns = rules.filter(r => r.ok === false).length;
  return backBarHTML('Retour') + `<div class="module-sub" style="padding-top:4px"><b style="font-size:20px;color:var(--text)">Les règles de base</b><br>${warns ? `${warns} point${warns > 1 ? 's' : ''} à surveiller` : 'Votre patrimoine respecte les règles de base'}</div>
    <div class="syn-card">
      <div class="syn-label">Votre patrimoine face aux règles</div>
      ${rules.map(r => `<div class="rp-rule">${_rpRuleIcon(r.ok)}<span><b>${esc(r.title)}</b><br><span class="t-sm">${esc(r.text)}</span></span></div>`).join('')}
      ${rec ? '' : '<button class="syn-link" id="rp-go-profile" style="margin-top:6px">Faire le questionnaire du profil ›</button>'}
    </div>
    <div class="syn-card">
      <div class="syn-label">La pyramide du patrimoine</div>
      <div class="rp-pyr" role="img" aria-label="Pyramide du patrimoine : ${pyr.levels.map(l => `${l.label} ${l.pct.toFixed(0)} %`).join(', ')}">${pyramid}</div>
      <p class="t-sm" style="margin:10px 0 0">On construit du bas vers le haut : d'abord la sécurité, puis la stabilité, ensuite la croissance, et la spéculation en dernier, avec de l'argent qu'on peut se permettre de perdre. L'immobilier compte net de ses crédits : votre résidence en Stabilité, le locatif et les SCPI en Croissance.</p>
    </div>
    <div class="syn-card">
      <div class="syn-label">Les réflexes qui valent pour presque tout le monde</div>
      <ol class="rp-list">
        <li><b>Une épargne de précaution d'abord</b> : 3 à 6 mois de dépenses sur un livret, disponibles tout de suite.</li>
        <li><b>Investir l'argent dont on n'a pas besoin avant 5 ans</b> : la Bourse monte sur le long terme, pas chaque année.</li>
        <li><b>Diversifier</b> : un ETF sur un indice large plutôt que quelques actions ; aucune ligne au-delà de 10 à 15 %.</li>
        <li><b>Limiter le spéculatif</b> à 5 à 10 % du patrimoine (crypto, titres très risqués).</li>
        <li><b>Investir régulièrement</b> plutôt que chercher le bon moment : un investissement programmé lisse les prix d'achat.</li>
        <li><b>Surveiller les frais</b> : 1 % de frais par an retire près de 30 % du gain sur 30 ans (à 7 % de rendement annuel).</li>
      </ol>
    </div><div style="height:24px"></div>`;
}
SCREEN_BIND.basics = function (el) {
  el.querySelector<HTMLElement>('#js-back')?.addEventListener('click', back);
  el.querySelector<HTMLButtonElement>('#rp-go-profile')?.addEventListener('click', () => go('profile'));
};
