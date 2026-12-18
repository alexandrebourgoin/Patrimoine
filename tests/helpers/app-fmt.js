import '../../src/utils.ts';

// Helpers d'affichage et de calcul identiques à ceux de mon-patrimoine.ts (même PU, mêmes taux), pour les tests d'écrans.
// `S` est lu à l'appel (devise, confidentialité) : le test le modifie librement.
export const FX = { EUR: 1, USD: 1.08, GBP: 1.16, CHF: 1.05, JPY: 163 };
export function appFmt(S) {
  const PU = globalThis.PU;
  const fmtCur = v => PU.fmtCur(v, S.currency);
  const fmtNative = (v, c) => PU.fmtNative(v, c);
  return {
    PU, fmtCur, fmtNative,
    fmtPct: v => PU.fmtPct(v), pctClass: v => PU.pctClass(v), fmtDate: s => PU.fmtDate(s), initials: n => PU.initials(n), esc: s => PU.esc(s),
    timeSince: ts => PU.timeSince(ts),
    toRefCcy: (a, c) => PU.toRefCcy(a, c, FX, S.currency),
    accTotal: a => PU.accTotal(a, FX, S.currency), accSum: h => PU.accSum(h),
    recalcHolding: h => PU.recalcHolding(h, FX, S.currency),
    computeRealizedPnL: h => PU.computeRealizedPnL(h),
    masked: v => (S.privacy ? '<span class="prv">● ● ●</span>' : fmtCur(v)),
    maskedNative: (v, c) => (S.privacy ? '<span class="prv">● ● ●</span>' : fmtNative(v, c)),
    // Plafonds en euros (js/features/tax-envelope.ts)
    envConvEur: (a, c) => PU.toRefCcy(a, c, FX, S.currency) / (PU.toRefCcy(1, 'EUR', FX, S.currency) || 1),
    maskedEur: v => (S.privacy ? '<span class="prv">● ● ●</span>' : (S.currency || 'EUR') === 'EUR' ? fmtCur(v) : fmtNative(v, 'EUR')),
  };
}
