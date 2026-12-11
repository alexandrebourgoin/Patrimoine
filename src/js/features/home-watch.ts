// Bloc « À surveiller » de l'accueil : chaque module enregistre sa source, comme les pastilles (NAV_BADGES).
//   HOME_WATCH.<clé> = () => [{ text, sub?, level, when?, go, accountId? }]
//   level : 'alert' (à traiter), 'soon' (échéance proche), 'info' ; when : 'AAAA-MM-JJ' pour trier les échéances
//   go : écran à ouvrir au toucher ; accountId : compte à ouvrir quand go === 'account'
// Une source en erreur est ignorée (le bloc ne doit jamais casser l'accueil). Le bloc n'est affiché que s'il a au moins un élément.
// Chargé avant les modules (js/features/dca.ts…) qui y enregistrent leur source.
interface HomeWatchItem {
  text: string;
  sub?: string;
  level?: 'alert' | 'soon' | 'info';
  when?: string;
  go: string;
  accountId?: string | number;
}

type HomeWatchSources = Record<string, () => readonly (HomeWatchItem | null)[] | null | undefined>;

const HOME_WATCH: HomeWatchSources = {};
const HOME_WATCH_LEVELS = { alert: 0, soon: 1, info: 2 };

// Éléments triés : niveau, puis échéance la plus proche, puis ordre d'enregistrement ; au plus `limit`
function homeWatchItems(sources: HomeWatchSources | null | undefined, limit = 6) {
  const all: (HomeWatchItem & { key: string; _o: number })[] = [];
  Object.entries(sources || {}).forEach(([key, fn], i) => {
    let got: readonly (HomeWatchItem | null)[] = [];
    try { got = fn() || []; } catch (e) { console.warn('[à surveiller] ' + key, e); }
    got.filter((x): x is HomeWatchItem => !!(x && x.text && x.go)).forEach((x, j) => all.push({ key, ...x, _o: i * 100 + j }));
  });
  const lv = (x: HomeWatchItem) => HOME_WATCH_LEVELS[x.level ?? 'info'] ?? 2;
  return all.sort((a, b) => lv(a) - lv(b) || (a.when || '9999').localeCompare(b.when || '9999') || a._o - b._o)
    .slice(0, limit).map(({ _o, ...x }) => x);
}

// Échéances de crédits dans les `days` prochains jours → [{ name, date, amount }]. loans : [{ name, schedule }] (schedule : loanSchedule)
interface HomeWatchLoan {
  schedule?: { next?: (Pick<LoanInstallment, 'date' | 'pmt'> & { ins?: number }) | null } | null;
}

function homeWatchLoanDue<T extends HomeWatchLoan>(loans: readonly T[] | null | undefined, today: string, days = 10) {
  const lim = _hwAddDays(today, days);
  return (loans || []).flatMap(loan => {
    const next = loan.schedule?.next;
    return next && next.date >= today && next.date <= lim
      ? [{ ...loan, date: next.date, amount: next.pmt + (next.ins || 0) }]
      : [];
  });
}
// Ajoute n jours à une date ISO (UTC, sans décalage horaire)
function _hwAddDays(ymd: string, n: number) {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
