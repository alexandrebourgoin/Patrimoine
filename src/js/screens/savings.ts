// Écran d'un livret ou compte d'épargne : solde, taux, intérêts estimés, place restante sous le plafond, mouvements.
// Pas de totaux versé / retiré / intérêts en tête (demande de Julien, 26/11) : seul le solde actuel compte.
// Pas de portefeuille ni de titres. Appelé par renderAccount() (js/screens/account.ts) quand isSavingsAccount(acc).
// Règles pures : js/features/savings.ts ; plafond et fiscalité : accEnvelopeHTML (js/screens/account.ts).
// Dépend, À L'APPEL seulement, de S, masked, fmtDate, esc, backBarHTML, accTypeBadgeHTML, toRefCcy, accEnvelopeHTML,
// et des blocs communs de js/screens/account-details.ts (cartes, boutons, « Détails du compte »).

function renderSavingsAccount(acc: AppAccount) {
  const sv = savingsSummary(acc, (v, c) => toRefCcy(v, c));
  const regulated = SAVINGS_RATES[acc.type] != null;
  // Cartes du haut (maquette Livret A) : taux et intérêts estimés sur un an au solde actuel
  const cards = sv.rate != null
    ? `<div class="row gap8" style="margin-top:12px;align-items:stretch">${_accCard('Taux', `${String(sv.rate).replace('.', ',')} %`, regulated ? 'réglementé, net d\'impôt' : 'annuel')}${_accCard('Intérêts / an', `≈ ${masked(sv.yearly!)}`, 'au solde actuel')}</div>`
    : `<div class="t-sm" style="margin-top:8px" id="js-sv-rate">Taux non renseigné : indiquez-le dans « Modifier » pour estimer les intérêts.</div>`;
  const reg = regulated && sv.rate != null && Math.abs(SAVINGS_RATES[acc.type] - sv.rate) > 1e-9
    ? ` Taux réglementé en vigueur depuis le ${fmtDate(SAVINGS_RATES_DATE)} : ${String(SAVINGS_RATES[acc.type]).replace('.', ',')} %.` : '';
  const interest = regulated || TAX_ENVELOPES[acc.type]
    ? `<div class="acc-interest" style="${_ACC_BOX}"><div class="t-label">Intérêts</div><div class="t-sm" style="margin-top:4px">Calculés par quinzaine et versés le 31 décembre.${regulated ? ' Taux révisé au 1er février et au 1er août.' : ''}${reg}</div></div>` : '';
  return `${backBarHTML()}
  <div class="acc-hero">
    <div class="row gap10" style="margin-bottom:6px;align-items:center">
      ${accTypeBadgeHTML(acc.type, 40)}
      <div class="col" style="gap:2px;flex:1;min-width:0">
        <div style="font-size:20px;font-weight:800;letter-spacing:-.5px">${esc(acc.name)}</div>
        <div class="t-sm">${esc(acc.type || '')}${acc.bank ? ' · ' + esc(acc.bank) : ''}</div>
      </div>
    </div>
    <div class="acc-hero-val t-num" id="js-acc-val">${accHeroValHTML(acc)}</div>
    ${cards}
    ${accOptionalCardHTML('lppCardHTML', acc)}
    ${accActionsHTML(acc, true)}
    ${accDetailsHTML(accEnvelopeHTML(acc) + accTypeBlocksHTML(acc) + interest)}
  </div>
  ${typeof lppCardHTML === 'function' && typeof (globalThis as Record<string, unknown>).accDetailsHTML !== 'function' ? `<div class="px">${lppCardHTML(acc)}</div>` : ''}
  <div class="row" style="padding:20px 20px 6px;justify-content:space-between;align-items:center">
    <div class="t-section">Mouvements</div>
    <div id="js-mcnt" style="font-size:12px;font-weight:600;color:var(--text2)"></div>
  </div>
  <div id="js-moves"></div>`;
}
