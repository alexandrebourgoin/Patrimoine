// Écran Assistant : affichage des constats (moteur de règles local : js/features/assistant.ts) + binding.
// Dépend, À L APPEL seulement, de S et des helpers de mon-patrimoine.ts ; enregistre son binding dans SCREEN_BIND (js/core/screens.ts, chargé avant).

function renderAssistant() {
  const recos  = analyzePortfolio(S);
  const hasData = S.accounts.some(a => (typeof openHoldings === 'function' ? openHoldings(a.holdings) : a.holdings).length);   // positions soldées non comptées
  const SEV: Record<number, { bg: string; col: string }> = {
    3: { bg: 'var(--loss-dim)',   col: 'var(--loss)' },
    2: { bg: 'rgba(245,158,11,.12)', col: '#F59E0B' },
    1: { bg: 'var(--accent-dim)', col: 'var(--accent)' },
  };
  const header = `${moduleBarHTML('assistant', "Constats automatiques sur vos comptes et titres")}`;

  if (!hasData) return header + `<div style="text-align:center;padding:60px 20px;color:var(--text2)">
    <div style="font-size:40px;margin-bottom:12px">🤖</div>
    <div style="font-size:15px;font-weight:600">Aucune donnée à analyser</div>
    <div class="t-sm" style="margin-top:6px">Ajoutez des comptes et des titres pour obtenir une analyse.</div>
  </div>`;

  let body;
  if (!recos.length) {
    body = `<div class="s-group"><div class="s-item">
      <div class="s-ico" style="background:var(--gain-dim)"><svg viewBox="0 0 24 24" fill="var(--gain)"><path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"/></svg></div>
      <div class="flex1 col gap4"><div class="s-name">Aucun point d'attention</div><div class="s-sub">Aucune des règles d'analyse ne se déclenche sur votre portefeuille.</div></div>
    </div></div>`;
  } else {
    const cards = recos.map(r => {
      const sv = SEV[r.sev] || SEV[1];
      const clickable = r.holdId && r.accId;
      return `<div class="s-item ${clickable ? 'tap js-reco' : ''}" ${clickable ? `data-acc="${r.accId}" data-hold="${r.holdId}"` : ''}>
        <div class="s-ico" style="background:${sv.bg};font-size:18px">${r.icon}</div>
        <div class="flex1 col gap4">
          <div class="s-name" style="color:${sv.col}">${esc(r.title)}</div>
          <div class="s-sub">${esc(r.detail)}</div>
        </div>
        ${clickable ? `<svg class="chev" width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M8.59 16.59L13.17 12 8.59 7.41 10 6l6 6-6 6z"/></svg>` : ''}
      </div>`;
    }).join('');
    const n = recos.length;
    body = `<div class="s-section">${n} point${n > 1 ? 's' : ''} d'attention</div><div class="s-group">${cards}</div>`;
  }

  const disclaimer = `<div class="t-sm" style="padding:14px 16px 30px;color:var(--text3);text-align:center;line-height:1.6">
    ℹ️ Constats calculés sur vos seules données, à titre d'information générale.<br>Ils ne tiennent pas compte de votre situation personnelle et ne constituent pas un conseil en investissement.
  </div>`;

  return header + `<div style="height:8px"></div>` + body + disclaimer;
}


SCREEN_BIND.assistant = function (el, id) {
    el.querySelector<HTMLElement>('#js-back')?.addEventListener('click', back);
    el.querySelectorAll<HTMLElement>('.js-reco').forEach(item => {
      item.addEventListener('click', () => {
        S.accountId = item.dataset.acc!;
        S.holdingId = item.dataset.hold!;
        go('stock');
      });
    });
};
