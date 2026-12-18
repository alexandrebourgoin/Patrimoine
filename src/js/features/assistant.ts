// Moteur de l'Assistant (100 % local, déterministe) : des CONSTATS chiffrés sur le portefeuille, pas des conseils — fonctions pures sur S.
// Règle d'écriture (11/12/2026) : dire ce qui est (« ce titre pèse 31 % »), jamais ce qu'il faudrait faire (« envisagez d'alléger ») :
// une recommandation personnalisée sur des instruments financiers relève du conseil en investissement, réglementé (statut CIF, AMF).
// analyzePortfolio(S) ne dépend que de son argument et de FX/devise via S ; assistantAlertCount() lit S global.

// ── ASSISTANT (moteur de règles local) ──
// Analyse 100% déterministe, hors-ligne, aucune donnée envoyée.
// Renvoie une liste de recos triées par sévérité (3 = important, 2 = à surveiller, 1 = suggestion).
interface PortfolioRecommendation {
  sev: number;
  icon: string;
  title: string;
  detail: string;
  accId?: string;
  holdId?: string;
}

function analyzePortfolio(S: Pick<AppState, "accounts" | "currency" | "targets" | "watchlist">) {
  const recos: PortfolioRecommendation[] = [];
  const accs = S.accounts.filter(a => !a.observer);
  // Positions soldées (plus aucune quantité, mouvements gardés) : ce ne sont plus des lignes du portefeuille
  const held = (h: AppHolding) => !(typeof holdingClosed === 'function' && holdingClosed(h));
  const all  = accs.flatMap(a => a.holdings.filter(held).map(h => ({ h, acc: a })));
  const vOf  = (h: AppHolding) => (h.valueRef ?? h.value ?? 0);
  // liquidités non investies (l'avoir d'un 2e pilier n'en est pas : il est bloqué jusqu'à la retraite)
  const cashTot = accs.filter(a => !(typeof isLppAccount === 'function' && isLppAccount(a))).reduce((s, a) => s + accCash(a), 0);
  const tot  = all.reduce((s, x) => s + vOf(x.h), 0) + cashTot;
  if (!all.length || tot <= 0) return recos;
  const appCcy = S.currency || 'EUR';
  const pct = (v: number) => (v / tot) * 100;

  // Fonds euros (capital garanti) et positions Cash : ni concentration, ni secteur, ni zone (12/12, retour de Julien).
  // ETF et fonds : déjà diversifiés, ils ne comptent pas dans la concentration par ligne (même règle que le profil investisseur).
  const stable = (h: AppHolding) => h.type === 'Cash' || (h.type as string) === 'Fonds euros' || (typeof isFondsEuros === 'function' && isFondsEuros(h));
  const fund = (h: AppHolding) => h.type === 'ETF';
  const exposed = all.filter(x => !stable(x.h));

  // 1. Concentration par titre isolé (agrégé par ticker, tous comptes confondus)
  const byTicker: Record<string, { val: number; name: string; accId: string; holdId: string; n: number }> = {};
  exposed.forEach(({ h, acc }) => {
    const k = h.ticker || h.name || '?';
    if (!byTicker[k]) byTicker[k] = { val: 0, name: h.name || k, accId: acc.id, holdId: h.id, n: 0 };
    byTicker[k].val += vOf(h); byTicker[k].n++;
  });
  const single = new Set(exposed.filter(x => !fund(x.h)).map(x => x.h.ticker || x.h.name || '?'));
  Object.entries(byTicker).filter(([k]) => single.has(k)).map(([, t]) => t).forEach(t => {
    const w = pct(t.val);
    const link = t.n === 1 ? { accId: t.accId, holdId: t.holdId } : {};
    if (w >= 25) recos.push({ sev: 3, icon: '⚠️', title: `Concentration : ${t.name}`,
      detail: `Ce titre pèse ${w.toFixed(0)} % du portefeuille : s'il baissait de 20 %, l'ensemble perdrait environ ${(w * 0.2).toFixed(0)} %.`, ...link });
    else if (w >= 15) recos.push({ sev: 2, icon: '📊', title: `Forte pondération : ${t.name}`,
      detail: `${w.toFixed(0)} % du portefeuille repose sur cette seule ligne.`, ...link });
  });

  // 2. Nombre de lignes
  // Pas d'alerte quand les ETF et fonds portent au moins la moitié des titres : ils sont déjà diversifiés
  const nLignes = Object.keys(byTicker).length;
  const fundsVal = exposed.filter(x => fund(x.h)).reduce((s, x) => s + vOf(x.h), 0), exposedVal = exposed.reduce((s, x) => s + vOf(x.h), 0);
  if (nLignes && nLignes < 5 && fundsVal < exposedVal / 2) recos.push({ sev: 2, icon: '🧩', title: 'Portefeuille peu diversifié',
    detail: `${nLignes} ligne${nLignes > 1 ? 's' : ''} en portefeuille : chacune pèse lourd sur l'ensemble. Un ETF large compte ici pour une seule ligne, même s'il contient des centaines d'entreprises.` });

  // 3. Concentration sectorielle
  const bySec: Record<string, number> = {};
  exposed.forEach(({ h }) => { const k = h.sector || 'Autre'; bySec[k] = (bySec[k] || 0) + vOf(h); });
  const topSec = Object.entries(bySec).sort((a, b) => b[1] - a[1])[0];
  if (topSec && pct(topSec[1]) >= 40) recos.push({ sev: 2, icon: '🏭', title: `Concentration sectorielle : ${topSec[0]}`,
    detail: `${pct(topSec[1]).toFixed(0)} % de l'exposition est dans ce secteur : un même événement touche souvent tout un secteur à la fois.` });

  // 4. Diversification géographique
  const byGeo: Record<string, number> = {};
  exposed.forEach(({ h }) => { const k = h.country || 'Autre'; byGeo[k] = (byGeo[k] || 0) + vOf(h); });
  const topGeo = Object.entries(byGeo).sort((a, b) => b[1] - a[1])[0];
  if (topGeo && pct(topGeo[1]) >= 60) recos.push({ sev: 1, icon: '🌍', title: `Exposition géographique : ${topGeo[0]}`,
    detail: `${pct(topGeo[1]).toFixed(0)} % de l'exposition est dans cette zone : sa conjoncture et sa politique pèsent sur l'ensemble.` });

  // 5. Exposition au risque de change
  const byCcy: Record<string, number> = {};
  all.forEach(({ h }) => { const k = h.currency || appCcy; byCcy[k] = (byCcy[k] || 0) + vOf(h); });
  const foreign = Object.entries(byCcy).filter(([k]) => k !== appCcy).reduce((s, [, v]) => s + v, 0);
  if (pct(foreign) >= 40) recos.push({ sev: 2, icon: '💱', title: 'Exposition au risque de change',
    detail: `${pct(foreign).toFixed(0)} % du portefeuille est libellé hors ${appCcy}. Les variations de change affectent directement sa valeur.` });

  // 6. Fortes moins-values vs PRU
  all.filter(({ h }) => (h.pnlPct ?? 0) <= -20).sort((a, b) => (a.h.pnlPct ?? 0) - (b.h.pnlPct ?? 0)).slice(0, 3)
    .forEach(({ h, acc }) => recos.push({ sev: 2, icon: '📉', title: `Forte moins-value : ${h.name || h.ticker}`,
      detail: `${fmtPct(h.pnlPct ?? 0)} par rapport au prix de revient (PRU).`, accId: acc.id, holdId: h.id }));

  // 7. Fortes plus-values vs PRU
  all.filter(({ h }) => (h.pnlPct ?? 0) >= 50).sort((a, b) => (b.h.pnlPct ?? 0) - (a.h.pnlPct ?? 0)).slice(0, 2)
    .forEach(({ h, acc }) => recos.push({ sev: 1, icon: '🚀', title: `Belle plus-value : ${h.name || h.ticker}`,
      detail: `${fmtPct(h.pnlPct ?? 0)} par rapport au prix de revient (PRU) : la ligne pèse désormais plus qu'au moment de l'achat.`, accId: acc.id, holdId: h.id }));

  // 8. Allocation vs allocation cible
  const byType: Record<string, number> = {};
  all.forEach(({ h }) => { const k = h.type || 'Autre'; byType[k] = (byType[k] || 0) + vOf(h); });
  // Types de titres seulement : les objectifs « Fonds euros », « Immobilier » et l'option immo (Synthèse) ont une autre base
  // Valeurs d'origine 60/25/10/5 jamais choisies par l'utilisateur (même règle que la Synthèse) : pas de recommandation
  const tg = S.targets || {}, tgKeys = Object.keys(tg).filter(k => typeof tg[k] === 'number' && tg[k] > 0);
  const tgDefault = !tg.set && tgKeys.length === 4 && tg.Action === 60 && tg.ETF === 25 && tg.Obligation === 10 && tg.Cash === 5;
  if (!tgDefault) Object.entries(tg).filter((entry): entry is [string, number] => ['Action', 'ETF', 'Obligation', 'Cash', 'Crypto'].includes(entry[0]) && typeof entry[1] === 'number').forEach(([type, target]) => {
    const cur = pct(byType[type] || 0);
    const d = cur - target;
    if (Math.abs(d) >= 15) recos.push({ sev: 1, icon: '🎯', title: `Allocation ${type} hors cible`,
      detail: `Actuel ${cur.toFixed(0)} % vs cible ${target} % (${d > 0 ? '+' : ''}${d.toFixed(0)} pts) — ${d > 0 ? 'surpondéré' : 'sous-pondéré'}.` });
  });

  // 9. Liquidités dormantes
  const cashW = pct((byType['Cash'] || 0) + cashTot);
  if (cashW >= 15) recos.push({ sev: 1, icon: '💰', title: 'Liquidités importantes',
    detail: `${cashW.toFixed(0)} % en liquidités non investies : leur pouvoir d'achat baisse dès que l'inflation dépasse leur rendement.` });

  // 10. Watchlist — mouvements notables du jour
  (S.watchlist || []).filter(w => Math.abs(w.change1d ?? 0) >= 3).slice(0, 3).forEach(w => {
    const up = (w.change1d ?? 0) >= 0;
    recos.push({ sev: 1, icon: up ? '📈' : '📉', title: `Suivi : ${w.name || w.ticker} ${fmtPct(w.change1d ?? 0)}`,
      detail: `Mouvement notable aujourd'hui sur un titre de votre liste de suivi.` });
  });

  recos.sort((a, b) => b.sev - a.sev);
  return recos;
}

// Nombre de recommandations « importantes » (sévérité 3) — pour la pastille du bouton ✨.
// Recalculé à chaque rendu de la barre (donc après chaque refreshMain / actualisation des cours).
function assistantAlertCount() {
  if (!S.assistantEnabled) return 0;
  try { return analyzePortfolio(S).filter(r => r.sev === 3).length; }
  catch(e) { return 0; }
}
