// Carte « Versements 3a » de l'écran d'un compte Pilier 3a : plafond de l'année, lacunes rattrapables, rachat possible.
// Règles pures : js/features/pillar3a.ts. Le plafond vaut pour la personne : la carte additionne tous ses comptes 3a.
// Dépend, À L APPEL seulement, de S, maskedNative, esc, _dayKey, toRefCcy.

function _p3Row(label: string, value: string, cls = '') {
  return `<div class="row" style="justify-content:space-between;gap:10px;padding:4px 0;font-size:13px"><span>${label}</span><span class="t-num ${cls}" style="font-weight:700;text-align:right">${value}</span></div>`;
}

function pillar3aCardHTML(acc: AppAccount) {
  if (!isPillar3aAccount(acc) || acc.observer) return '';
  const chf = (v: number) => maskedNative(v, 'CHF');
  // Montants convertis en CHF : un versement saisi dans une autre devise passe par la devise de l'appli
  const conv = (v: number, ccy: string) => ccy === 'CHF' ? v : toRefCcy(v, ccy) / (toRefCcy(1, 'CHF') || 1);
  const st = pillar3aStatus(S.accounts, _dayKey(Date.now()), conv);
  const c = st.current;
  const n3a = S.accounts.filter(a => !a.observer && isPillar3aAccount(a)).length;
  const scope = n3a > 1 ? `vos ${n3a} comptes 3a` : 'votre compte 3a';
  const head = st.remaining > 0
    ? _p3Row(`Reste à verser en ${st.year}`, chf(st.remaining))
    : `<div class="t-sm" style="margin:2px 0 4px;color:var(--gain);font-weight:700">Plafond ${st.year} atteint ✓</div>`;
  const gaps = st.gaps.length
    ? `<div class="t-label" style="margin-top:10px">Lacunes rattrapables</div>${st.gaps.map(g => _p3Row(`${g.year} <span class="t-sm">jusqu'en ${g.until}</span>`, chf(g.amount))).join('')}`
    : '';
  const buyIn = !st.openGaps ? ''
    : st.buyInNow ? `<div class="t-sm" style="margin-top:6px">Rachat possible en ${st.year} : jusqu'à <b>${chf(st.buyInRoom)}</b>, en plus du plafond de l'année.</div>`
    : st.buyInRoom > 0 ? `<div class="t-sm" style="margin-top:6px">Un rachat n'est possible qu'une fois le plafond de l'année versé : après les ${chf(st.remaining)} restants, vous pourrez racheter jusqu'à ${chf(st.buyInRoom)}.</div>`
    : '';
  const over = st.rows.filter(r => r.over > 0).map(r => `<div class="t-sm" style="margin-top:6px;color:var(--loss)">${r.year} : ${chf(r.over)} versés au-delà du plafond et des rachats permis, a priori non déductibles.</div>`).join('');
  const lost = st.lost.map(l => `<div class="t-sm" style="margin-top:6px;color:#F59E0B">Lacune ${l.year} rachetée en partie en ${l.in} : une lacune ne se rachète qu'une fois, les ${chf(l.amount)} restants ne sont plus rattrapables.</div>`).join('');
  const unknown = !c.known ? `<div class="t-sm" style="margin-top:6px;color:#F59E0B">Plafond ${st.year} pas encore enregistré dans l'application : le montant connu le plus proche (${chf(c.max)}) est repris.</div>` : '';
  return `<div id="js-p3a-card" style="margin-top:12px;padding:12px 14px;background:var(--card2);border-radius:12px">
    <div class="t-label" style="margin-bottom:6px">Versements 3a</div>
    ${_p3Row(`Versé en ${st.year}`, `${chf(c.ordinary + c.buyIn)} <span class="t-sm">/ ${chf(c.max)}</span>`)}
    ${head}${gaps}${buyIn}${over}${lost}${unknown}
    <div class="t-sm" style="margin-top:8px;color:var(--text3)">Plafond par personne, ici ${scope}, pour un salarié affilié à une caisse de pension. Lacunes nées depuis 2025, rattrapables 10 ans, avec un revenu soumis à l'AVS les deux années. La déduction dépend de votre statut fiscal (quasi-résident à Genève, par exemple).</div>
  </div>`;
}
