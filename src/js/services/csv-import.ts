// Import CSV (format complet « Mon Patrimoine », Degiro et formats génériques) : parsing + modale d aperçu ; export complet.
// Dépend, À L APPEL seulement, de S, ISIN_MAP, SECURITIES_DB, recalcHolding, refreshMain… (mon-patrimoine.ts).

// ═══════════════════════════════════════════════
// CSV IMPORT
// ═══════════════════════════════════════════════
(document.getElementById('csv-file') as HTMLInputElement).addEventListener('change',function(e){
  const f=(e.target as HTMLInputElement).files?.[0]; if(!f) return;
  const r=new FileReader();
  r.onload=ev=>parseCSV(ev.target!.result as string);
  r.readAsText(f); this.value='';
});

// ── Parser robuste d'une ligne (gère les champs entre guillemets) ──
function _csvParseLine(line: string, delim: string) {
  const cells = []; let cur = '', inQ = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') { inQ = !inQ; }
    else if (c === delim && !inQ) { cells.push(cur.trim()); cur = ''; }
    else { cur += c; }
  }
  cells.push(cur.trim());
  return cells.map(c => c.replace(/^"|"$/g, '').trim());
}

// ── Nettoyage nombre (gère "1 234,56" et "1,234.56") ──
function _csvCleanNum(s: string) {
  if (!s) return 0;
  s = String(s).replace(/\s/g, '').replace(/"/g, '');
  const lc = s.lastIndexOf(','), ld = s.lastIndexOf('.');
  if (lc > ld) s = s.replace(/\./g, '').replace(',', '.'); // French: 1.234,56
  else if (lc !== -1 && ld > lc) s = s.replace(/,/g, '');  // English: 1,234.56
  else if (lc !== -1) s = s.replace(',', '.');
  return parseFloat(s) || 0;
}

// ── Normalisation date → YYYY-MM-DD ──
function _csvParseDate(s: string) {
  if (!s) return PU.dayKey(Date.now());   // jour LOCAL (toISOString = UTC : la veille juste après minuit)
  return csvfDate(s);
}

// Entrée de l'import : le texte du fichier → erreur affichée, ou aperçu des mouvements détectés.
function parseCSV(text: string) {
  _csvFull = null;
  const table = csvfTable(text);
  if (table.length && csvfIsFormat(table[0])) return openFullImport(table);   // format Mon Patrimoine (js/features/csv-full.js)
  const r = parseCsvText(text);
  if (r.error !== undefined) { toast(r.error); return; }
  openImportPreview(r.rows, r.format, r.unknownTickers);
}

// PURE (aucune dépendance à l'écran ni à S ; lit seulement les tables ISIN_MAP / SECURITIES_DB) :
// texte CSV → { rows, format, unknownTickers } ou { error } (message à afficher à l'utilisateur).
interface CsvMovement {
  date: string;
  type: string;
  ticker: string;
  name: string;
  qty: number;
  price: number;
  _skip?: false;
  _account?: string;
  invalidDate?: never;
}
interface CsvSkipped { _skip: true; line?: number; invalidDate?: string }
type CsvImportRow = CsvMovement | CsvSkipped;

function parseCsvText(text: string) {
  const allLines = text.split(/\r?\n/).map((value, index) => ({ value, line: index + 1 })).filter(row => row.value.trim());
  if (allLines.length < 2) return { error: 'CSV vide ou invalide' };

  // ── Détection du délimiteur ──
  const sample = allLines[0].value;
  const delim = (sample.match(/;/g)||[]).length > (sample.match(/,/g)||[]).length ? ';' : ',';
  const parseLine = (line: string) => _csvParseLine(line, delim);
  const cleanNum = _csvCleanNum;

  // ── Normalisation en-têtes ──
  const rawHdrs = parseLine(sample);
  const hdrs = rawHdrs.map(h =>
    h.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '')
  );
  const col = (...names: string[]) => hdrs.findIndex(h => names.some(n => h.includes(n)));

  // ── Détection format Degiro ──
  const isDegiro = hdrs.some(h => h.includes('isin')) && hdrs.some(h => h.includes('quantit'));
  const format = isDegiro ? 'Degiro (auto-détecté)' : 'Générique';

  const dataRows = allLines.slice(1).map(({ value, line }) => ({ cells: parseLine(value), line }));
  const parsedRows: CsvImportRow[] = [];
  function transactionDate(raw: string, line: number) {
    const date = _csvParseDate(raw);
    if (date === null) parsedRows.push({ _skip: true, line, invalidDate: raw });
    return date;
  }
  const unknownTickers = new Set<string>();

  if (isDegiro) {
    const iDate  = col('date');
    const iProd  = col('produit', 'product');
    const iISIN  = col('isin');
    const iQty   = col('quantit');
    const iPrice = col('cours', 'price');

    dataRows.forEach(({ cells: cols, line }) => {
      const dateRaw  = cols[iDate]  || '';
      const produit  = cols[iProd]  || '';
      const isin     = (cols[iISIN] || '').trim();
      const qtyRaw   = cleanNum(cols[iQty]);
      const priceRaw = cleanNum(cols[iPrice]);

      if (!priceRaw || qtyRaw === 0) return; // lignes de frais ou dividende cash → skip

      const date = transactionDate(dateRaw, line);
      if (date === null) return;
      const type = qtyRaw > 0 ? 'BUY' : 'SELL';
      const qty = Math.abs(qtyRaw);

      // Résoudre ticker depuis l'ISIN
      const secFromISIN = ISIN_MAP[isin];
      let ticker = secFromISIN?.ticker || '';
      let name   = secFromISIN?.name   || '';

      if (!ticker) {
        // Extraire un ticker depuis le nom du produit (premier mot, max 6 car.)
        const cleanProd = produit
          .replace(/\s*[-–]\s*(COMMON STOCK|ORD|ADS|ADR|ETF|FUND|INC|SA|NV|SE|PLC|SHARE|ACTION).*$/i, '')
          .trim();
        ticker = cleanProd.split(/\s+/)[0].toUpperCase().slice(0, 6);
        name   = cleanProd;
        unknownTickers.add(ticker);
      }

      parsedRows.push({ date, type, ticker, name, qty, price: priceRaw });
    });

  } else {
    // Format générique : account, ticker, name, date, type, quantity/qty, price
    const iAcc   = col('account', 'compte');
    const iTick  = col('ticker', 'code', 'symbole');
    const iName  = col('name', 'nom', 'libelle');
    const iDate  = col('date');
    const iType  = col('type');
    const iQty   = col('quantity', 'quantit', 'qty');
    const iPrice = col('price', 'prix', 'cours');

    dataRows.forEach(({ cells: cols, line }) => {
      const ticker = (iTick >= 0 ? cols[iTick] : '').toUpperCase().trim();
      const qty    = cleanNum(iQty >= 0 ? cols[iQty] : '');
      const price  = cleanNum(iPrice >= 0 ? cols[iPrice] : '');
      if (!ticker || !qty || !price) { parsedRows.push({ _skip: true }); return; }
      const date = transactionDate(cols[iDate], line);
      if (date === null) return;
      const sec = SECURITIES_DB[ticker];
      if (!sec) unknownTickers.add(ticker);
      parsedRows.push({
        date,
        type:     ((iType >= 0 ? cols[iType] : '') || 'BUY').toUpperCase(),
        ticker,
        name:     (iName >= 0 ? cols[iName] : '') || sec?.name || ticker,
        qty,
        price,
        _account: iAcc >= 0 ? cols[iAcc] : '',
      });
    });
  }

  const valid = parsedRows.filter(r => !r._skip);
  if (!valid.length && !parsedRows.some(r => r.invalidDate)) return { error: 'Aucun mouvement valide détecté dans ce fichier' };
  return { rows: parsedRows, format, unknownTickers };
}

// ── FORMAT « MON PATRIMOINE » : comptes, mouvements, régularisations, biens, crédits (js/features/csv-full.ts) ──
// Aperçu de ce qui sera ajouté (rien n'est écrit avant « Importer ») : lignes refusées avec leur raison, doublons ignorés.
let _csvFull: {plan: ReturnType<typeof csvfPlan>; table: string[][]} | null = null;
// Biens ou crédits illisibles sur l'appareil : on ne réécrit pas par-dessus (l'import les remplacerait par la seule liste du fichier)
function _csvFullReadErrors() {
  const out = [];
  if (typeof _imError !== 'undefined' && _imError) out.push('biens immobiliers illisibles');
  if (typeof crReadError === 'function' && crReadError()) out.push('crédits illisibles');
  return out;
}
function _csvFullState() {
  return { accounts: S.accounts, properties: imRead(), credits: crRead(), today: _dayKey(Date.now()), appCcy: S.currency, conv: (v: number, c: string) => toRefCcy(v, c),
    symbols: typeof symbolsAll === 'function' ? symbolsAll() : {} };
}
function openFullImport(table: string[][]) {
  const parsed = csvfParse(table);
  const st = _csvFullState();
  const readErr = _csvFullReadErrors();
  if (readErr.length && parsed.items.some(it => ['property', 'ploan', 'credit'].includes(it.nature)))
    return toast(`Import impossible : ${readErr.join(' et ')} sur cet appareil. Restaurez une sauvegarde d'abord.`);
  const plan = csvfPlan(parsed, st);
  _csvFull = { plan, table };   // table : pour recalculer le plan sur l'état du moment de l'import (voir _csvApplyFull)
  const S_ = plan.stats, total = Object.values(S_).reduce((a, b) => a + b, 0);
  (document.getElementById('csv-import-btn') as HTMLButtonElement).disabled = !total;
  const chip = (n: number, label: string, color: string) => n ? `<span class="csvf-chip" style="color:${color}">${n} ${label}</span>` : '';
  const list = (rows: readonly {line: number; msg: string}[], cls: string, max = 30) => rows.length ? `<div class="csvf-list ${cls}">${rows.slice(0, max).map(r => `<div><b>Ligne ${r.line}</b> · ${esc(r.msg)}</div>`).join('')}${rows.length > max ? `<div>… et ${rows.length - max} autre${rows.length - max > 1 ? 's' : ''}</div>` : ''}</div>` : '';
  document.getElementById('csv-modal-title')!.textContent = total ? `${total} élément${total > 1 ? 's' : ''} à importer` : 'Rien à importer';
  document.getElementById('csv-modal-body')!.innerHTML = `
    <div class="csvf-chips">
      <span class="csvf-chip" style="color:var(--accent)">Format Mon Patrimoine</span>
      ${chip(S_.accounts, S_.accounts > 1 ? 'comptes' : 'compte', 'var(--accent)')}
      ${chip(S_.tx, S_.tx > 1 ? 'achats, ventes, dividendes' : 'achat, vente ou dividende', 'var(--gain)')}
      ${chip(S_.flows, S_.flows > 1 ? 'apports et retraits' : 'apport ou retrait', '#F59E0B')}
      ${chip(S_.adj, S_.adj > 1 ? 'régularisations' : 'régularisation', 'var(--text2)')}
      ${chip(S_.prices, S_.prices > 1 ? 'cours saisis à la main' : 'cours saisi à la main', 'var(--text2)')}
      ${chip(S_.symbols, S_.symbols > 1 ? 'symboles de cotation' : 'symbole de cotation', 'var(--text2)')}
      ${chip(S_.properties, S_.properties > 1 ? 'biens' : 'bien', '#10B981')}
      ${chip(S_.loans, S_.loans > 1 ? 'crédits immobiliers' : 'crédit immobilier', 'var(--loss)')}
      ${chip(S_.credits, S_.credits > 1 ? 'autres crédits' : 'autre crédit', 'var(--loss)')}
    </div>
    ${plan.newAccounts.length ? `<div class="form-label" style="margin-top:4px">Comptes créés à l'import</div>
      <div class="csvf-list">${plan.newAccounts.map(a => `<div><b>${esc(a.name)}</b> · ${esc(a.type)} · ${esc(a.currency)}</div>`).join('')}</div>` : ''}
    ${plan.errors.length ? `<div class="form-label" style="margin-top:4px;color:var(--loss)">${plan.errors.length} ligne${plan.errors.length > 1 ? 's' : ''} non importée${plan.errors.length > 1 ? 's' : ''} (illisible${plan.errors.length > 1 ? 's' : ''} ou incohérente${plan.errors.length > 1 ? 's' : ''})</div>${list(plan.errors, 'err')}` : ''}
    ${plan.warnings.length ? `<div class="form-label" style="margin-top:4px;color:#F59E0B">${plan.warnings.length} ligne${plan.warnings.length > 1 ? 's' : ''} à vérifier (importée${plan.warnings.length > 1 ? 's' : ''} quand même)</div>${list(plan.warnings, 'warn')}` : ''}
    ${plan.dups.length ? `<div class="form-label" style="margin-top:4px">${plan.dups.length} ligne${plan.dups.length > 1 ? 's' : ''} déjà présente${plan.dups.length > 1 ? 's' : ''} (ignorée${plan.dups.length > 1 ? 's' : ''})</div>${list(plan.dups, '', 8)}` : ''}
    <div class="t-sm" style="margin:8px 0 14px">Rien n'est modifié avant « Importer ». Les éléments déjà présents ne sont ni dupliqués ni modifiés.${plan.warnings.length && typeof accRuleProblems === 'function' ? ' Les positions à vérifier sont signalées ensuite dans « À surveiller ».' : ''}</div>`;
  _csvShow(true);
}
function _csvApplyFull() {
  const shown = _csvFull && _csvFull.plan;
  if (!shown) return;
  const S_ = shown.stats, plan = shown;
  if (!Object.values(S_).some(Boolean)) { toast('Rien à importer'); return; }
  const run = () => {
    if ((S_.properties || S_.loans || S_.credits) && _csvFullReadErrors().length) { toast('Import impossible : biens ou crédits illisibles'); return; }
    // Le plan montré a été calculé à l'ouverture de l'aperçu : on le recalcule sur l'état d'aujourd'hui (cours, synchros, adresses
    // crypto ont pu changer entre-temps ; remplacer S.accounts par l'ancien plan écraserait ces changements). Si ce que l'import
    // ajouterait n'est plus ce qui a été montré, on ne l'applique pas : on remontre l'aperçu à jour.
    if (!_csvFull) return;   // aperçu fermé entre-temps
    const table = _csvFull.table, fresh = csvfPlan(csvfParse(table), _csvFullState());
    const sig = (p: ReturnType<typeof csvfPlan>) => JSON.stringify([p.stats, p.errors.length, p.warnings.length, p.dups.length]);
    if (sig(fresh) !== sig(shown)) { toast("Les données ont changé pendant l'aperçu : vérifiez à nouveau"); openFullImport(table); return; }
    const oldProps = imRead();
    if ((S_.properties || S_.loans) && !imSave(fresh.properties)) return;
    // Écriture en deux temps (biens puis crédits) : si la seconde échoue, on remet les biens comme avant, pas d'import à moitié fait
    if (S_.credits && !crSave(fresh.credits)) { if (S_.properties || S_.loans) imSave(oldProps); return; }
    fresh.accounts.forEach(a => { (a.holdings || []).forEach(h => recalcHolding(h)); a.value = accTotal(a); });
    S.accounts = fresh.accounts;
    // Symboles choisis (clé « patrimoine-symbols », hors comptes) : seulement ceux qui manquaient
    if (typeof symbolSet === 'function') Object.entries(fresh.symbols || {}).forEach(([code, e]) => { try { symbolSet(code, e); } catch (_) { /* symbole vide : ignoré */ } });
    saveData();
    _csvFull = null;
    closeCsvModal();
    refreshMain();
    if (typeof renderScreen === 'function') ['immo', 'credits'].forEach(id => { if (document.getElementById('s-' + id) && S.screen === id) renderScreen(id); });
    const total = Object.values(S_).reduce((a, b) => a + b, 0);
    toast(`${total} élément${total > 1 ? 's' : ''} importé${total > 1 ? 's' : ''} ✓`);
  };
  // La confirmation passe sous la fenêtre d'import (z-index) : on masque l'import pendant la question, on le rouvre si on annule
  if (plan.errors.length) { _csvShow(false); openConfirm(`${plan.errors.length} ligne${plan.errors.length > 1 ? 's' : ''} illisible${plan.errors.length > 1 ? 's' : ''} ou incohérente${plan.errors.length > 1 ? 's' : ''} ne ser${plan.errors.length > 1 ? 'ont' : 'a'} pas importée${plan.errors.length > 1 ? 's' : ''}. Importer le reste ?`, run, 'Importer', () => _csvShow(true)); }
  else run();
}

// Export de tout au même format (fichier rechargeable par « Importer CSV »)
function exportCsvFull() {
  const readErr = _csvFullReadErrors();
  if (readErr.length) { toast(`Export impossible : ${readErr.join(' et ')}`); return; }
  const out = csvfExport({ accounts: S.accounts, properties: imRead(), credits: crRead(), symbols: typeof symbolsAll === 'function' ? symbolsAll() : {} });
  const blob = new Blob(['\uFEFF' + out.text], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = `mon-patrimoine-${_dayKey(Date.now())}${S.isDemo ? '-demo' : ''}.csv`;
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  URL.revokeObjectURL(url);
  toast(`${out.count} ligne${out.count > 1 ? 's' : ''} exportée${out.count > 1 ? 's' : ''}${out.skipped.length ? ` · non exportés (comptes liés ou adresse crypto) : ${out.skipped.join(', ')}` : ''}`);
}

// ── CSV IMPORT MODAL ──
let _csvPendingRows: CsvImportRow[] = [];

// Une occurrence déjà enregistrée couvre une seule ligne du relevé.
function csvNewRows(account: AppAccount | null | undefined, rows: CsvMovement[]) {
  const counts = new Map<string, number>();
  const key = (ticker: string, tx: Pick<CsvMovement, "date" | "type" | "qty" | "price">) => JSON.stringify([ticker.toUpperCase(), tx.date, tx.type, Number(tx.qty), Number(tx.price)]);
  for (const holding of account?.holdings || []) {
    for (const tx of holding.transactions || []) {
      if (!holding.ticker) continue;
      const id = key(holding.ticker, tx);
      counts.set(id, (counts.get(id) || 0) + 1);
    }
  }
  return rows.filter(row => {
    const id = key(row.ticker, row);
    const count = counts.get(id) || 0;
    if (!count) return true;
    counts.set(id, count - 1);
    return false;
  });
}

const csvUsable = (row: CsvImportRow): row is CsvMovement => !row._skip && !!(row.ticker && row.qty && row.price);

function updateCsvDuplicates(resetChoice = true) {
  const account = S.accounts.find(a => a.id === _csvAccPrev);
  const valid = _csvPendingRows.filter(csvUsable);
  const fresh = csvNewRows(account, valid);
  const duplicates = valid.length - fresh.length;
  const override = (document.getElementById('csv-include-duplicates') as HTMLInputElement);
  if (resetChoice || !duplicates) override.checked = false;
  document.getElementById('csv-duplicate-choice')!.hidden = !duplicates;
  const status = document.getElementById('csv-duplicate-count')!;
  status.textContent = duplicates
    ? `${duplicates} déjà en compte · ${fresh.length} à importer` : '';
  if (override.checked) status.textContent = `${valid.length} à importer, opérations identiques comprises`;
  (document.getElementById('csv-import-btn') as HTMLButtonElement).disabled = !fresh.length && !override.checked;
}

function openImportPreview(rows: CsvImportRow[], format: string, unknownTickers: Set<string>) {
  _csvPendingRows = rows;
  _csvNewAcc = null;
  const valid = rows.filter(r => !r._skip);
  const badDates = rows.filter((r): r is CsvSkipped & {invalidDate: string} => !!r.invalidDate);
  const skipped = rows.length - valid.length - badDates.length;
  (document.getElementById('csv-import-btn') as HTMLButtonElement).disabled = !valid.length;
  const buys  = valid.filter(r => r.type === 'BUY').length;
  const sells = valid.filter(r => r.type === 'SELL').length;
  const divs  = valid.filter(r => r.type === 'DIV').length;


  const preview = valid.slice(0, 8).map(r => {
    const isDiv = r.type==='DIV', isBuy = r.type==='BUY';
    const dot = isDiv?'DIV':isBuy?'ACH':'VTE';
    const cls = isDiv?'div':isBuy?'buy':'sell';
    const unk = unknownTickers.has(r.ticker)
      ? ' <span style="color:var(--loss);font-size:10px">⚠ inconnu</span>' : '';
    return `<div style="display:flex;align-items:center;gap:10px;padding:8px 0;border-bottom:1px solid var(--border)">
      <div class="tx-dot ${cls}" style="width:32px;height:32px;font-size:10px;flex-shrink:0">${dot}</div>
      <div style="flex:1;min-width:0">
        <div style="font-size:13px;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(r.ticker)}${unk} · ${esc(r.name||r.ticker)}</div>
        <div style="font-size:11px;color:var(--text2)">${esc(r.date)} · ${r.qty} × ${r.price.toLocaleString('fr-FR')}</div>
      </div>
    </div>`;
  }).join('');
  const moreLabel = valid.length > 8
    ? `<div style="font-size:12px;color:var(--text2);padding:8px 0;text-align:center">+${valid.length - 8} autre${valid.length-8>1?'s':''} mouvement${valid.length-8>1?'s':''}…</div>` : '';

  document.getElementById('csv-modal-title')!.textContent =
    `${valid.length} mouvement${valid.length>1?'s':''} détecté${valid.length>1?'s':''}`;

  document.getElementById('csv-modal-body')!.innerHTML = `
    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:14px">
      <span style="background:var(--accent-dim);color:var(--accent);border-radius:6px;padding:2px 10px;font-size:12px;font-weight:700">${format}</span>
      ${buys  ? `<span style="background:var(--gain-dim);color:var(--gain);border-radius:6px;padding:2px 10px;font-size:12px;font-weight:700">${buys} achat${buys>1?'s':''}</span>` : ''}
      ${sells ? `<span style="background:var(--loss-dim);color:var(--loss);border-radius:6px;padding:2px 10px;font-size:12px;font-weight:700">${sells} vente${sells>1?'s':''}</span>` : ''}
      ${divs  ? `<span style="background:rgba(245,158,11,.12);color:#F59E0B;border-radius:6px;padding:2px 10px;font-size:12px;font-weight:700">${divs} div.</span>` : ''}
    </div>
    ${unknownTickers.size ? `<div style="background:var(--loss-dim);border:1px solid var(--loss);border-radius:10px;padding:10px 14px;margin-bottom:14px;font-size:12px;color:var(--loss)">
      ⚠ ${unknownTickers.size} ticker${unknownTickers.size>1?'s':''} non reconnu${unknownTickers.size>1?'s':''} : ${esc([...unknownTickers].join(', '))}
    </div>` : ''}
    <div style="margin-bottom:14px;border-radius:10px;overflow:hidden;border:1px solid var(--border);padding:0 12px">
      ${preview}${moreLabel}
    </div>
    ${badDates.length ? `<div class="csvf-list err">${badDates.slice(0, 30).map(r => `<div>Ligne ${r.line} · Date invalide « ${esc(r.invalidDate)} »</div>`).join('')}${badDates.length > 30 ? `<div>… et ${badDates.length - 30} de plus</div>` : ''}</div>` : ''}
    <div class="form-field" style="margin-bottom:${skipped?'6px':'14px'}">
      <div class="form-label">Compte de destination</div>
      <select class="form-input" id="csv-acc-select" style="cursor:pointer">${csvAccountOptionsHTML(S.accounts, _csvNewAcc)}</select>
      <div id="csv-duplicate-count" role="status"></div>
      <label id="csv-duplicate-choice" hidden><input id="csv-include-duplicates" type="checkbox"> Importer aussi les opérations identiques</label>
    </div>
    ${skipped ? `<div style="font-size:11px;color:var(--text3);margin-bottom:14px">${skipped} ligne${skipped>1?'s':''} ignorée${skipped>1?'s':''} (données incomplètes)</div>` : ''}
  `;

  const sel = document.getElementById('csv-acc-select') as HTMLSelectElement;
  const _csvDest = S.accounts.filter(a => !a.sync && !(a.wallets || []).length);   // jamais proposé : compte lié ou suivi par une adresse
  _csvAccPrev = (_csvDest.find(a => a.id === S.accountId) || _csvDest[0] || {}).id || '__new__';
  sel.value = _csvAccPrev;
  sel.disabled = !valid.length;
  updateCsvDuplicates();
  (document.getElementById('csv-include-duplicates') as HTMLInputElement).addEventListener('change', () => updateCsvDuplicates(false));
  sel.addEventListener('change', () => {
    if (sel.value === '__new__') { csvCreateAccount(); return; }
    _csvAccPrev = sel.value;
    updateCsvDuplicates();
  });

  document.getElementById('csv-modal-bg')!.classList.add('show');
  document.getElementById('csv-modal-sheet')!.classList.add('show');
}

// ── Compte de destination : un compte existant, ou un nouveau compte créé avec la fenêtre de création habituelle ──
// (même choix du type, mêmes règles : un seul PEA, devise, date d'ouverture, compte joint…). Une seule fenêtre à la fois :
// l'import se masque pendant la création, puis revient avec le nouveau compte sélectionné (ou l'ancien choix si on annule).
// Le nouveau compte reste EN ATTENTE (_csvNewAcc) : il n'est ajouté qu'à la validation de l'import (annuler = aucun compte créé).
let _csvAccPrev = '__new__', _csvNewAcc: AppAccount | null = null;
function csvAccountOptionsHTML(accounts: readonly AppAccount[], pending?: AppAccount | null) {
  // Exclus : comptes liés à un service (lecture seule, a.sync) et comptes suivis par une adresse crypto (la blockchain y fait foi :
  // un import serait corrigé à la lecture suivante)
  const opts = (accounts || []).filter(a => !a.sync && !(a.wallets || []).length).map(a => `<option value="${esc(String(a.id))}">${esc(a.name)}</option>`).join('');
  const neu = pending ? `<optgroup label="Nouveau compte (créé à l'import)"><option value="${esc(String(pending.id))}">${esc(pending.name)}</option></optgroup>` : '';
  return `${neu}${opts ? `<optgroup label="Compte existant">${opts}</optgroup>` : ''}<option value="__new__">➕ Créer un nouveau compte</option>`;
}
function _csvShow(on: boolean) {
  document.getElementById('csv-modal-bg')!.classList.toggle('show', on);
  document.getElementById('csv-modal-sheet')!.classList.toggle('show', on);
}
function csvCreateAccount() {
  _csvShow(false);
  openAccModal((acc: AppAccount | null) => {
    const sel = document.getElementById('csv-acc-select') as HTMLSelectElement;
    if (acc) { _csvNewAcc = acc; _csvAccPrev = acc.id; }
    sel.innerHTML = csvAccountOptionsHTML(S.accounts, _csvNewAcc);
    sel.value = (S.accounts.some(a => a.id === _csvAccPrev && !a.sync && !(a.wallets || []).length) || (_csvNewAcc && _csvNewAcc.id === _csvAccPrev)) ? _csvAccPrev : '__new__';
    _csvAccPrev = sel.value;
    updateCsvDuplicates();
    _csvShow(true);
  }, { draft: true });
}

function closeCsvModal() {
  _csvNewAcc = null;   // import annulé : le compte préparé n'est jamais créé
  _csvFull = null;
  document.getElementById('csv-modal-bg')!.classList.remove('show');
  document.getElementById('csv-modal-sheet')!.classList.remove('show');
}

// ── Confirmation d import + écouteurs de la modale CSV (déplacés depuis mon-patrimoine.ts) ──
// Les règles du compte de destination (types d'actifs autorisés, PEA européen… : js/features/account-rules.ts) ne bloquent pas l'import :
// un NOUVEAU titre non conforme est importé, l'utilisateur est prévenu avant, puis il est signalé dans « À surveiller ».
// Un nouveau compte se prépare d'abord avec la fenêtre de création (csvCreateAccount) et n'est ajouté qu'ici, si l'import a lieu.
function confirmImport() {
  if (_csvFull) return _csvApplyFull();
  const accIdVal = (document.getElementById('csv-acc-select') as HTMLSelectElement | null)?.value;
  if (accIdVal === '__new__') { csvCreateAccount(); return; }   // pas encore de compte choisi : on le prépare d'abord
  const pending = _csvNewAcc && _csvNewAcc.id === accIdVal ? _csvNewAcc : null;
  const targetAcc = pending || S.accounts.find(a => a.id === accIdVal);
  if (!targetAcc) { toast('Compte introuvable'); return; }

  const usable = _csvPendingRows.filter(csvUsable);
  // Compte lié à un service (lecture seule, js/services/linked.ts) : ses positions viennent de la source, pas d'un fichier
  if (targetAcc.sync) { toast('Compte synchronisé (lecture seule) : ses positions viennent de la source, pas d\'un import'); return; }
  // Règles du compte (types d'actifs, PEA européen…) : jamais bloquantes à l'import (05/12). Les titres concernés sont importés
  // et signalés dans « À surveiller » (accRuleProblems) pour être corrigés ensuite (type, pays de la position).
  const includeDuplicates = (document.getElementById('csv-include-duplicates') as HTMLInputElement).checked;
  const rows = includeDuplicates ? usable : csvNewRows(targetAcc, usable);
  const rejected = csvRejectedTickers(targetAcc, rows, SECURITIES_DB);
  const summary = rejected.map(x => `${x.ticker} (${x.reason})`).join(', ');
  if (!rows.length) { toast('Aucun mouvement à importer'); return; }

  const run = () => {
    if (pending) {   // création du compte préparé, maintenant que l'import est validé
      const limit = accTypeLimitError(S.accounts, pending.type, null, pending.observer); if (limit) { toast(limit); _csvShow(true); return; }
      S.accounts.push(pending);
    }
    let added = 0;
    rows.forEach(r => {
      let h: UnvaluedHolding | undefined = targetAcc.holdings.find(h => h.ticker?.toUpperCase() === r.ticker.toUpperCase());
      const isNew = !h;
      if (!h) {
        const sec = SECURITIES_DB[r.ticker] || csvGuessSecurity(r.ticker, r.name);   // titre inconnu : type et pays déduits du nom et de la place
        h = {
          id: r.ticker + '_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
          ticker: r.ticker,
          name: r.name || sec.name || r.ticker,
          quantity: 0,
          avgBuyPrice: r.price,
          currentPrice: r.price,
          type: sec.type || 'Action',
          country: sec.country || 'Inconnu',
          sector: sec.sector || 'Inconnu',
          currency: sec.currency || 'EUR',
          transactions: [],
          value: 0, pnl: 0, pnlPct: 0,
        };
      }
      h.transactions.push({ date: r.date, type: r.type as AppTransaction['type'], qty: r.qty, price: r.price });
      recalcHolding(h);
      if (isNew) targetAcc.holdings.push(h);
      added++;
    });
    targetAcc.value = accTotal(targetAcc);
    // L'import reste dans le mode courant : basculer S.isDemo=false ici transformait les
    // comptes démo en « données réelles » et écrasait le slot réel au toggle suivant
    saveData();
    refreshMain();
    closeCsvModal();
    toast(`${added} mouvement${added>1?'s':''} importé${added>1?'s':''} ✓`);
  };
  // La confirmation passe sous la fenêtre d'import (z-index) : on masque l'import pendant la question, on le rouvre si on annule
  const notices = [];
  const badDates = _csvPendingRows.filter(r => r.invalidDate).length;
  if (badDates) notices.push(badDates === 1 ? 'Une ligne avec une date invalide sera ignorée.' : `${badDates} lignes avec une date invalide seront ignorées.`);
  if (rejected.length) notices.push(`${rejected.length} titre${rejected.length>1?'s':''} à vérifier (règles du compte) : ${summary}. Ils sont importés quand même et signalés dans « À surveiller » : corrigez ensuite leur type ou leur pays.`);
  if (notices.length) { _csvShow(false); openConfirm(notices.join(' '), run, 'Importer', () => _csvShow(true)); }
  else run();
}

document.getElementById('csv-modal-bg')!.addEventListener('click', closeCsvModal);
document.getElementById('csv-modal-close')!.addEventListener('click', closeCsvModal);
document.getElementById('csv-cancel-btn')!.addEventListener('click', closeCsvModal);
(document.getElementById('csv-import-btn') as HTMLButtonElement).addEventListener('click', confirmImport);

// Fermée par le bouton retour Android et la touche Échap (voir js/core/modals.ts).
registerModal('csv-modal-sheet', closeCsvModal);
