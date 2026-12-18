// 2e pilier suisse (LPP) et libre passage : règles pures (aucun accès à S ni au DOM).
// Les deux types sont des comptes à solde (js/features/savings.ts) : versements (cotisations, rachats), intérêts crédités par la
// caisse, jamais de titres. Le certificat de prévoyance annuel complète le solde : capital et rente projetés à la retraite,
// rachat possible. Ces chiffres sont ceux de la caisse, recopiés tels quels : l'application ne les recalcule pas.
// Le certificat est rangé dans le compte (acc.lpp) : il est enregistré, sauvegardé et restauré avec les comptes.

interface LppCertificate {
  date: string;            // date du certificat (AAAA-MM-JJ)
  avoir?: number | null;   // avoir de vieillesse à cette date (CHF)
  capital?: number | null; // capital projeté à l'âge de la retraite (CHF)
  pension?: number | null; // rente annuelle projetée (CHF)
  buyIn?: number | null;   // rachat possible au maximum (CHF)
}
interface AppAccount { lpp?: LppCertificate }

const LPP_TYPE = '2e pilier (LPP)';
const LPP_FREE_TYPE = 'Libre passage';
const LPP_TYPES = [LPP_TYPE, LPP_FREE_TYPE];
// Délai légal : les prestations issues d'un rachat ne peuvent pas être retirées en capital pendant 3 ans (art. 79b, al. 3 LPP)
const LPP_BUYIN_LOCK_YEARS = 3;

function isLppType(type?: string) { return LPP_TYPES.includes(type ?? ''); }
function isLppAccount(acc: { type?: string } | null | undefined) { return !!acc && isLppType(acc.type); }

// Montant saisi (« 85 000 », « 85'000 », « 85000,50 ») → nombre ≥ 0, null si vide ; NaN si illisible
function lppAmount(raw: unknown): number | null {
  const s = String(raw ?? '').replace(/[\s  '’]/g, '').replace(/CHF/i, '').replace(',', '.');
  if (s === '') return null;
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 ? n : NaN;
}

// Saisie du certificat → { cert } ou { error }. Date obligatoire, pas dans le futur ; au moins un montant.
function lppCertificateInput(raw: { date?: string; avoir?: unknown; capital?: unknown; pension?: unknown; buyIn?: unknown }, today: string): { cert?: LppCertificate; error?: string } {
  const date = String(raw.date || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { error: 'Indiquez la date du certificat' };
  if (date > today) return { error: 'La date du certificat ne peut pas être dans le futur' };
  const cert: LppCertificate = { date };
  const labels: Record<string, string> = { avoir: 'Avoir de vieillesse', capital: 'Capital projeté', pension: 'Rente projetée', buyIn: 'Rachat possible' };
  for (const k of ['avoir', 'capital', 'pension', 'buyIn'] as const) {
    const v = lppAmount(raw[k]);
    if (Number.isNaN(v)) return { error: `${labels[k]} : montant illisible` };
    if (v != null) cert[k] = v;
  }
  if (!['avoir', 'capital', 'pension', 'buyIn'].some(k => cert[k as keyof LppCertificate] != null)) return { error: 'Saisissez au moins un montant du certificat' };
  return { cert };
}

// Lecture du certificat pour l'affichage. balanceAt(date) = solde du compte à cette date (mouvements saisis).
// gap = avoir du certificat − solde saisi à sa date : ce qu'il reste à saisir en versements ou en intérêts (null si inconnu).
function lppSummary(acc: { lpp?: LppCertificate | null }, balanceAt: (date: string) => number) {
  const c = acc && acc.lpp;
  if (!c || !c.date) return null;
  const gap = c.avoir != null ? Math.round((c.avoir - balanceAt(c.date)) * 100) / 100 : null;
  return { ...c, gap: gap != null && Math.abs(gap) >= 1 ? gap : (gap == null ? null : 0) };
}

// Certificat ancien : plus de 15 mois (un certificat sort chaque année, en début d'année en général)
function lppCertificateStale(cert: LppCertificate | null | undefined, today: string) {
  if (!cert || !cert.date) return false;
  const d = new Date(cert.date + 'T00:00:00Z'); d.setUTCMonth(d.getUTCMonth() + 15);
  return d.toISOString().slice(0, 10) < today;
}
