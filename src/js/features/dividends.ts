// Dividendes reçus : totaux par année, 12 derniers mois, mois de l'année en cours, lignes qui versent le plus.
// Fonctions PURES (comptes, date et conversion passés en paramètres). Source : les mouvements « Dividende » (DIV) des
// positions, montant = quantité × prix dans la devise du titre. Aucune donnée en ligne : seulement ce qui a été saisi
// ou importé. Comptes observés exclus ; un compte détenu à plusieurs compte pour MA part (shareOf).

interface DividendHolding { ticker?: string; name?: string; currency?: string; transactions?: readonly { date: string; type: string; qty?: number | string; price?: number | string }[] }
interface DividendAccount { id: string; name?: string; observer?: boolean; holdings?: readonly DividendHolding[] }

// conv(montant, devise du titre) → devise appli ; shareOf(compte) → part détenue (0 à 1)
function dividendsData(accounts: readonly DividendAccount[], today: string, conv: (v: number, ccy: string) => number = v => v,
  shareOf: (acc: DividendAccount) => number = () => 1) {
  const year = +today.slice(0, 4);
  const from12 = (() => { const d = new Date(today + 'T00:00:00Z'); d.setUTCFullYear(d.getUTCFullYear() - 1); return d.toISOString().slice(0, 10); })();
  const byYear: Record<number, number> = {};
  const months = Array.from({ length: 12 }, () => 0);          // année en cours, janvier → décembre
  const byLine: Record<string, { name: string; ticker: string; amount: number }> = {};
  let last12 = 0, count = 0;
  (accounts || []).filter(a => a && !a.observer).forEach(a => {
    const k = shareOf(a);
    (a.holdings || []).forEach(h => (h.transactions || []).forEach(tx => {
      if (!tx || tx.type !== 'DIV' || !/^\d{4}-\d{2}-\d{2}$/.test(tx.date || '') || tx.date > today) return;
      const v = conv((+(tx.qty ?? 0) || 0) * (+(tx.price ?? 0) || 0), h.currency || 'EUR') * k;
      if (!(v > 0)) return;
      count++;
      const y = +tx.date.slice(0, 4);
      byYear[y] = (byYear[y] || 0) + v;
      if (y === year) months[+tx.date.slice(5, 7) - 1] += v;
      if (tx.date > from12) {
        last12 += v;
        const key = h.ticker || h.name || '?';
        if (!byLine[key]) byLine[key] = { name: h.name || key, ticker: h.ticker || '', amount: 0 };
        byLine[key].amount += v;
      }
    }));
  });
  const top = Object.values(byLine).sort((x, y) => y.amount - x.amount).slice(0, 5);
  const years = Object.keys(byYear).map(Number).sort((x, y) => y - x).slice(0, 5).map(y => ({ year: y, amount: byYear[y] }));
  return { count, last12, year, thisYear: byYear[year] || 0, lastYear: byYear[year - 1] || 0, months, years, top };
}
