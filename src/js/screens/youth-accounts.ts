// Comptes « jeunes » : PEA jeune et Livret Jeune. Règles vérifiées le 15/12/2026 :
//   - PEA jeune (CMF L221-30, service-public F2385) : un majeur rattaché au foyer fiscal de ses parents (18-21 ans, 25 ans s'il
//     est étudiant) peut verser au plus 20 000 € tant que dure le rattachement ; ensuite le plan devient un PEA classique
//     (150 000 €), avec la même ancienneté. Ce n'est pas un autre produit : c'est un PEA, coché « PEA jeune ».
//   - Livret Jeune (CMF L221-24 et suivants) : 12 à 25 ans ; à clôturer au plus tard le 31 décembre de l'année des 25 ans.
// Données (enregistrées avec les comptes, donc sauvegardées) : acc.peaYoung (case PEA jeune), acc.holderBirthYear (année de
// naissance du titulaire, utile quand le livret est celui d'un enfant). À défaut, l'année de naissance du Profil, si elle existe.
// Affichage : accYouthHTML(acc), appelé en bas de la carte « Enveloppe fiscale » (accEnvelopeHTML, js/screens/account.ts).

interface AppAccount { peaYoung?: boolean; holderBirthYear?: number }

const PEA_TYPE = "Plan d'Épargne en Actions (PEA)";
const LIVRET_JEUNE_TYPE = 'Livret Jeune';
const PEA_YOUNG_CEILING = 20000;

// Plafond de versements d'un compte : 20 000 € pour un PEA coché « PEA jeune », sinon le plafond de la règle
function youthCeiling(acc: { type?: string; peaYoung?: boolean } | null | undefined, ceiling: number) {
  return acc && acc.type === PEA_TYPE && acc.peaYoung ? PEA_YOUNG_CEILING : ceiling;
}

// Année de naissance du titulaire : celle du compte, sinon celle du Profil (si elle laisse le compte possible), sinon null
function youthBirthYear(acc: { holderBirthYear?: number } | null | undefined, profileYear: number | null, maxAge: number, year: number) {
  const own = Number(acc && acc.holderBirthYear);
  if (Number.isInteger(own) && own > 1900) return { year: own, fromProfile: false };
  if (profileYear && year - profileYear <= maxAge) return { year: profileYear, fromProfile: true };
  return null;
}

// État d'un Livret Jeune selon l'année de naissance du titulaire. level : 'info' | 'warn' | 'alert'
function livretJeuneStatus(birthYear: number | null, year: number) {
  if (!birthYear) return null;
  const close = birthYear + 25, age = year - birthYear;
  if (age < 12) return { level: 'warn', close, text: `Le Livret Jeune s'ouvre à partir de 12 ans (en ${birthYear + 12}).` };
  if (year < close) return { level: 'info', close, text: `À clôturer au plus tard le 31 décembre ${close}, l'année des 25 ans du titulaire.` };
  if (year === close) return { level: 'warn', close, text: `Le titulaire a 25 ans cette année : le livret doit être clôturé au plus tard le 31 décembre ${close}. Pensez à transférer l'épargne vers un autre livret.` };
  return { level: 'alert', close, text: `Ce livret aurait dû être clôturé le 31 décembre ${close} (année des 25 ans du titulaire).` };
}

// État d'un PEA coché « PEA jeune » selon l'âge du titulaire
function peaYoungStatus(birthYear: number | null, year: number) {
  if (!birthYear) return { level: 'info', text: 'Plafond de 20 000 € tant que le titulaire est rattaché au foyer fiscal de ses parents. Ensuite, le plan devient un PEA classique (150 000 €), avec la même ancienneté.' };
  const age = year - birthYear;
  if (age < 18) return { level: 'warn', text: 'Un PEA ne s\'ouvre qu\'à partir de 18 ans.' };
  if (age <= 21) return { level: 'info', text: 'Plafond de 20 000 € tant que le titulaire est rattaché au foyer fiscal de ses parents (possible jusqu\'à 21 ans, 25 ans s\'il est étudiant). Ensuite, le plan devient un PEA classique (150 000 €), avec la même ancienneté.' };
  if (age <= 25) return { level: 'info', text: 'Après 21 ans, le rattachement au foyer fiscal des parents n\'est possible que pour un étudiant (jusqu\'à 25 ans). Sinon, décochez « PEA jeune » : le plafond redevient 150 000 €.' };
  return { level: 'warn', text: `Le titulaire a ${age} ans : il ne peut plus être rattaché au foyer fiscal de ses parents. Ce plan est devenu un PEA classique : décochez « PEA jeune » (plafond 150 000 €).` };
}

function _youthProfileYear(): number | null {
  const u = (S.user || {}) as { birthYear?: number; risk?: { birthYear?: number } };
  const y = Number(u.birthYear || (u.risk && u.risk.birthYear));
  return Number.isInteger(y) && y > 1900 ? y : null;
}

// Bloc ajouté en bas de la carte « Enveloppe fiscale » d'un PEA ou d'un Livret Jeune
function accYouthHTML(acc: AppAccount) {
  if (!acc || (acc.type !== PEA_TYPE && acc.type !== LIVRET_JEUNE_TYPE)) return '';
  const year = new Date().getFullYear(), color = (l: string) => l === 'alert' ? 'var(--loss)' : l === 'warn' ? 'var(--warn, #F59E0B)' : 'var(--text2)';
  const yearInput = (by: { year: number; fromProfile: boolean } | null) => `<label class="t-sm" style="display:flex;align-items:center;gap:8px;margin-top:8px">Année de naissance du titulaire
      <input class="form-input" data-youth-year="${esc(acc.id)}" type="number" inputmode="numeric" min="1900" max="2100" placeholder="ex : 2008" value="${by && !by.fromProfile ? by.year : ''}" style="width:96px;padding:6px 8px">${by && by.fromProfile ? `<span>(Profil : ${by.year})</span>` : ''}</label>`;
  if (acc.type === LIVRET_JEUNE_TYPE) {
    const by = youthBirthYear(acc, _youthProfileYear(), 25, year), st = livretJeuneStatus(by ? by.year : null, year);
    return `<div class="acc-youth" style="margin-top:8px;padding-top:8px;border-top:1px solid var(--border)">
      ${st ? `<div class="t-sm" style="color:${color(st.level)}${st.level !== 'info' ? ';font-weight:700' : ''}">${esc(st.text)}</div>` : '<div class="t-sm">Indiquez l\'année de naissance du titulaire pour suivre la date de clôture (31 décembre de l\'année des 25 ans).</div>'}
      ${yearInput(by)}</div>`;
  }
  const on = !!acc.peaYoung;
  const by = on ? youthBirthYear(acc, _youthProfileYear(), 99, year) : null, st = on ? peaYoungStatus(by ? by.year : null, year) : null;
  return `<div class="acc-youth" style="margin-top:8px;padding-top:8px;border-top:1px solid var(--border)">
    <label class="t-sm" style="display:flex;align-items:center;gap:8px;cursor:pointer"><input type="checkbox" data-pea-young="${esc(acc.id)}"${on ? ' checked' : ''}> PEA jeune (18-25 ans rattaché au foyer fiscal de ses parents)</label>
    ${st ? `<div class="t-sm" style="margin-top:6px;color:${color(st.level)}${st.level !== 'info' ? ';font-weight:700' : ''}">${esc(st.text)}</div>${yearInput(by)}` : ''}</div>`;
}

// Saisies du bloc : délégation sur le document (le bloc est redessiné à chaque rendu de l'écran du compte)
function _youthAcc(id?: string) { return S.accounts.find(a => a.id === id) || null; }
document.addEventListener('change', e => {
  const t = e.target as HTMLInputElement | null;
  if (!t || !t.dataset) return;
  if (t.dataset.peaYoung) {
    const acc = _youthAcc(t.dataset.peaYoung); if (!acc) return;
    if (t.checked) acc.peaYoung = true; else delete acc.peaYoung;
    refreshMain();
  } else if (t.dataset.youthYear) {
    const acc = _youthAcc(t.dataset.youthYear); if (!acc) return;
    const y = Number(t.value), now = new Date().getFullYear();
    if (Number.isInteger(y) && y > 1900 && y <= now) acc.holderBirthYear = y; else delete acc.holderBirthYear;
    refreshMain();
  }
});
