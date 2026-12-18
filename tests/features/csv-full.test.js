import { describe, expect, it } from 'vitest';
import '../../src/utils.ts';
import { loadClassic } from '../helpers/load-classic.js';

// Import / export CSV « Mon Patrimoine » (js/features/csv-full.ts), avec les VRAIES règles de l'application
const PU = globalThis.PU;
const rules = loadClassic('js/features/account-rules.ts', { exports: ['ACCOUNT_TYPES', 'accTypeLimitError', 'assetTypeError'] });
const txc = loadClassic('js/features/transaction-check.ts', { globals: { PU, fmtDate: d => d }, exports: ['txCheckAdd'] });
const perf = loadClassic('js/features/account-perf.ts', { globals: { PU }, exports: ['accFlows'] });
const env = loadClassic('js/features/tax-envelope.ts', { globals: { PU, ...perf }, exports: ['envelopeDepositError'] });
const cash = loadClassic('js/features/cash-pockets.ts', { globals: { PU }, exports: ['cashAdjustApply', 'cashAdjustDateError'] });
const loan = loadClassic('js/features/loan-calc.ts', { exports: ['loanSchedule', 'loanAddMonths'] });
const im = loadClassic('js/features/realestate-calc.ts', { globals: { ...loan }, exports: ['immoValid', 'immoLoans', 'IMMO_KINDS'] });
const cr = loadClassic('js/features/credits.ts', { globals: { ...loan, S: {} }, exports: ['creditValid', 'CREDIT_KINDS'] });
const SECURITIES_DB = { CW8: { name: 'Amundi MSCI World', type: 'ETF', country: 'Europe', currency: 'EUR' }, AAPL: { name: 'Apple', type: 'Action', country: 'États-Unis', currency: 'USD' } };
const G = { ...rules, ...txc, ...env, ...cash, ...im, ...cr, SECURITIES_DB, ISIN_MAP: { FR0010315770: { ticker: 'CW8', name: 'Amundi MSCI World' } }, FX_RATES: { EUR: 1, USD: 1.08, GBP: 1.16, CHF: 1.05, JPY: 163 } };
// version sans prêt in fine (main) : pas de loanIsInFine, les lignes « in fine » sont refusées
const F = loadClassic('js/features/csv-full.ts', { globals: G, exports: ['csvfTable', 'csvfIsFormat', 'csvfParse', 'csvfPlan', 'csvfExport', 'csvfNum', 'csvfDate', 'CSVF_COLS'] });

const TODAY = '2026-12-05';
let n = 0;
const ids = p => `${p}${++n}`;
const st = over => ({ accounts: [], properties: [], credits: [], today: TODAY, appCcy: 'EUR', ids, ...over });
const HDR = 'Nature;Date;Compte;Type de compte;Établissement;Devise;Code;Nom;Catégorie;Pays;Secteur;Quantité;Prix;Montant;Taux (%);Durée (ans);Mensualité;Assurance (€/mois);Part (%);Bien;Type de crédit;Première échéance;Frais de notaire;Travaux;Autres frais;Revalorisation (%/an);Observateur;Note';
const row = o => F.CSVF_COLS.map(([k]) => o[k] ?? '').join(';');
const plan = (lines, s = st()) => F.csvfPlan(F.csvfParse(F.csvfTable([HDR, ...lines].join('\n'))), s);

describe('lecture des cellules', () => {
  it('nombres français ou anglais, %, €, vides', () => {
    expect(F.csvfNum('1 234,56')).toBe(1234.56);
    expect(F.csvfNum('1,234.56')).toBe(1234.56);
    expect(F.csvfNum('3,1 %')).toBe(3.1);
    expect(F.csvfNum('300 €')).toBe(300);
    expect(F.csvfNum('-12,5')).toBe(-12.5);
    expect(F.csvfNum('')).toBe(null);
    expect(F.csvfNum('abc')).toBeNaN();
  });
  it('notation scientifique (fichier écrit par un autre outil) : acceptée', () => {
    expect(F.csvfNum('1e-7')).toBe(1e-7);
    expect(F.csvfNum('1,2e-7')).toBe(1.2e-7);
    expect(F.csvfNum('2E3')).toBe(2000);
    expect(F.csvfNum('1e')).toBeNaN();
  });
  it('dates AAAA-MM-JJ ou JJ/MM/AAAA ; une date impossible est refusée', () => {
    expect(F.csvfDate('2026-03-01')).toBe('2026-03-01');
    expect(F.csvfDate('01/03/2026')).toBe('2026-03-01');
    expect(F.csvfDate('1.3.2026')).toBe('2026-03-01');
    expect(F.csvfDate('31/02/2026')).toBe(null);
    expect(F.csvfDate('2024-03-15T23:30-05:00')).toBe('2024-03-15');
    expect(F.csvfDate('2024-03-15 9:30')).toBe('2024-03-15');
    expect(F.csvfDate('2024-02-30 10:00')).toBeNull();
    expect(F.csvfDate('')).toBe('');
  });
  it('guillemets, "" échappés, BOM, numéros de ligne conservés', () => {
    const t = F.csvfTable('﻿a;b\n\n"x;y";"il dit ""oui"""');
    expect(t).toEqual([['a', 'b'], [''], ['x;y', 'il dit "oui"']]);
    expect(F.csvfIsFormat(t[0])).toBe(false);
    expect(F.csvfIsFormat(['Nature', 'Date'])).toBe(true);
  });
});

describe('import', () => {
  it('compte, apports, retrait, achats, dividende, vente, régularisation (2 devises), bien + 2 crédits, crédit conso', () => {
    const p = plan([
      row({ nature: 'Compte', compte: 'CTO Degiro', typecompte: 'Compte-Titres Ordinaire', etab: 'Degiro', devise: 'EUR', date: '2024-01-02' }),
      row({ nature: 'Apport', compte: 'CTO Degiro', date: '2024-01-03', montant: '10 000,00', note: 'virement' }),
      row({ nature: 'Achat', compte: 'CTO Degiro', date: '2024-01-04', code: 'FR0010315770', quantite: '10', prix: '450,5' }),
      row({ nature: 'Achat', compte: 'cto degiro', date: '2024-02-01', code: 'AAPL', quantite: '5', prix: '180', devise: 'USD' }),
      row({ nature: 'Dividende', compte: 'CTO Degiro', date: '2024-05-10', code: 'AAPL', quantite: '5', prix: '0,24' }),
      row({ nature: 'Vente', compte: 'CTO Degiro', date: '2024-06-01', code: 'CW8', quantite: '4', prix: '480' }),
      row({ nature: 'Retrait', compte: 'CTO Degiro', date: '2024-07-01', montant: '500' }),
      row({ nature: 'Régularisation', compte: 'CTO Degiro', date: '2024-08-01', montant: '1200', devise: 'EUR' }),
      row({ nature: 'Régularisation', compte: 'CTO Degiro', date: '2024-08-01', montant: '-30', devise: 'USD' }),
      row({ nature: 'Bien', nom: 'Appartement', categorie: 'Résidence principale', date: '2021-03-01', prix: '320 000', notaire: '24000', part: '60', revalo: '1,5' }),
      row({ nature: 'Crédit immobilier', bien: 'Appartement', nom: 'Prêt principal', montant: '250000', taux: '1,35', duree: '20', assurance: '30', premiere: '2021-04-05' }),
      row({ nature: 'Crédit immobilier', bien: 'appartement', nom: 'PTZ', montant: '40000', taux: '0', duree: '20', part: '50' }),
      row({ nature: 'Crédit', nom: 'Voiture', categorie: 'Crédit auto', montant: '20000', taux: '3,9', duree: '5', date: '2024-01-10' }),
    ]);
    expect(p.errors).toEqual([]);
    expect(p.dups).toEqual([]);
    expect(p.stats).toEqual({ accounts: 1, tx: 4, flows: 2, adj: 1, properties: 1, loans: 2, credits: 1, prices: 0, symbols: 0 });
    const a = p.accounts[0];
    expect(a).toMatchObject({ name: 'CTO Degiro', type: 'Compte-Titres Ordinaire', bank: 'Degiro', currency: 'EUR', startDate: '2024-01-02' });
    expect(a.cashflows.map(c => [c.type, c.amount, c.ccy, c.note])).toEqual([['DEP', 10000, 'EUR', 'virement'], ['WIT', 500, 'EUR', '']]);
    expect(a.cashAdjust).toEqual([{ id: expect.any(String), date: '2024-08-01', balances: { EUR: 1200, USD: -30 } }]);
    const cw8 = a.holdings.find(h => h.ticker === 'CW8'), aapl = a.holdings.find(h => h.ticker === 'AAPL');
    expect(cw8).toMatchObject({ name: 'Amundi MSCI World', type: 'ETF', currency: 'EUR' });   // ISIN → ticker de la base
    expect(cw8.transactions.map(t => [t.type, t.qty, t.price])).toEqual([['BUY', 10, 450.5], ['SELL', 4, 480]]);
    expect(aapl).toMatchObject({ type: 'Action', currency: 'USD' });
    expect(aapl.transactions.map(t => t.type)).toEqual(['BUY', 'DIV']);
    const prop = p.properties[0];
    expect(prop).toMatchObject({ name: 'Appartement', kind: 'main', price: 320000, notary: 24000, share: 60, growth: 1.5 });
    expect(prop.loans.map(L => [L.label, L.amount, L.rate, L.years, L.insurance, L.first, L.debtShare])).toEqual([
      ['Prêt principal', 250000, 1.35, 20, 30, '2021-04-05', undefined], ['PTZ', 40000, 0, 20, undefined, undefined, 50]]);
    expect(p.credits[0]).toMatchObject({ name: 'Voiture', kind: 'auto', amount: 20000, rate: 3.9, years: 5, signDate: '2024-01-10', debtShare: 100 });
  });

  it('compte inconnu sans ligne Compte : créé si « Type de compte » est rempli, sinon ligne refusée', () => {
    const p = plan([
      row({ nature: 'Apport', compte: 'Livret A', typecompte: 'Livret A', date: '2025-01-01', montant: '100' }),
      row({ nature: 'Apport', compte: 'Inconnu', date: '2025-01-01', montant: '100' }),
    ]);
    expect(p.newAccounts.map(a => a.name)).toEqual(['Livret A']);
    expect(p.errors).toEqual([{ line: 3, msg: expect.stringContaining('Compte « Inconnu » inconnu') }]);
  });

  it('règles de l\'application : signalées mais jamais bloquantes ; seules les incohérences (vente excessive, régularisation future, vente d\'un titre jamais acheté) sont refusées', () => {
    const pea = { id: 'p', name: 'PEA', type: "Plan d'Épargne en Actions (PEA)", currency: 'EUR', holdings: [], cashflows: [] };
    const p = plan([
      row({ nature: 'Compte', compte: 'X', typecompte: 'Compte bidon' }),
      row({ nature: 'Achat', compte: 'PEA', date: '2025-01-02', code: 'AAPL', quantite: '1', prix: '200' }),
      row({ nature: 'Achat', compte: 'PEA', date: '2025-01-02', code: 'CW8', quantite: '1', prix: '500' }),
      row({ nature: 'Vente', compte: 'PEA', date: '2025-01-03', code: 'CW8', quantite: '2', prix: '500' }),
      row({ nature: 'Apport', compte: 'PEA', date: '2025-01-01', montant: '160000' }),
      row({ nature: 'Compte', compte: 'PEA 2', typecompte: "Plan d'Épargne en Actions (PEA)" }),
      row({ nature: 'Régularisation', compte: 'PEA', date: '2027-01-01', montant: '10' }),
      row({ nature: 'Vente', compte: 'PEA', date: '2025-01-03', code: 'MC', quantite: '1', prix: '500' }),
    ], st({ accounts: [pea] }));
    const err = l => p.errors.find(e => e.line === l)?.msg || '';
    const warn = l => p.warnings.find(e => e.line === l)?.msg || '';
    expect(warn(2)).toContain('non proposé');            // compte créé, à reclasser
    expect(warn(3)).toContain('AAPL');                   // action américaine sur un PEA : importée, signalée
    expect(err(5)).toContain('CW8');                     // vente de 2 pour 1 détenu : refusée
    expect(warn(6)).toContain('plafond');                // apport au-delà du plafond : importé, signalé
    expect(warn(7)).not.toBe('');                        // deuxième PEA : créé, signalé
    expect(err(8)).toContain('futur');
    expect(err(9)).toContain('jamais acheté');
    expect(p.errors.map(e => e.line)).toEqual([5, 8, 9]);
    expect(p.stats).toMatchObject({ accounts: 2, tx: 2, flows: 1 });
    expect(p.accounts.find(a => a.name === 'PEA').holdings.map(h => h.ticker).sort()).toEqual(['AAPL', 'CW8']);
  });

  it('lignes illisibles : nature, nombre, date, devise ; les autres lignes sont importées', () => {
    const p = plan([
      row({ nature: 'Truc' }),
      row({ nature: 'Apport', compte: 'A', typecompte: 'Livret A', date: '2025-13-01', montant: '1' }),
      row({ nature: 'Apport', compte: 'A', typecompte: 'Livret A', date: '2025-01-01', montant: 'beaucoup' }),
      row({ nature: 'Apport', compte: 'A', typecompte: 'Livret A', date: '2025-01-01', montant: '1', devise: 'XYZ' }),
      row({ nature: 'Apport', compte: 'A', typecompte: 'Livret A', date: '2025-01-01', montant: '1' }),
    ]);
    expect(p.errors.map(e => e.line)).toEqual([2, 3, 4, 5]);
    expect(p.stats.flows).toBe(1);
  });

  it('prêt in fine refusé tant que la version ne le gère pas', () => {
    const p = plan([
      row({ nature: 'Bien', nom: 'Studio', categorie: 'Bien locatif', date: '2023-01-01', prix: '100000' }),
      row({ nature: 'Crédit immobilier', bien: 'Studio', montant: '80000', taux: '3', duree: '15', typecredit: 'in fine' }),
    ]);
    expect(p.errors).toEqual([{ line: 3, msg: expect.stringContaining('in fine') }]);
  });
});

describe('prêt à paliers', () => {
  // version qui gère les paliers : loanIsSteps et la validation des paliers (immoValid → loanStepsPlan)
  const loan2 = loadClassic('js/features/loan-calc.ts', { exports: ['loanSchedule', 'loanAddMonths', 'loanIsInFine', 'loanIsSteps', 'loanStepsPlan'] });
  const im2 = loadClassic('js/features/realestate-calc.ts', { globals: { ...loan2 }, exports: ['immoValid', 'immoLoans', 'IMMO_KINDS'] });
  const F2 = loadClassic('js/features/csv-full.ts', { globals: { ...G, ...im2, ...loan2 }, exports: ['csvfTable', 'csvfParse', 'csvfPlan', 'csvfExport', 'CSVF_COLS'] });
  const row2 = o => F2.CSVF_COLS.map(([k]) => o[k] ?? '').join(';');
  const HDR2 = F2.CSVF_COLS.map(([, l]) => l).join(';');
  const plan2 = lines => F2.csvfPlan(F2.csvfParse(F2.csvfTable([HDR2, ...lines].join('\n'))), st());
  const bien = row2({ nature: 'Bien', nom: 'Appart', categorie: 'Résidence principale', date: '2024-12-05', prix: '300000' });
  it('import : colonne Paliers « mois:mensualité / … », export puis réimport identiques', () => {
    const p = plan2([bien, row2({ nature: 'Crédit immobilier', bien: 'Appart', montant: '255000', taux: '3,2', duree: '20', assurance: '34,18',
      typecredit: 'à paliers', paliers: '120:732,25' })]);
    expect(p.errors).toEqual([]);
    expect(p.properties[0].loans[0]).toMatchObject({ type: 'paliers', steps: [{ months: 120, payment: 732.25 }], amount: 255000 });
    const out = F2.csvfExport(p);
    expect(out.text).toContain(';à paliers;');
    expect(out.text).toContain(';120:732,25;');
    const again = F2.csvfPlan(F2.csvfParse(F2.csvfTable(out.text)), st());
    expect(again.errors).toEqual([]);
    expect(again.properties[0].loans[0].steps).toEqual([{ months: 120, payment: 732.25 }]);
  });
  it('paliers absents, illisibles ou trop longs : ligne refusée avec un message clair', () => {
    const L = paliers => row2({ nature: 'Crédit immobilier', bien: 'Appart', montant: '100000', taux: '3', duree: '10', typecredit: 'paliers', paliers });
    const p = plan2([bien, L(''), L('120-500'), L('120:500')]);
    expect(p.errors).toEqual([
      { line: 3, msg: expect.stringContaining('colonne Paliers obligatoire') },
      { line: 4, msg: expect.stringContaining('Palier illisible') },
      { line: 5, msg: 'Crédit incomplet ou invalide' },   // 120 mois de paliers pour un crédit de 120 mois : plus de dernier palier
    ]);
  });
  it('version sans prêt à paliers : ligne refusée', () => {
    const p = F.csvfPlan(F.csvfParse(F.csvfTable([HDR2, row2({ nature: 'Bien', nom: 'Appart', date: '2024-12-05', prix: '300000' }),
      row2({ nature: 'Crédit immobilier', bien: 'Appart', montant: '100000', taux: '3', duree: '10', typecredit: 'à paliers', paliers: '60:500' })].join('\n'))), st());
    expect(p.errors).toEqual([{ line: 3, msg: "Prêt à paliers : pas encore géré par cette version de l'application" }]);
  });
});

describe('export puis réimport', () => {
  const source = () => {
    const p = plan([
      row({ nature: 'Compte', compte: 'CTO', typecompte: 'Compte-Titres Ordinaire', devise: 'EUR', part: '50', observateur: '' }),
      row({ nature: 'Compte', compte: 'Livret A', typecompte: 'Livret A', taux: '2,4' }),
      row({ nature: 'Apport', compte: 'CTO', date: '2024-01-03', montant: '1000', note: 'a;b "c"' }),
      row({ nature: 'Achat', compte: 'CTO', date: '2024-01-04', code: 'CW8', quantite: '1,5', prix: '450,25' }),
      row({ nature: 'Régularisation', compte: 'CTO', date: '2024-08-01', montant: '300' }),
      row({ nature: 'Apport', compte: 'Livret A', date: '2024-02-01', montant: '5000' }),
      row({ nature: 'Bien', nom: 'Appartement', categorie: 'Résidence principale', date: '2021-03-01', prix: '320000' }),
      row({ nature: 'Crédit immobilier', bien: 'Appartement', montant: '250000', taux: '1,35', duree: '20' }),
      row({ nature: 'Crédit', nom: 'Voiture', categorie: 'auto', montant: '20000', taux: '3,9', duree: '5', date: '2024-01-10' }),
    ]);
    expect(p.errors).toEqual([]);
    return p;
  };
  const strip = o => JSON.parse(JSON.stringify(o, (k, v) => (k === 'id' ? undefined : v)));

  it('on retrouve exactement les mêmes données dans un appareil vide', () => {
    const p = source();
    const out = F.csvfExport(p);
    expect(out.text.split('\r\n')[0].startsWith(HDR + ';Paliers;')).toBe(true);   // colonnes ajoutées à la fin : les anciens fichiers (HDR) restent lisibles
    expect(out.count).toBe(9);
    const again = F.csvfPlan(F.csvfParse(F.csvfTable(out.text)), st());
    expect(again.errors).toEqual([]);
    expect(strip(again.accounts)).toEqual(strip(p.accounts));
    expect(strip(again.properties)).toEqual(strip(p.properties));
    expect(strip(again.credits)).toEqual(strip(p.credits));
  });
  it('réimporter le même fichier par-dessus : tout est doublon, rien ne change', () => {
    const p = source();
    const again = F.csvfPlan(F.csvfParse(F.csvfTable(F.csvfExport(p).text)), st({ accounts: p.accounts, properties: p.properties, credits: p.credits }));
    expect(again.errors).toEqual([]);
    expect(again.stats).toEqual({ accounts: 0, tx: 0, flows: 0, adj: 0, properties: 0, loans: 0, credits: 0, prices: 0, symbols: 0 });
    expect(again.dups).toHaveLength(9);
    expect(strip(again.accounts)).toEqual(strip(p.accounts));
  });
  it('deux achats identiques le même jour : un seul existe déjà → le second est ajouté', () => {
    const p = source();
    const line = row({ nature: 'Achat', compte: 'CTO', date: '2024-01-04', code: 'CW8', quantite: '1,5', prix: '450,25' });
    const again = plan([line, line], st({ accounts: p.accounts }));
    expect(again.dups).toHaveLength(1);
    expect(again.stats.tx).toBe(1);
  });
  it('intérêts d\'un livret : exportés « Intérêts », réimportés en INT (ni apport ni retrait)', () => {
    const livret = { id: 'a1', name: 'Livret A', type: 'Livret A', currency: 'EUR', holdings: [],
      cashflows: [{ id: 'c1', date: '2025-01-01', type: 'DEP', amount: 1000, ccy: 'EUR' }, { id: 'c2', date: '2025-12-31', type: 'INT', amount: 12.5, ccy: 'EUR' }] };
    const out = F.csvfExport({ accounts: [livret], properties: [], credits: [] });
    expect(out.text).toContain('Intérêts;2025-12-31;Livret A');
    expect(out.text).not.toContain('Apport;2025-12-31');
    const again = F.csvfPlan(F.csvfParse(F.csvfTable(out.text)), st());
    expect(again.errors).toEqual([]);
    expect(again.accounts[0].cashflows.map(c => [c.type, c.amount])).toEqual([['DEP', 1000], ['INT', 12.5]]);
    expect(perf.accFlows(again.accounts[0], v => v)).toHaveLength(1);   // seul l'apport est un flux de performance
    // réimporté par-dessus : doublon, pas un second mouvement
    const twice = F.csvfPlan(F.csvfParse(F.csvfTable(out.text)), st({ accounts: again.accounts }));
    expect(twice.stats.flows).toBe(0);
    expect(twice.dups).toHaveLength(3);
  });
  it('petites quantités (crypto) : jamais de notation scientifique, les entiers gardent leurs zéros', () => {
    const cto = { id: 'a1', name: 'Crypto', type: 'Compte-Titres Ordinaire', currency: 'EUR', cashflows: [],
      holdings: [{ ticker: 'BTC', name: 'Bitcoin', type: 'Crypto', country: 'Inconnu', sector: 'Crypto', currency: 'EUR',
        transactions: [{ date: '2026-01-02', type: 'BUY', qty: 0.0000001, price: 100000 }, { date: '2026-01-03', type: 'BUY', qty: 1234.5, price: 0.00000012 }] }] };
    const out = F.csvfExport({ accounts: [cto], properties: [], credits: [] });
    expect(out.text).not.toMatch(/\de-\d/);
    expect(out.text).toContain(';0,0000001;100000');
    expect(out.text).toContain(';1234,5;0,00000012');
    const again = F.csvfPlan(F.csvfParse(F.csvfTable(out.text)), st());
    expect(again.errors).toEqual([]);
    expect(again.accounts[0].holdings[0].transactions.map(t => [t.qty, t.price])).toEqual([[1e-7, 100000], [1234.5, 1.2e-7]]);
  });
  it('comptes liés à un service ou suivis par une adresse : exclus de l\'export, refusés à l\'import', () => {
    const linked = { id: 'l', name: 'eToro', type: 'Compte-Titres Ordinaire', sync: { provider: 'etoro' }, holdings: [], cashflows: [] };
    const out = F.csvfExport({ accounts: [linked], properties: [], credits: [] });
    expect(out.skipped).toEqual(['eToro']);
    const p = plan([row({ nature: 'Apport', compte: 'eToro', date: '2025-01-01', montant: '1' })], st({ accounts: [linked] }));
    expect(p.errors[0].msg).toContain('lecture seule');
  });
});
