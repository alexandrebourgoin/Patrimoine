// Import / export CSV « Mon Patrimoine » : un seul fichier pour tout ce que l'application gère.
// Une ligne = un élément, désigné par la colonne « Nature » :
//   Compte · Achat · Vente · Dividende · Apport · Retrait · Intérêts · Régularisation · Cours · Symbole · Bien · Crédit immobilier · Crédit
// Les colonnes inutiles pour une nature restent vides. Spécification : claude/spec-csv-complet.md (projet).
//
// Fonctions PURES : l'état (comptes, biens, crédits) est passé en paramètre, rien n'est écrit ici.
// Règles et validations de l'application lues À L'APPEL : ACCOUNT_TYPES, accTypeLimitError, assetTypeError, txCheckAdd,
// envelopeDepositError, cashAdjustApply, cashAdjustDateError, immoValid, immoLoans, IMMO_KINDS, creditValid, CREDIT_KINDS,
// SECURITIES_DB, ISIN_MAP, FX_RATES, loanIsInFine (prêt in fine, s'il existe dans cette version), loanIsSteps (prêt à paliers, idem).
// Prêt à paliers : colonne « Paliers » = les paliers saisis, « mois:mensualité » séparés par « / » (ex. 120:732,25 / 60:1500) ;
// le dernier palier n'y figure pas (calculé par l'application).

// ── Colonnes (ordre de l'export) : clé interne, en-tête ──
interface CsvMessage { line: number; msg: string }
interface CsvAccountDeclaration {
  account: string; type: string; bank?: string; ccy: string; startDate?: string; share?: number | null; rate?: number | null; observer?: boolean;
  benchmark?: string; keepType?: boolean;   // indice de comparaison (texte du fichier, lu au plan) ; « garder le type » d'un type retiré
}
interface CsvAccountMovement {
  account: string; accType: string; date: string; ccy: string;
}
type CsvItem = { line: number } & (
  | ({ nature: 'account' } & CsvAccountDeclaration)
  | ({ nature: 'buy' | 'sell' | 'div'; ticker: string; name: string; assetType: string; country: string; sector: string; qty: number; price: number; fee?: number; settle?: { ccy: string; amount: number }; swap?: string } & CsvAccountMovement)
  | ({ nature: 'dep' | 'wit' | 'int'; amount: number; note: string } & CsvAccountMovement)
  | ({ nature: 'adj'; amount: number } & CsvAccountMovement)
  | ({ nature: 'property'; name: string; kind: RealEstateProperty['kind']; buyDate: string; price: number; notary: number; works: number; otherFees: number; growth: number; share: number | null })
  | ({ nature: 'ploan'; property: string; label: string; amount: number; rate: number; years: number; payment: number; insurance: number; first: string; debtShare: number | null; infine: boolean; steps?: LoanStep[] })
  | ({ nature: 'credit'; name: string; kind: StoredCredit['kind']; amount: number; rate: number; years: number; signDate: string; first: string; insurance: number; debtShare: number | null })
  // Cours saisi à la main (price : null = seulement le symbole) et symbole de cotation propre à la position
  | ({ nature: 'price'; ticker: string; price: number | null; symbol: string } & CsvAccountMovement)
  // Symbole de cotation choisi pour un titre, valable pour toute l'application (js/features/symbols.ts)
  | ({ nature: 'symbol'; code: string; symbol: string; crypto: boolean })
);
type CsvSymbols = Record<string, { yahoo?: string; cg?: string; label?: string; at?: number }>;
interface CsvPortfolio {
  accounts: AppAccount[];
  properties: RealEstateProperty[];
  credits: StoredCredit[];
  symbols?: CsvSymbols;   // symboles choisis (clé « patrimoine-symbols ») : export et contrôle des doublons à l'import
}
interface CsvImportContext extends CsvPortfolio {
  today: string;
  appCcy: string;
  conv?: ConvertFlowAmount;
  ids?: (prefix: string) => string;
}
interface AppHolding { _csvNew?: boolean }

const CSVF_COLS = [
  ['nature', 'Nature'], ['date', 'Date'], ['compte', 'Compte'], ['typecompte', 'Type de compte'], ['etab', 'Établissement'],
  ['devise', 'Devise'], ['code', 'Code'], ['nom', 'Nom'], ['categorie', 'Catégorie'], ['pays', 'Pays'], ['secteur', 'Secteur'],
  ['quantite', 'Quantité'], ['prix', 'Prix'], ['montant', 'Montant'], ['taux', 'Taux (%)'], ['duree', 'Durée (ans)'],
  ['mensualite', 'Mensualité'], ['assurance', 'Assurance (€/mois)'], ['part', 'Part (%)'], ['bien', 'Bien'],
  ['typecredit', 'Type de crédit'], ['premiere', 'Première échéance'], ['notaire', 'Frais de notaire'], ['travaux', 'Travaux'],
  ['autresfrais', 'Autres frais'], ['revalo', 'Revalorisation (%/an)'], ['observateur', 'Observateur'], ['note', 'Note'],
  ['paliers', 'Paliers'],   // ajoutée en dernier : les fichiers exportés avant restent lisibles tels quels
  ['symbole', 'Symbole de cotation'], ['indice', 'Indice de comparaison'], ['gardertype', 'Garder le type'],   // idem (15/12/2026)
];
// Certificat de prévoyance d'un 2e pilier ou d'un libre passage (acc.lpp, js/features/lpp.ts) : sur la ligne Compte, colonnes ajoutées à la fin
CSVF_COLS.push(['lppdate', 'Date du certificat'], ['lppavoir', 'Avoir de vieillesse'], ['lppcapital', 'Capital projeté'], ['lpprente', 'Rente projetée'], ['lpprachat', 'Rachat possible']);
interface CsvAccountDeclaration { lpp?: { date: string; avoir?: number | null; capital?: number | null; pension?: number | null; buyIn?: number | null } }
// Natures : libellé de l'export ← variantes acceptées à l'import (minuscules, sans accent ni espace)
const CSVF_NATURES: Record<string, [string, string[]]> = {
  account: ['Compte', ['compte', 'account']],
  buy: ['Achat', ['achat', 'buy']],
  sell: ['Vente', ['vente', 'sell']],
  div: ['Dividende', ['dividende', 'div', 'dividend']],
  dep: ['Apport', ['apport', 'versement', 'depot', 'deposit']],
  wit: ['Retrait', ['retrait', 'withdrawal']],
  int: ['Intérêts', ['interets', 'interet', 'interest']],   // intérêts d'un livret : un mouvement à part, ni apport ni retrait
  adj: ['Régularisation', ['regularisation', 'solde', 'adjustment']],
  property: ['Bien', ['bien', 'immobilier', 'property']],
  ploan: ['Crédit immobilier', ['creditimmobilier', 'creditimmo', 'pretimmobilier', 'mortgage']],
  credit: ['Crédit', ['credit', 'pret', 'loan']],
  price: ['Cours', ['cours', 'coursmanuel', 'price']],
  symbol: ['Symbole', ['symbole', 'symbol']],
};
const CSVF_ASSET_TYPES = ['Action', 'ETF', 'Obligation', 'Cash', 'Crypto'];
// PEA jeune et année de naissance du titulaire (js/screens/youth-accounts.ts) : sur la ligne Compte, colonnes ajoutées à la fin
CSVF_COLS.push(['peajeune', 'PEA jeune'], ['naissance', 'Année de naissance du titulaire']);
interface CsvAccountDeclaration { peaYoung?: boolean; holderBirthYear?: number }
// Autres en-têtes acceptés (normalisés) → clé interne
const CSVF_ALIASES: Record<string, string> = { ticker: 'code', isin: 'code', symbole: 'code', libelle: 'nom', name: 'nom', account: 'compte', banque: 'etab',
  courtier: 'etab', qte: 'quantite', quantity: 'quantite', price: 'prix', cours: 'prix', amount: 'montant', currency: 'devise', type: 'categorie' };
// Frais, devise et montant de règlement, échange entre cryptos (js/features/fees.ts) : sur les lignes Achat, Vente, Dividende, colonnes ajoutées à la fin
CSVF_COLS.push(['frais', 'Frais'], ['reglement', 'Devise de règlement'], ['montantregle', 'Montant réglé'], ['echange', 'Échange']);
function csvfTxCols(t: AppTransaction): Record<string, string> {
  const n = (v: number) => _cfRound(v, 8).toFixed(8).replace(/0+$/, '').replace(/\.$/, '').replace('.', ',');
  return { frais: +t.fee! > 0 ? n(+t.fee!) : '', reglement: t.settle ? t.settle.ccy : '', montantregle: t.settle ? n(t.settle.amount) : '', echange: t.swap || '' };
}
function csvfTxRead(r: Record<string, string>): { fee?: number; settle?: { ccy: string; amount: number }; swap?: string } {
  const out: { fee?: number; settle?: { ccy: string; amount: number }; swap?: string } = {};
  const fee = csvfNum(r.frais);
  if (fee !== null && (Number.isNaN(fee) || fee < 0)) throw new Error(`Frais illisibles : « ${r.frais} »`);
  if (fee !== null && fee > 0) out.fee = fee;
  const sc = String(r.reglement || '').trim().toUpperCase(), sa = csvfNum(r.montantregle);
  if (sc) {
    if (typeof FX_RATES !== 'undefined' && !(sc in FX_RATES)) throw new Error(`Devise de règlement non gérée : ${sc}`);
    if (sa === null || Number.isNaN(sa) || !(sa > 0)) throw new Error(`Montant réglé en ${sc} obligatoire`);
    out.settle = { ccy: sc, amount: sa };
  }
  if (r.echange) out.swap = String(r.echange).trim();
  return out;
}

const _cfKey = (s: unknown) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\([^)]*\)/g, '').replace(/[^a-z0-9]/g, '');
const _cfKeyKeepParen = (s: unknown) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');
// Colonne « Paliers » → [{ months, payment }] ; erreur explicite si vide ou illisible
function csvfSteps(v: unknown) {
  const parts = String(v || '').split('/').map(x => x.trim()).filter(Boolean);
  if (!parts.length) throw new Error('Prêt à paliers : colonne Paliers obligatoire (ex. 120:732,25 / 60:1500)');
  return parts.map(x => {
    const m = /^(\d+)\s*:\s*(.+)$/.exec(x), pay = m ? csvfNum(m[2]) : NaN;
    if (!m || !(Number(m[1]) > 0) || pay === null || Number.isNaN(pay) || pay < 0) throw new Error(`Palier illisible : « ${x} » (mois:mensualité, ex. 120:732,25)`);
    return { months: Number(m[1]), payment: pay };
  });
}
const _cfNatureOf = (s: unknown) => { const k = _cfKey(s); return Object.keys(CSVF_NATURES).find(n => CSVF_NATURES[n][1].includes(k)) || null; };
const _cfName = (s: unknown) => String(s || '').trim().toLowerCase();
const _cfRound = (v: number, d = 2) => Math.round(v * 10 ** d) / 10 ** d;

// Texte → tableau de cellules (une entrée par ligne du fichier, lignes vides comprises : les numéros de ligne restent justes).
// Séparateur « ; » ou « , » (le plus fréquent dans la 1re ligne) ; guillemets et "" échappés gérés ; BOM retiré.
function csvfTable(text: string) {
  const lines = String(text || '').replace(/^\uFEFF/, '').split(/\r?\n/);
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  const first = lines[0] || '';
  const delim = (first.match(/;/g) || []).length >= (first.match(/,/g) || []).length ? ';' : ',';
  return lines.map(line => {
    const out = []; let cur = '', q = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (q) { if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
      else if (c === '"') q = true;
      else if (c === delim) { out.push(cur.trim()); cur = ''; }
      else cur += c;
    }
    out.push(cur.trim());
    return out;
  });
}

// Le fichier est-il au format Mon Patrimoine ? (en-têtes normalisés : colonne « Nature »)
function csvfIsFormat(rawHeaders: readonly string[]) { return (rawHeaders || []).some(h => _cfKey(h) === 'nature'); }

// Nombre : vide → null ; « 1 234,56 », « 1,234.56 », « 12 % », « 300 € » acceptés ; illisible → NaN
function csvfNum(s: unknown) {
  let t = String(s ?? '').replace(/[\s  €$£%]/g, '').replace(/CHF|EUR|USD|GBP|JPY/gi, '');
  if (t === '') return null;
  const lc = t.lastIndexOf(','), ld = t.lastIndexOf('.');
  if (lc > ld) t = t.replace(/\./g, '').replace(',', '.');
  else if (lc !== -1) t = t.replace(/,/g, '');
  return /^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(t) ? Number(t) : NaN;   // « 1e-7 » accepté (fichier écrit par un autre outil)
}
// Date : AAAA-MM-JJ, JJ/MM/AAAA, JJ-MM-AAAA, JJ.MM.AAAA → AAAA-MM-JJ ; vide → '' ; illisible ou impossible → null
function csvfDate(s: unknown) {
  const t = String(s ?? '').trim();
  if (!t) return '';
  // Certains courtiers ajoutent l'heure à la date ISO. Conserver le jour du fichier.
  let m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ,]+\d{1,2}:\d{2}(?::\d{2}(?:\.\d+)?)?\s*(?:Z|UTC|[+-]\d{2}:?\d{2})?)?$/i), y, mo, d;
  if (m) [y, mo, d] = [m[1], m[2], m[3]];
  else if ((m = t.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})$/))) [y, mo, d] = [m[3], m[2], m[1]];
  else return null;
  const iso = `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const dt = new Date(iso + 'T00:00:00Z');
  return Number.isNaN(dt.getTime()) || dt.toISOString().slice(0, 10) !== iso ? null : iso;
}
const _cfYes = (s: unknown) => ['oui', 'yes', 'o', 'y', '1', 'vrai', 'true', 'x'].includes(_cfKey(s));

// Lignes du tableau (première = en-têtes) → éléments typés { line, nature, … } et erreurs { line, msg }.
// line = numéro de ligne dans le fichier (en-têtes = 1).
function csvfParse(table: readonly (readonly string[])[]) {
  const hdr = table[0].map(h => {
    const k = _cfKey(h), kp = _cfKeyKeepParen(h);
    const hit = CSVF_COLS.find(([, label]) => _cfKey(label) === k || _cfKeyKeepParen(label) === kp);
    return hit ? hit[0] : (CSVF_ALIASES[k] || null);
  });
  const items: CsvItem[] = [], errors: CsvMessage[] = [];
  table.slice(1).forEach((cells, i) => {
    const line = i + 2;
    if (!cells.some(c => String(c || '').trim())) return;   // ligne vide
    const r: Record<string, string> = {};
    hdr.forEach((k, j) => { if (k) r[k] = String(cells[j] ?? '').trim(); });
    const nature = _cfNatureOf(r.nature);
    if (!nature) { errors.push({ line, msg: r.nature ? `Nature inconnue : « ${r.nature} »` : 'Colonne Nature vide' }); return; }
    const err = (msg: string) => errors.push({ line, msg });
    type NumberOptions = { req?: boolean; def?: number; pos?: boolean; nonneg?: boolean };
    function num(k: string, label: string, opt: NumberOptions & ({ req: true } | { def: number })): number;
    function num(k: string, label: string, opt?: NumberOptions): number | null;
    function num(k: string, label: string, opt: NumberOptions = {}) {
      const v = csvfNum(r[k]);
      if (v === null) { if (opt.req) throw new Error(`${label} obligatoire`); return opt.def ?? null; }
      if (Number.isNaN(v)) throw new Error(`${label} illisible : « ${r[k]} »`);
      if (opt.pos && !(v > 0)) throw new Error(`${label} doit être positif`);
      if (opt.nonneg && v < 0) throw new Error(`${label} doit être positif ou nul`);
      return v;
    };
    const date = (k: string, label: string, req?: boolean) => {
      const v = csvfDate(r[k]);
      if (v === null) throw new Error(`${label} illisible : « ${r[k]} » (format AAAA-MM-JJ ou JJ/MM/AAAA)`);
      if (!v && req) throw new Error(`${label} obligatoire`);
      return v;
    };
    const ccy = () => {
      const c = (r.devise || '').toUpperCase();
      if (c && typeof FX_RATES !== 'undefined' && !(c in FX_RATES)) throw new Error(`Devise non gérée : ${c}`);
      return c;
    };
    const pct = (k: string, label: string) => {
      const v = num(k, label);
      if (v !== null && !(v > 0 && v <= 100)) throw new Error(`${label} doit être compris entre 1 et 100`);
      return v;
    };
    const need = (k: string, label: string) => { if (!r[k]) throw new Error(`${label} obligatoire`); return r[k]; };
    try {
      if (nature === 'account') {
        items.push({ line, nature, account: need('compte', 'Compte'), type: need('typecompte', 'Type de compte'), bank: r.etab || '',
          ccy: ccy(), startDate: date('date', "Date d'ouverture"), share: pct('part', 'Part'), rate: num('taux', 'Taux', { nonneg: true }),
          observer: _cfYes(r.observateur), ...(r.indice ? { benchmark: r.indice } : {}), ...(_cfYes(r.gardertype) ? { keepType: true } : {}) });
      } else if (nature === 'buy' || nature === 'sell' || nature === 'div') {
        let code = need('code', 'Code').toUpperCase();
        const isin = /^[A-Z]{2}[A-Z0-9]{10}$/.test(code) && typeof ISIN_MAP !== 'undefined' ? ISIN_MAP[code] : null;
        if (isin && isin.ticker) code = isin.ticker;
        const type = r.categorie ? CSVF_ASSET_TYPES.find(t => _cfKey(t) === _cfKey(r.categorie)) : '';
        if (r.categorie && !type) throw new Error(`Catégorie de titre inconnue : « ${r.categorie} » (${CSVF_ASSET_TYPES.join(', ')})`);
        items.push({ line, nature, account: need('compte', 'Compte'), accType: r.typecompte || '', date: date('date', 'Date', true), ticker: code,
          name: r.nom || (isin && isin.name) || '', assetType: type || '', country: r.pays || '', sector: r.secteur || '', ccy: ccy(),
          qty: num('quantite', 'Quantité', { req: true, pos: true }), price: num('prix', nature === 'div' ? 'Dividende par titre (Prix)' : 'Prix', { req: true, pos: true }), ...csvfTxRead(r) });
      } else if (nature === 'dep' || nature === 'wit' || nature === 'int') {
        items.push({ line, nature, account: need('compte', 'Compte'), accType: r.typecompte || '', date: date('date', 'Date', true),
          amount: num('montant', 'Montant', { req: true, pos: true }), ccy: ccy(), note: r.note || '' });
      } else if (nature === 'adj') {
        items.push({ line, nature, account: need('compte', 'Compte'), accType: r.typecompte || '', date: date('date', 'Date', true),
          amount: num('montant', 'Montant (solde)', { req: true }), ccy: ccy() });
      } else if (nature === 'property') {
        const kind = r.categorie ? (Object.keys(typeof IMMO_KINDS !== 'undefined' ? IMMO_KINDS : {}) as RealEstateProperty['kind'][]).find(k => _cfKey(k) === _cfKey(r.categorie) || _cfKey(IMMO_KINDS[k]) === _cfKey(r.categorie)) : 'main';
        if (!kind) throw new Error(`Usage du bien inconnu : « ${r.categorie} » (Résidence principale, Résidence secondaire, Bien locatif)`);
        items.push({ line, nature, name: need('nom', 'Nom'), kind, buyDate: date('date', "Date d'achat", true), price: num('prix', "Prix d'achat", { req: true, pos: true }),
          notary: num('notaire', 'Frais de notaire', { nonneg: true, def: 0 }), works: num('travaux', 'Travaux', { nonneg: true, def: 0 }),
          otherFees: num('autresfrais', 'Autres frais', { nonneg: true, def: 0 }), growth: num('revalo', 'Revalorisation', { def: 0 }), share: pct('part', 'Part') });
      } else if (nature === 'ploan') {
        const t = _cfKey(r.typecredit);
        if (t && !['amortissable', 'amort', 'infine', 'paliers', 'apaliers'].includes(t)) throw new Error(`Type de crédit inconnu : « ${r.typecredit} » (amortissable, in fine ou à paliers)`);
        const steps = t === 'paliers' || t === 'apaliers' ? csvfSteps(r.paliers) : null;
        items.push({ line, nature, property: need('bien', 'Bien'), label: r.nom || '', amount: num('montant', 'Montant emprunté', { req: true, pos: true }),
          rate: num('taux', 'Taux', { nonneg: true, def: 0 }), years: num('duree', 'Durée', { req: true, pos: true }),
          payment: num('mensualite', 'Mensualité', { nonneg: true, def: 0 }), insurance: num('assurance', 'Assurance', { nonneg: true, def: 0 }),
          first: date('premiere', 'Première échéance') || date('date', 'Date'), debtShare: pct('part', 'Part'), infine: t === 'infine', ...(steps ? { steps } : {}) });
      } else if (nature === 'price') {
        let code = need('code', 'Code').toUpperCase();
        const isin = /^[A-Z]{2}[A-Z0-9]{10}$/.test(code) && typeof ISIN_MAP !== 'undefined' ? ISIN_MAP[code] : null;
        if (isin && isin.ticker) code = isin.ticker;
        const price = num('prix', 'Cours (Prix)', { pos: true }), symbol = r.symbole || '';
        if (price === null && !symbol) throw new Error('Cours : remplissez Prix (cours saisi à la main) ou Symbole de cotation');
        items.push({ line, nature, account: need('compte', 'Compte'), accType: r.typecompte || '', ticker: code, price, date: date('date', 'Date'), symbol, ccy: ccy() });
      } else if (nature === 'symbol') {
        items.push({ line, nature, code: need('code', 'Code').toUpperCase(), symbol: need('symbole', 'Symbole de cotation'), crypto: _cfKey(r.categorie) === 'crypto' });
      } else if (nature === 'credit') {
        const kinds: Record<string, string> = typeof CREDIT_KINDS !== 'undefined' ? CREDIT_KINDS : {};
        const kind = r.categorie ? (Object.keys(kinds) as StoredCredit['kind'][]).find(k => _cfKey(k) === _cfKey(r.categorie) || _cfKey(kinds[k]) === _cfKey(r.categorie)) : 'other';
        if (!kind) throw new Error(`Type de crédit inconnu : « ${r.categorie} » (${Object.values(kinds).join(', ')})`);
        items.push({ line, nature, name: r.nom || '', kind, amount: num('montant', 'Montant emprunté', { req: true, pos: true }),
          rate: num('taux', 'Taux', { nonneg: true, def: 0 }), years: num('duree', 'Durée', { req: true, pos: true }),
          signDate: date('date', 'Date de signature', true), first: date('premiere', 'Première échéance'),
          insurance: num('assurance', 'Assurance', { nonneg: true, def: 0 }), debtShare: pct('part', 'Part') });
      }
      if (nature === 'account' && ['lppdate', 'lppavoir', 'lppcapital', 'lpprente', 'lpprachat'].some(k => r[k])) {   // certificat LPP
        const acc = items[items.length - 1] as Extract<CsvItem, { nature: 'account' }>;
        try {
          ['lppavoir', 'lppcapital', 'lpprente', 'lpprachat'].forEach(k => { if (r[k]) r[k] = r[k].replace(/['’]/g, ''); });   // 85'000 (usage suisse)
          const lpp = { date: date('lppdate', 'Date du certificat', true), avoir: num('lppavoir', 'Avoir de vieillesse', { nonneg: true }),
            capital: num('lppcapital', 'Capital projeté', { nonneg: true }), pension: num('lpprente', 'Rente projetée', { nonneg: true }),
            buyIn: num('lpprachat', 'Rachat possible', { nonneg: true }) };
          if ([lpp.avoir, lpp.capital, lpp.pension, lpp.buyIn].every(v => v === null)) throw new Error('Certificat LPP : au moins un montant');
          acc.lpp = Object.fromEntries(Object.entries(lpp).filter(([, v]) => v !== null)) as typeof acc.lpp;
        } catch (e) { items.pop(); throw e; }   // ligne refusée en entier : pas de compte sans son certificat
      }
    } catch (e) { err((e as Error).message); }
    if (nature === 'account' && (r.peajeune || r.naissance)) {   // PEA jeune, année de naissance du titulaire
      const acc = items[items.length - 1];
      if (acc && acc.line === line && acc.nature === 'account') {
        const y = Number(String(r.naissance || '').trim()), now = new Date().getFullYear();
        if (r.naissance && !(Number.isInteger(y) && y > 1900 && y <= now)) { items.pop(); err(`Année de naissance du titulaire illisible : « ${r.naissance} »`); }
        else { if (_cfYes(r.peajeune)) acc.peaYoung = true; if (r.naissance) acc.holderBirthYear = y; }
      }
    }
  });
  return { items, errors };
}

// Éléments → plan de l'import, contrôlé avec les règles de l'application, SANS rien modifier.
//   st : { accounts, properties, credits, today, appCcy, ids? }  (ids : fabrique d'identifiants, pour les tests)
// → { accounts, properties, credits (nouvelles listes complètes), stats, errors, warnings, dups, newAccounts }
// Rien ne bloque l'import entier. Une ligne illisible ou incohérente (errors : date impossible, vente de plus que détenu, bien inconnu…)
// n'est pas importée ; les autres le sont. Les règles de l'application (type de compte non proposé, un seul PEA, titre interdit
// sur le compte, plafond d'apports) NE BLOQUENT PAS : la ligne est importée et signalée (warnings), à corriger ensuite.
// Les doublons (déjà présents) sont ignorés et comptés.
function csvfPlan(parsed: ReturnType<typeof csvfParse>, st: CsvImportContext) {
  const errors = [...parsed.errors], dups: CsvMessage[] = [], warnings: CsvMessage[] = [];
  const id = st.ids || ((p: string) => p + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7));
  const clone = <T>(o: T): T => JSON.parse(JSON.stringify(o));
  const accounts = clone(st.accounts || []), properties = clone(st.properties || []), credits = clone(st.credits || []);
  const stats = { accounts: 0, tx: 0, flows: 0, adj: 0, properties: 0, loans: 0, credits: 0, prices: 0, symbols: 0 };
  const newAccounts: AppAccount[] = [];
  const find = (name: string) => accounts.find(a => _cfName(a.name) === _cfName(name));
  const bad = (it: CsvItem, msg: string) => errors.push({ line: it.line, msg });
  const warn = (it: CsvItem, msg: string) => warnings.push({ line: it.line, msg });
  const items = [...parsed.items];

  // 1. Comptes : lignes « Compte », puis comptes cités ailleurs avec leur « Type de compte »
  const mkAccount = (it: CsvItem, src: CsvAccountDeclaration) => {
    if (typeof ACCOUNT_TYPES !== 'undefined' && !ACCOUNT_TYPES.includes(src.type)) warn(it, `Type de compte « ${src.type} » non proposé par l'application : compte créé, à reclasser`);
    const lim = typeof accTypeLimitError === 'function' ? accTypeLimitError(accounts, src.type, null, !!src.observer) : '';
    if (lim) warn(it, `${lim} (compte créé quand même, signalé dans « À surveiller »)`);
    const acc: AppAccount = { id: id('acc'), name: src.account.trim(), type: src.type, bank: src.bank || '', currency: src.ccy || st.appCcy || 'EUR',
      value: 0, change1d: 0, holdings: [], cashflows: [], observer: !!src.observer,
      ...(src.startDate ? { startDate: src.startDate } : {}), ...(src.share && src.share < 100 ? { share: src.share } : {}), ...(src.rate != null ? { rate: src.rate } : {}),
      ...(src.keepType ? { keepType: src.type } : {}) };
    if (src.benchmark) {   // vide = par défaut (selon le type) ; « Aucun » = pas d'indice ; sinon code ou libellé d'un indice proposé
      const list: Record<string, { label: string } | undefined> = typeof BENCHMARKS !== 'undefined' ? BENCHMARKS : {};
      const k = _cfKey(src.benchmark), hit = Object.keys(list).find(b => _cfKey(b) === k || _cfKey(list[b]?.label) === k);
      if (k === 'aucun' || k === 'none') acc.benchmark = '';
      else if (hit) acc.benchmark = hit;
      else warn(it, `Indice de comparaison inconnu : « ${src.benchmark} » (${Object.values(list).map(b => b!.label).join(', ')}) : indice par défaut`);
    }
    accounts.push(acc); newAccounts.push(acc); stats.accounts++;
    const PEA = "Plan d'Épargne en Actions (PEA)", LJ = 'Livret Jeune';   // comptes jeunes (js/screens/youth-accounts.ts)
    if (src.peaYoung) { if (src.type === PEA) acc.peaYoung = true; else warn(it, `« PEA jeune » ignoré : le compte « ${acc.name} » n'est pas un PEA`); }
    if (src.holderBirthYear) { if (src.type === PEA || src.type === LJ) acc.holderBirthYear = src.holderBirthYear; else warn(it, `Année de naissance du titulaire ignorée : seulement pour un PEA ou un Livret Jeune`); }
    return acc;
  };
  items.filter(it => it.nature === 'account').forEach(it => {
    if (find(it.account)) dups.push({ line: it.line, msg: `Compte « ${it.account} » déjà présent : non modifié` });
    else mkAccount(it, it);
  });
  // Certificat LPP : seulement sur un compte créé par l'import, de type 2e pilier ou libre passage, daté au plus tard aujourd'hui
  items.filter((it): it is Extract<CsvItem, { nature: 'account' }> => it.nature === 'account' && !!it.lpp).forEach(it => {
    const a = newAccounts.find(x => _cfName(x.name) === _cfName(it.account)); if (!a || !it.lpp) return;
    if (typeof isLppType === 'function' && !isLppType(a.type)) return warn(it, `Certificat LPP ignoré : « ${a.type} » n'est ni un 2e pilier ni un libre passage`);
    if (it.lpp.date > st.today) return warn(it, `Certificat LPP du ${it.lpp.date}, dans le futur : ignoré`);
    a.lpp = it.lpp;
  });
  const accOf = (it: CsvItem & CsvAccountMovement) => {
    let a = find(it.account);
    if (!a && it.accType) a = mkAccount(it, { account: it.account, type: it.accType, ccy: '' });
    if (!a) { if (!errors.some(e => e.line === it.line)) bad(it, `Compte « ${it.account} » inconnu : ajoutez une ligne « Compte » ou remplissez « Type de compte »`); return null; }
    if (a.sync) { bad(it, `Compte « ${a.name} » lié à un service (lecture seule)`); return null; }
    if ((a.wallets || []).length) { bad(it, `Compte « ${a.name} » suivi par une adresse crypto`); return null; }
    return a;
  };
  // Multi-ensemble des éléments déjà présents : un élément du fichier identique en consomme un (doublon), sinon il est ajouté
  const seen = new Map<string, number>();
  const takeDup = (key: string, existingCount: () => number) => {
    if (!seen.has(key)) seen.set(key, existingCount());
    const n = seen.get(key)!;
    if (n > 0) { seen.set(key, n - 1); return true; }
    return false;
  };
  const r8 = (v: number) => _cfRound(v, 8);

  // 2. Apports et retraits (avant les achats : un PEA vérifie son plafond d'apports dans l'ordre du fichier)
  items.filter((it): it is Extract<CsvItem, { nature: 'dep' | 'wit' | 'int' }> => it.nature === 'dep' || it.nature === 'wit' || it.nature === 'int').forEach(it => {
    const a = accOf(it); if (!a) return;
    const type = ({ dep: 'DEP', wit: 'WIT', int: 'INT' } as const)[it.nature], ccy = it.ccy || a.currency || st.appCcy || 'EUR';
    const key = ['f', a.id, it.date, type, r8(it.amount), ccy].join('|');
    if (takeDup(key, () => (a.cashflows || []).filter(c => c.date === it.date && c.type === type && r8(c.amount) === r8(it.amount) && (c.ccy || a.currency) === ccy).length))
      return dups.push({ line: it.line, msg: `${CSVF_NATURES[it.nature][0]} déjà présent` });
    if (type === 'DEP' && typeof envelopeDepositError === 'function') {
      // Plafonds en euros : devise de l'appli → EUR (sans effet quand l'appli est en euros)
      const toApp = st.conv || (v => v), eur = toApp(1, 'EUR') || 1, conv = (v: number, c: string) => toApp(v, c) / eur;
      const e = envelopeDepositError(a, conv(it.amount, ccy), accounts, conv);
      if (e) warn(it, e.replace(/^Apport refusé : /, 'Apport au-delà du ') + ' (importé quand même)');
    }
    (a.cashflows = a.cashflows || []).push({ id: id('cf'), date: it.date, type, amount: _cfRound(it.amount), ccy, note: it.note || '' });
    stats.flows++;
  });

  // 3. Régularisations : les lignes d'un même compte et d'une même date forment une seule régularisation (une ligne par devise)
  const adjGroups = new Map<string, { a: AppAccount; date: string; lines: CsvItem[]; balances: Record<string, number> }>();
  items.filter(it => it.nature === 'adj').forEach(it => {
    const a = accOf(it); if (!a) return;
    const k = a.id + '|' + it.date;
    if (!adjGroups.has(k)) adjGroups.set(k, { a, date: it.date, lines: [], balances: {} });
    const g = adjGroups.get(k)!, ccy = it.ccy || a.currency || st.appCcy || 'EUR';
    if (ccy in g.balances) return bad(it, `Régularisation du ${it.date} : la devise ${ccy} est déjà donnée`);
    g.balances[ccy] = _cfRound(it.amount); g.lines.push(it);
  });
  adjGroups.forEach(g => {
    const dErr = typeof cashAdjustDateError === 'function' ? cashAdjustDateError(g.date, st.today) : '';
    if (dErr) return g.lines.forEach(it => bad(it, dErr));
    const prev = (g.a.cashAdjust || []).find(x => x.date === g.date);
    if (prev && JSON.stringify(Object.entries(prev.balances).sort()) === JSON.stringify(Object.entries(g.balances).sort()))
      return g.lines.forEach(it => dups.push({ line: it.line, msg: 'Régularisation déjà présente' }));
    const adj = { id: prev ? prev.id : id('adj'), date: g.date, balances: g.balances };
    g.a.cashAdjust = typeof cashAdjustApply === 'function' ? cashAdjustApply(g.a.cashAdjust, adj) : [...(g.a.cashAdjust || []).filter(x => x.date !== g.date), adj];
    stats.adj++;
  });

  // 4. Achats, ventes, dividendes : par compte et par titre, dans l'ordre des dates (une vente ne dépasse jamais la quantité détenue)
  const secDb = typeof SECURITIES_DB !== 'undefined' ? SECURITIES_DB : {};
  const txs = items.filter((it): it is Extract<CsvItem, { nature: 'buy' | 'sell' | 'div' }> => it.nature === 'buy' || it.nature === 'sell' || it.nature === 'div')
    .map((it, i) => ({ it, i })).sort((x, y) => (x.it.date < y.it.date ? -1 : x.it.date > y.it.date ? 1 : x.i - y.i)).map(x => x.it);
  txs.forEach(it => {
    const a = accOf(it); if (!a) return;
    const type = ({ buy: 'BUY', sell: 'SELL', div: 'DIV' } as const)[it.nature];
    let h = (a.holdings || []).find(x => x.ticker === it.ticker);
    const key = ['t', a.id, it.ticker, it.date, type, r8(it.qty), r8(it.price)].join('|');
    if (h && takeDup(key, () => h!.transactions.filter(t => t.date === it.date && t.type === type && r8(t.qty) === r8(it.qty) && r8(t.price) === r8(it.price)).length))
      return dups.push({ line: it.line, msg: `${CSVF_NATURES[it.nature][0]} déjà présent` });
    if (!h) {
      const sec: Partial<Pick<AppHolding, 'type' | 'country' | 'sector' | 'currency' | 'name'>> = secDb[it.ticker] || (typeof csvGuessSecurity === 'function' ? csvGuessSecurity(it.ticker, it.name) : {});
      const assetType = it.assetType || sec.type || 'Action', country = it.country || sec.country || 'Inconnu';
      if (type !== 'BUY') return bad(it, `${it.ticker} : ${type === 'SELL' ? 'vente' : 'dividende'} d'un titre jamais acheté sur ce compte`);
      const rule = typeof assetTypeError === 'function' ? assetTypeError(a, assetType, country) : '';
      if (rule) warn(it, `${it.ticker} : ${rule} — importé, à corriger dans la position (type, pays)`);
      h = { id: it.ticker + '_' + id('h'), ticker: it.ticker, name: it.name || sec.name || it.ticker, quantity: 0, avgBuyPrice: it.price, currentPrice: it.price,
        type: assetType, country, sector: it.sector || sec.sector || 'Autre', currency: it.ccy || sec.currency || a.currency || 'EUR',
        transactions: [], value: 0, pnl: 0, pnlPct: 0, _csvNew: true };
      (a.holdings = a.holdings || []).push(h);
    }
    const tx: AppTransaction = { date: it.date, type, qty: it.qty, price: it.price };
    if (it.fee) tx.fee = it.fee; if (it.settle) tx.settle = it.settle; if (it.swap) tx.swap = it.swap;
    const chk = typeof txCheckAdd === 'function' ? txCheckAdd(h.transactions, tx) : '';
    if (chk) {
      if (h._csvNew && !h.transactions.length) a.holdings = a.holdings.filter(x => x !== h);
      return bad(it, `${it.ticker} : ${chk}`);
    }
    h.transactions.push(tx);
    stats.tx++;
  });
  // Nouveaux titres dans l'ordre du fichier (le tri par date ne doit pas changer l'ordre d'affichage des positions)
  const firstSeen = new Map<string, number>();
  items.forEach((it, i) => { if ('ticker' in it && it.ticker) { const k = _cfName(it.account) + '|' + it.ticker; if (!firstSeen.has(k)) firstSeen.set(k, i); } });
  accounts.forEach(a => {
    const fresh = (a.holdings || []).filter(h => h._csvNew);
    if (fresh.length) {
      const rank = (h: AppHolding) => firstSeen.get(_cfName(a.name) + '|' + h.ticker) ?? 1e9;
      a.holdings = [...a.holdings.filter(h => !h._csvNew), ...fresh.sort((x, y) => rank(x) - rank(y))];
    }
    (a.holdings || []).forEach(h => { delete h._csvNew; });
  });

  // 4 bis. Cours saisis à la main et symboles propres à une position (après les achats : le titre doit être détenu)
  const dayMs = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10), 12);
  items.filter((it): it is Extract<CsvItem, { nature: 'price' }> => it.nature === 'price').forEach(it => {
    const a = accOf(it); if (!a) return;
    const h = (a.holdings || []).find(x => x.ticker === it.ticker);
    if (!h) return bad(it, `${it.ticker} : titre absent du compte « ${a.name} » (ajoutez d'abord ses achats)`);
    const date = it.date || st.today, at = dayMs(date);
    if (date > st.today) return bad(it, `${it.ticker} : cours daté du ${date}, dans le futur`);
    let changed = false;
    if (it.price !== null) {
      if (h.manualPrice === true && r8(h.currentPrice) === r8(it.price)) { /* même cours : rien à faire */ }
      else if (h.manualPrice === true && (h.manualAt || 0) > at) warn(it, `${it.ticker} : un cours plus récent est déjà saisi, conservé`);
      else { h.currentPrice = it.price; h.manualPrice = true; h.manualAt = at; changed = true; }
    }
    if (it.symbol) {
      if (!h.yahooSymbol) { h.yahooSymbol = it.symbol; changed = true; }
      else if (h.yahooSymbol !== it.symbol) warn(it, `${it.ticker} : symbole « ${h.yahooSymbol} » déjà enregistré, conservé`);
    }
    if (changed) stats.prices++; else dups.push({ line: it.line, msg: 'Cours déjà présent' });
  });
  // Symboles choisis pour un titre (toute l'application) : jamais remplacés
  const symbols: CsvSymbols = {};
  items.filter((it): it is Extract<CsvItem, { nature: 'symbol' }> => it.nature === 'symbol').forEach(it => {
    const entry = it.crypto ? { cg: it.symbol } : { yahoo: it.symbol };
    const prev = (st.symbols || {})[it.code] || symbols[it.code];
    if (prev && (prev.yahoo || prev.cg)) {
      if ((prev.yahoo || prev.cg) === it.symbol) return dups.push({ line: it.line, msg: 'Symbole déjà présent' });
      return warn(it, `${it.code} : symbole « ${prev.yahoo || prev.cg} » déjà choisi, conservé`);
    }
    symbols[it.code] = entry; stats.symbols++;
  });

  // 5. Biens, puis leurs crédits
  const findProp = (name: string) => properties.find(p => _cfName(p.name) === _cfName(name));
  const newProps = new Set();
  items.filter(it => it.nature === 'property').forEach(it => {
    if (findProp(it.name)) return dups.push({ line: it.line, msg: `Bien « ${it.name} » déjà présent : non modifié` });
    const p = { id: id('im'), name: it.name, kind: it.kind, buyDate: it.buyDate, price: it.price, notary: it.notary, works: it.works,
      otherFees: it.otherFees, growth: it.growth, ...(it.share && it.share < 100 ? { share: it.share } : {}), loans: [] };
    if (typeof immoValid === 'function' && !immoValid(p)) return bad(it, 'Bien incomplet ou invalide');
    properties.push(p); newProps.add(p); stats.properties++;
  });
  items.filter(it => it.nature === 'ploan').forEach(it => {
    const p = findProp(it.property);
    if (!p) return bad(it, `Bien « ${it.property} » inconnu : ajoutez d'abord sa ligne « Bien »`);
    if (it.infine && typeof loanIsInFine !== 'function') return bad(it, "Prêt in fine : pas encore géré par cette version de l'application");
    if (it.steps && typeof loanIsSteps !== 'function') return bad(it, "Prêt à paliers : pas encore géré par cette version de l'application");
    const loans = typeof immoLoans === 'function' ? immoLoans(p) : (p.loans || []);
    const same = (L: PropertyLoan) => r8(L.amount) === r8(it.amount) && r8(L.rate ?? 0) === r8(it.rate) && r8(L.years) === r8(it.years) && (L.first || '') === (it.first || '');
    if (loans.some(same)) return dups.push({ line: it.line, msg: `Crédit du bien « ${p.name} » déjà présent` });
    const L: PropertyLoan = { id: id('l'), label: it.label, amount: it.amount, rate: it.rate, years: it.years,
      ...(it.payment ? { payment: it.payment } : {}), ...(it.insurance ? { insurance: it.insurance } : {}), ...(it.first ? { first: it.first } : {}),
      ...(it.debtShare && it.debtShare < 100 ? { debtShare: it.debtShare } : {}), ...(it.infine ? { type: 'infine' } : {}),
      ...(it.steps ? { type: 'paliers', steps: it.steps } : {}) };
    const next = { ...p, loans: [...loans, L] }; delete next.loan;
    if (typeof immoValid === 'function' && !immoValid(next)) return bad(it, 'Crédit incomplet ou invalide');
    properties[properties.indexOf(p)] = next; stats.loans++;
  });

  // 6. Autres crédits
  items.filter(it => it.nature === 'credit').forEach(it => {
    const name = it.name || (typeof CREDIT_KINDS !== 'undefined' ? CREDIT_KINDS[it.kind] : 'Crédit');
    if (credits.some(c => _cfName(c.name) === _cfName(name) && r8(c.amount) === r8(it.amount) && c.signDate === it.signDate))
      return dups.push({ line: it.line, msg: `Crédit « ${name} » déjà présent` });
    const c = { id: id('cr'), name, kind: it.kind, amount: it.amount, rate: it.rate, years: it.years, signDate: it.signDate,
      ...(it.first ? { first: it.first } : {}), insurance: it.insurance || 0, debtShare: it.debtShare || 100 };
    if (it.first && it.first < it.signDate) return bad(it, 'La première échéance doit suivre la signature');
    if (typeof creditValid === 'function' && !creditValid(c)) return bad(it, 'Crédit incomplet ou invalide');
    credits.push(c); stats.credits++;
  });

  [errors, warnings, dups].forEach(l => l.sort((x, y) => x.line - y.line));
  return { accounts, properties, credits, symbols, stats, errors, warnings, dups, newAccounts };
}

// ── Export : tout ce que l'application gère, au même format (rechargeable tel quel) ──
// → texte CSV (séparateur « ; », décimales à virgule, dates AAAA-MM-JJ). Les comptes liés à un service ou suivis par une
// adresse crypto sont exclus (leurs données viennent de la source) : skipped liste leurs noms.
function csvfExport(st: CsvPortfolio) {
  const rows: string[][] = [];
  const add = (o: Record<string, string | undefined>) => rows.push(CSVF_COLS.map(([k]) => o[k] ?? ''));
  // Jamais de notation scientifique (String(1e-7) = « 1e-7 », illisible au réimport) : 8 décimales, zéros de fin retirés
  const n = (v: string | number | null | undefined) => {
    if (v === null || v === undefined || v === '') return '';
    const s = _cfRound(+v, 8).toFixed(8).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
    return (s === '-0' ? '0' : s).replace('.', ',');
  };
  const skipped: string[] = [];
  (st.accounts || []).forEach(a => {
    if (a.sync || (a.wallets || []).length) { skipped.push(a.name); return; }
    add({ nature: 'Compte', compte: a.name, typecompte: a.type, etab: a.bank || '', devise: a.currency || '', date: a.startDate || '',
      part: a.share && a.share < 100 ? n(a.share) : '', taux: a.rate != null ? n(a.rate) : '', observateur: a.observer ? 'oui' : '' });
    if (a.lpp && a.lpp.date) {   // certificat de prévoyance, sur la ligne Compte
      const r = rows[rows.length - 1], c = (k: string) => CSVF_COLS.findIndex(([x]) => x === k), v = (x?: number | null) => (x == null ? '' : n(x));
      r[c('lppdate')] = a.lpp.date; r[c('lppavoir')] = v(a.lpp.avoir); r[c('lppcapital')] = v(a.lpp.capital); r[c('lpprente')] = v(a.lpp.pension); r[c('lpprachat')] = v(a.lpp.buyIn);
    }
    (a.cashflows || []).forEach(c => add({ nature: c.type === 'WIT' ? 'Retrait' : c.type === 'INT' ? 'Intérêts' : 'Apport', compte: a.name, date: c.date, montant: n(c.amount),
      devise: c.ccy || a.currency || '', note: c.note || '' }));
    (a.cashAdjust || []).forEach(x => Object.entries(x.balances || {}).forEach(([ccy, v]) =>
      add({ nature: 'Régularisation', compte: a.name, date: x.date, montant: n(v), devise: ccy })));
    if (a.peaYoung || a.holderBirthYear) {   // PEA jeune, année de naissance du titulaire : sur la ligne Compte
      const r = rows.find(x => x[0] === 'Compte' && x[2] === a.name), c = (k: string) => CSVF_COLS.findIndex(([x]) => x === k);
      if (r) { r[c('peajeune')] = a.peaYoung ? 'oui' : ''; r[c('naissance')] = a.holderBirthYear ? String(a.holderBirthYear) : ''; }
    }
    (a.holdings || []).forEach(h => (h.transactions || []).forEach(t => add({
      nature: { BUY: 'Achat', SELL: 'Vente', DIV: 'Dividende' }[t.type] || 'Achat', compte: a.name, date: t.date, code: h.ticker, nom: h.name,
      categorie: h.type || '', pays: h.country || '', secteur: h.sector || '', devise: h.currency || '', quantite: n(t.qty), prix: n(t.price) })));
    // Indice de comparaison et « garder le type » sur la ligne Compte ; cours saisis à la main et symboles propres aux positions
    const accRow = rows.find(r => r[0] === 'Compte' && r[2] === a.name), col = (k: string) => CSVF_COLS.findIndex(([c]) => c === k);
    const bench: Record<string, { label: string } | undefined> = typeof BENCHMARKS !== 'undefined' ? BENCHMARKS : {};
    if (accRow && a.benchmark !== undefined) accRow[col('indice')] = a.benchmark === '' ? 'Aucun' : (bench[a.benchmark]?.label || a.benchmark);
    if (accRow && a.keepType && a.keepType === a.type) accRow[col('gardertype')] = 'oui';
    (a.holdings || []).filter(h => (h.manualPrice === true && h.currentPrice > 0) || h.yahooSymbol).forEach(h => add({ nature: 'Cours', compte: a.name, code: h.ticker, nom: h.name,
      prix: h.manualPrice === true && h.currentPrice > 0 ? n(h.currentPrice) : '', devise: h.currency || '',
      date: h.manualPrice === true && h.manualAt ? new Date(h.manualAt).toISOString().slice(0, 10) : '', symbole: h.yahooSymbol || '' }));
  });
  Object.entries(st.symbols || {}).forEach(([code, e]) => { if (e && (e.yahoo || e.cg)) add({ nature: 'Symbole', code, symbole: e.yahoo || e.cg, categorie: e.cg ? 'Crypto' : '', note: e.label || '' }); });
  const kinds: Record<string, string> = typeof IMMO_KINDS !== 'undefined' ? IMMO_KINDS : {};
  (st.properties || []).forEach(p => {
    add({ nature: 'Bien', nom: p.name, categorie: kinds[p.kind] || p.kind, date: p.buyDate, prix: n(p.price), notaire: n(p.notary || 0),
      travaux: n(p.works || 0), autresfrais: n(p.otherFees || 0), revalo: n(p.growth || 0), part: p.share && p.share < 100 ? n(p.share) : '' });
    (typeof immoLoans === 'function' ? immoLoans(p) : (p.loans || [])).forEach(L => add({ nature: 'Crédit immobilier', bien: p.name, nom: L.label || '',
      montant: n(L.amount), taux: n(L.rate || 0), duree: n(L.years), mensualite: L.payment ? n(L.payment) : '', assurance: L.insurance ? n(L.insurance) : '',
      premiere: L.first || '', part: L.debtShare && L.debtShare < 100 ? n(L.debtShare) : '', typecredit: L.type === 'infine' ? 'in fine' : L.type === 'paliers' ? 'à paliers' : 'amortissable',
      paliers: L.type === 'paliers' && Array.isArray(L.steps) ? L.steps.map(x => `${x.months}:${n(x.payment)}`).join(' / ') : '' }));
  });
  const ck: Record<string, string> = typeof CREDIT_KINDS !== 'undefined' ? CREDIT_KINDS : {};
  (st.credits || []).forEach(c => add({ nature: 'Crédit', nom: c.name, categorie: ck[c.kind] || c.kind, montant: n(c.amount), taux: n(c.rate || 0),
    duree: n(c.years), date: c.signDate, premiere: c.first || '', assurance: c.insurance ? n(c.insurance) : '',
    part: c.debtShare && c.debtShare < 100 ? n(c.debtShare) : '' }));
  // Frais, règlement et échange : colonnes des lignes Achat / Vente / Dividende, dans l'ordre où elles ont été écrites ci-dessus
  {
    const txs = (st.accounts || []).filter(a => !(a.sync || (a.wallets || []).length)).flatMap(a => (a.holdings || []).flatMap(h => h.transactions || []));
    const txRows = rows.filter(r => ['Achat', 'Vente', 'Dividende'].includes(r[0]));
    const col = (k: string) => CSVF_COLS.findIndex(([c]) => c === k);
    txRows.forEach((r, i) => { const t = txs[i]; if (t) Object.entries(csvfTxCols(t)).forEach(([k, v]) => { if (v) r[col(k)] = v; }); });
  }
  const cell = (v: string) => { const s = String(v).replace(/[\r\n]+/g, ' ').replace(/"/g, '’'); return /[;"]/.test(s) ? `"${s}"` : s; };
  const text = [CSVF_COLS.map(([, l]) => l), ...rows].map(r => r.map(cell).join(';')).join('\r\n');
  return { text, skipped, count: rows.length };
}
