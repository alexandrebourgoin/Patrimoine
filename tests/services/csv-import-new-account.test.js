// Import CSV : compte existant OU création d'un nouveau compte (type, établissement, nom), règles de création respectées
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { loadClassic } from '../helpers/load-classic.js';

const rules = loadClassic('js/features/account-rules.js', { exports: ['ACCOUNT_TYPES', 'ACCOUNT_TYPE_GROUPS', 'ACCOUNT_TYPE_INFO', 'accTypeLimitError', 'accDefaultName', 'ACC_TYPE_CCY'] });
const C = loadClassic('js/services/csv-import.js', {
  globals: { S: { accounts: [] }, ISIN_MAP: {}, SECURITIES_DB: {}, toast() {}, esc: s => String(s), registerModal() {}, recalcHolding() {}, refreshMain() {}, haptic() {}, ...rules },
  exports: ['csvNewAccountTypes', 'csvNewAccountHTML', 'csvNewAccount'],
});
const PEA = "Plan d'Épargne en Actions (PEA)";

describe('types proposés pour le nouveau compte', () => {
  it('seulement les comptes qui détiennent des titres (bourse, crypto, assurance-vie, retraite)', () => {
    const types = C.csvNewAccountTypes([]).flatMap(g => g.types.map(t => t.type));
    expect(types).toContain('Compte-Titres Ordinaire');
    expect(types).toContain(PEA);
    expect(types).toContain('Crypto / Exchange');
    expect(types).toContain('Assurance-Vie');
    expect(types).not.toContain('Livret A');
    expect(types).not.toContain('Compte courant');
  });
  it('un PEA déjà ouvert : grisé avec sa raison', () => {
    const html = C.csvNewAccountHTML([{ id: 'p', type: PEA, name: 'PEA' }]);
    expect(html).toMatch(/value="Plan d'Épargne en Actions \(PEA\)" disabled>PEA \(déjà ouvert\)/);
    expect(html).toContain('id="csv-new-type"');
    expect(html).toContain('id="csv-new-bank"');
    expect(html).toContain('id="csv-new-name"');
  });
});

describe('création du compte', () => {
  it('type, établissement et nom saisis ; devise imposée par le type', () => {
    const r = C.csvNewAccount({ type: PEA, bank: ' Boursorama ', name: 'Mon PEA' }, [], 1000);
    expect(r.acc).toMatchObject({ name: 'Mon PEA', type: PEA, bank: 'Boursorama', currency: 'EUR', holdings: [], cashflows: [] });
    expect(r.acc.id).toMatch(/^csv_/);
  });
  it('sans nom : nom proposé d\'après le type et l\'établissement, numéroté s\'il existe déjà', () => {
    expect(C.csvNewAccount({ type: 'Compte-Titres Ordinaire', bank: 'Degiro' }, []).acc.name).toBe('Compte-titres Degiro');
    expect(C.csvNewAccount({ type: 'Compte-Titres Ordinaire', bank: 'Degiro' }, [{ name: 'Compte-titres Degiro' }]).acc.name).toBe('Compte-titres Degiro 2');
  });
  it('refusé : second PEA, type absent ou inconnu', () => {
    expect(C.csvNewAccount({ type: PEA }, [{ id: 'p', type: PEA }]).error).toContain('Un seul compte');
    expect(C.csvNewAccount({ type: '' }, []).error).toBe('Choisis le type du nouveau compte');
    expect(C.csvNewAccount({ type: 'SCPI' }, []).error).toBe('Choisis le type du nouveau compte');
  });
});

describe('fenêtre d\'import', () => {
  const src = readFileSync('js/services/csv-import.js', 'utf8');
  it('compte existant présélectionné, option « Créer un nouveau compte », champs affichés seulement pour la création', () => {
    expect(src).toContain('<optgroup label="Compte existant">');
    expect(src).toContain('➕ Créer un nouveau compte');
    expect(src).toContain("classList.toggle('hidden', sel.value !== '__new__')");
  });
  it('le compte n\'est ajouté qu\'à la confirmation de l\'import, avec les règles du type choisi', () => {
    expect(src).not.toContain("name: 'Compte importé'");
    const confirm = src.slice(src.indexOf('function confirmImport'));
    expect(confirm.indexOf('csvNewAccount(')).toBeLessThan(confirm.indexOf('csvRejectedTickers('));
    expect(confirm).toContain('if (isNew) S.accounts.push(targetAcc);');
  });
});
