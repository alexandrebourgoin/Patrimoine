import { describe, expect, it } from 'vitest';
import { loadClassic } from '../helpers/load-classic.js';

// Comptes regroupés : Bourse et crypto, Assurance-vie et retraite, Comptes courants, Livrets (js/screens/accounts.ts)
const S = { accGroupsClosed: [] };

describe('groupes de comptes', () => {
  const rules = loadClassic('js/features/account-rules.ts', { exports: ['ACCOUNT_TYPE_GROUPS', 'accTypeTone'] });
  const G = loadClassic('js/screens/accounts.ts', { globals: { S, SCREEN_BIND: {}, accShare: a => (a.share || 100) / 100, ...rules }, exports: ['accGroup', 'accGroups', 'accGroupList'] });
  it('les 4 catégories du choix du type à la création, dans le même ordre et avec leur couleur', () => {
    expect(G.accGroupList().map(x => x.label)).toEqual(rules.ACCOUNT_TYPE_GROUPS.map(x => x.label));
    expect(G.accGroupList()[0].color).toBe('var(--tp-bourse)');
  });
  it('chaque type de la liste est dans sa catégorie ; un type hors liste est rangé d\'après son nom', () => {
    rules.ACCOUNT_TYPE_GROUPS.forEach(gr => gr.types.forEach(type => expect(G.accGroup({ type })).toBe(gr.tone)));
    expect(G.accGroup({ type: 'Compte à terme' })).toBe('livret');
    expect(G.accGroup({ type: 'Compte courant joint' })).toBe('courant');   // saisie libre : le mot « courant » suffit
    expect(G.accGroup({ type: 'Livret A' })).toBe('livret');
    expect(G.accGroup({ type: 'Compte courant' })).toBe('courant');
    expect(G.accGroup({ type: 'Contrat retraite' })).toBe('retraite');
    expect(G.accGroup({ type: 'SCPI' })).toBe('bourse');
    expect(G.accGroup({ type: '' })).toBe('bourse');
  });
  it('groupes non vides, dans l\'ordre, ordre des comptes conservé ; total = ma part hors observateurs', () => {
    const accs = [
      { id: 'cc', type: 'Compte courant', value: 100 },
      { id: 'pea', type: "Plan d'Épargne en Actions (PEA)", value: 1000 },
      { id: 'cto', type: 'Compte-Titres Ordinaire', value: 400, share: 50 },
      { id: 'obs', type: 'Compte-Titres Ordinaire', value: 9999, observer: true },
      { id: '3a', type: 'Pilier 3a', value: 300 },
      { id: 'la', type: 'Livret A', value: 50 },
    ];
    const out = G.accGroups(accs, 1600);
    expect(out.map(x => x.k)).toEqual(['bourse', 'retraite', 'courant', 'livret']);
    expect(out.map(x => x.label)).toEqual(['Bourse et crypto', 'Assurance-vie et retraite', 'Comptes courants', 'Livrets']);
    expect(out[2].accs.map(a => a.id)).toEqual(['cc']);
    expect(out[3].accs.map(a => a.id)).toEqual(['la']);
    expect(out[0].accs.map(a => a.id)).toEqual(['pea', 'cto', 'obs']);
    expect(out[0].value).toBe(1200);
    expect(out[0].pct).toBeCloseTo(75);
    expect(out[1].accs.map(a => a.id)).toEqual(['3a']);
  });
  it('par établissement : casse, accents et espaces ignorés ; du plus gros au plus petit, « Sans établissement » en dernier', () => {
    const accs = [
      { id: 'x', value: 9000 },
      { id: 'a', bank: 'Crédit Agricole', value: 100 },
      { id: 'b', bank: 'Boursorama', value: 1000, share: 50 },
      { id: 'c', bank: '  credit   agricole ', value: 300 },
      { id: 'o', bank: 'Boursorama', value: 9999, observer: true },
    ];
    const out = G.accGroups(accs, 9900, 'bank');
    expect(out.map(x => x.label)).toEqual(['Boursorama', 'Crédit Agricole', 'Sans établissement']);
    expect(out.map(x => x.k)).toEqual(['bank:boursorama', 'bank:credit agricole', 'bank:']);
    expect(out.map(x => x.value)).toEqual([500, 400, 9000]);
    expect(out[1].accs.map(a => a.id)).toEqual(['a', 'c']);
    expect(out[2].color).toBe('var(--text2)');
    expect(out[0].color).not.toBe(out[1].color);
  });
});
