import { describe, expect, it } from 'vitest';
import { loadClassic } from '../helpers/load-classic.js';

// Comptes regroupés : Bourse & crypto, Épargne, Liquidités (js/screens/accounts.js)
const S = { accGroupsClosed: [] };
const g = loadClassic('js/screens/accounts.js', { globals: { S, SCREEN_BIND: {}, accShare: a => (a.share || 100) / 100 }, exports: ['accGroup', 'accGroups', 'ACC_GROUPS'] });

describe('groupes de comptes', () => {
  it('le groupe vient du type', () => {
    const t = type => g.accGroup({ type });
    expect(t("Plan d'Épargne en Actions (PEA)")).toBe('inv');
    expect(t('Compte-Titres Ordinaire')).toBe('inv');
    expect(t('Assurance-Vie')).toBe('inv');
    expect(t('Crypto / Exchange')).toBe('inv');
    expect(t('Livret A')).toBe('epa');
    expect(t('LDDS')).toBe('epa');
    expect(t("Plan Épargne Logement (PEL)")).toBe('epa');
    expect(t('Compte à terme')).toBe('epa');
    expect(t('Pilier 3a')).toBe('epa');
    expect(t("Plan d'Épargne Retraite (PER)")).toBe('epa');
    expect(t('Épargne salariale (PEE / PERCO)')).toBe('epa');
    expect(t('Compte courant')).toBe('liq');
    expect(t('')).toBe('inv');
  });
  it('groupes non vides, dans l\'ordre, ordre des comptes conservé ; total = ma part hors observateurs', () => {
    const accs = [
      { id: 'cc', type: 'Compte courant', value: 100 },
      { id: 'pea', type: 'PEA', value: 1000 },
      { id: 'cto', type: 'Compte-Titres', value: 400, share: 50 },
      { id: 'obs', type: 'Compte-Titres', value: 9999, observer: true },
    ];
    const out = g.accGroups(accs, 1300);
    expect(out.map(x => x.k)).toEqual(['inv', 'liq']);
    expect(out[0].accs.map(a => a.id)).toEqual(['pea', 'cto', 'obs']);
    expect(out[0].value).toBe(1200);
    expect(out[0].pct).toBeCloseTo(92.3, 1);
    expect(out[1].value).toBe(100);
  });
});
