import { describe, expect, it } from 'vitest';
import '../../src/utils.ts';
import { loadClassic } from '../helpers/load-classic.js';
import { parseHTML } from '../helpers/mini-dom.js';

// Frais, règlement dans une autre devise et échanges entre cryptos (js/features/fees.ts + calculs de utils.ts)
const PU = globalThis.PU;
const FX_RATES = { EUR: 1, USD: 1.08, GBP: 1.16, CHF: 1.05, JPY: 163 };
const txc = loadClassic('js/features/transaction-check.ts', { globals: { PU, fmtDate: d => d }, exports: ['txCheckAdd'] });
const esc = s => String(s ?? '');
const load = (globals = {}) => loadClassic('js/features/fees.ts', {
  globals: {
    PU, FX_RATES, esc, ...txc, fmtNative: (v, c) => `${v.toFixed(2)} ${c}`, masked: v => `${v.toFixed(2)} €`,
    toRefCcy: (v, c) => PU.toRefCcy(v, c, FX_RATES, 'EUR'),
    recalcHolding: h => PU.recalcHolding(h, FX_RATES, 'EUR'), accTotal: a => PU.accTotal(a, FX_RATES, 'EUR'), ...globals,
  },
  exports: ['accFeeEstimate', 'accHasFees', 'accFeesPaid', 'feeSchedMount', 'feeSchedApply', 'mvMount', 'mvRefresh', 'mvRead', 'mvApply', 'mvSettleCcys',
    'swapPartner', 'swapSources', 'swapExecute', 'FEE_PEA_CAP_PCT'],
});
const F = load();
const hold = (over = {}) => ({ id: 'h1', ticker: 'AAPL', name: 'Apple', type: 'Action', currency: 'USD', currentPrice: 200, quantity: 0, transactions: [], ...over });

describe('calculs : frais et règlement', () => {
  it('le PRU inclut les frais d\'achat', () => {
    const h = hold({ transactions: [{ date: '2026-01-02', type: 'BUY', qty: 10, price: 100, fee: 5 }] });
    PU.recalcHolding(h, FX_RATES, 'EUR');
    expect(h.avgBuyPrice).toBeCloseTo(100.5, 10);
    expect(h.pnl).toBeCloseTo((200 - 100.5) * 10, 8);
  });
  it('les frais de vente réduisent la plus-value réalisée', () => {
    const h = hold({ transactions: [{ date: '2026-01-02', type: 'BUY', qty: 10, price: 100, fee: 10 }, { date: '2026-02-02', type: 'SELL', qty: 5, price: 120, fee: 4 }] });
    expect(PU.computeRealizedPnL(h)).toBeCloseTo(5 * 120 - 4 - 5 * 101, 8);
  });
  it('sans règlement : liquidités dans la devise du titre, frais compris', () => {
    expect(PU.txCashEffect({ type: 'BUY', qty: 2, price: 50, fee: 1 }, 'USD')).toEqual({ ccy: 'USD', amount: -101 });
    expect(PU.txCashEffect({ type: 'SELL', qty: 2, price: 50, fee: 1 }, 'USD')).toEqual({ ccy: 'USD', amount: 99 });
    expect(PU.txCashEffect({ type: 'DIV', qty: 2, price: 1 }, 'USD')).toEqual({ ccy: 'USD', amount: 2 });
  });
  it('avec règlement : la poche choisie est débitée du montant saisi', () => {
    const acc = { holdings: [hold({ transactions: [{ date: '2026-01-02', type: 'BUY', qty: 1, price: 108, fee: 2, settle: { ccy: 'EUR', amount: 102 } }] })],
      cashflows: [{ date: '2026-01-01', type: 'DEP', amount: 500, ccy: 'EUR' }], currency: 'EUR' };
    expect(PU.accCashByCcy(acc)).toEqual({ EUR: 398 });
    expect(PU.accInvestedNet(acc, FX_RATES, 'EUR')).toBeCloseTo(102, 8);
  });
  it('un échange entre cryptos ne touche pas les liquidités', () => {
    expect(PU.txCashEffect({ type: 'BUY', qty: 1, price: 10, swap: 'sw1' }, 'USD')).toBeNull();
    const acc = { holdings: [hold({ transactions: [{ date: '2026-01-02', type: 'BUY', qty: 1, price: 10, swap: 'sw1' }] })], cashflows: [{ date: '2026-01-01', type: 'DEP', amount: 50, ccy: 'USD' }] };
    expect(PU.accCashByCcy(acc)).toEqual({ USD: 50 });
  });
  it('mouvements anciens (sans frais ni règlement) : calculs inchangés', () => {
    const acc = { holdings: [hold({ transactions: [{ date: '2026-01-02', type: 'BUY', qty: 3, price: 10 }] })], cashflows: [{ date: '2026-01-01', type: 'DEP', amount: 100, ccy: 'USD' }] };
    expect(PU.accCashByCcy(acc)).toEqual({ USD: 70 });
  });
});

describe('tarification du compte', () => {
  const acc = fees => ({ currency: 'EUR', type: 'CTO', fees, holdings: [] });
  it('pas de tarification : pas d\'estimation', () => {
    expect(F.accFeeEstimate(acc(undefined), 1000)).toBeNull();
    expect(F.accFeeEstimate(acc({}), 1000)).toBeNull();
  });
  it('fixe + pourcentage, borné par le minimum et le maximum', () => {
    expect(F.accFeeEstimate(acc({ fixed: 1, pct: 0.1 }), 1000, { ccy: 'EUR' })).toBe(2);
    expect(F.accFeeEstimate(acc({ pct: 0.1, min: 5 }), 1000, { ccy: 'EUR' })).toBe(5);
    expect(F.accFeeEstimate(acc({ pct: 1, max: 4 }), 1000, { ccy: 'EUR' })).toBe(4);
  });
  it('montants fixes convertis dans la devise de l\'ordre ; frais de change si réglé dans une autre devise', () => {
    expect(F.accFeeEstimate(acc({ fixed: 10 }), 1000, { ccy: 'USD' })).toBe(10.8);
    expect(F.accFeeEstimate(acc({ fxPct: 0.25 }), 1000, { ccy: 'USD', crossCcy: true })).toBe(2.5);
    expect(F.accFeeEstimate(acc({ fxPct: 0.25 }), 1000, { ccy: 'USD' })).toBe(0);
  });
  it('TTF : à l\'achat d\'une action cotée à Paris seulement', () => {
    const a = acc({ ttf: true });
    expect(F.accFeeEstimate(a, 1000, { ccy: 'EUR', side: 'BUY', ticker: 'MC.PA', assetType: 'Action' })).toBe(4);
    expect(F.accFeeEstimate(a, 1000, { ccy: 'EUR', side: 'SELL', ticker: 'MC.PA', assetType: 'Action' })).toBe(0);
    expect(F.accFeeEstimate(a, 1000, { ccy: 'EUR', side: 'BUY', ticker: 'CW8.PA', assetType: 'ETF' })).toBe(0);
  });
  it('frais payés : somme convertie en devise de l\'appli', () => {
    const a = { holdings: [hold({ transactions: [{ type: 'BUY', qty: 1, price: 1, fee: 1.08 }] }), hold({ currency: 'EUR', transactions: [{ type: 'BUY', qty: 1, price: 1, fee: 2 }] })] };
    expect(F.accFeesPaid(a)).toBe(3);
  });
  it('saisie : validée puis appliquée au compte ; vide = tarification retirée', () => {
    const root = parseHTML('<div><button id="rename-acc-submit"></button></div>');
    const doc = { getElementById: id => root.querySelector('#' + id), createElement: tag => parseHTML(`<${tag}></${tag}>`).querySelector(tag) };
    const G = load({ document: doc });
    const btn = root.querySelector('#rename-acc-submit');
    btn.parentElement = btn.parent;
    btn.parent.insertBefore = (el) => { btn.parent.children.splice(btn.parent.children.indexOf(btn), 0, el); el.parent = btn.parent; };
    const a = { currency: 'EUR', holdings: [], fees: { pct: 0.5 } };
    G.feeSchedMount(a);
    expect(root.querySelector('#fee-pct').value).toBe('0.5');
    root.querySelector('#fee-min').value = '10'; root.querySelector('#fee-max').value = '5';
    expect(G.feeSchedApply(a)).toBe('Le minimum de frais dépasse le maximum');
    expect(a.fees).toEqual({ pct: 0.5 });
    root.querySelector('#fee-max').value = ''; root.querySelector('#fee-fixed').value = '1,5';
    expect(G.feeSchedApply(a)).toBeNull();
    expect(a.fees).toEqual({ fixed: 1.5, pct: 0.5, min: 10 });
    ['fee-fixed', 'fee-pct', 'fee-min'].forEach(id => { root.querySelector('#' + id).value = ''; });
    expect(G.feeSchedApply(a)).toBeNull();
    expect(a.fees).toBeUndefined();
  });
});

describe('bloc frais et règlement d\'un mouvement', () => {
  const setup = (acc, type = 'BUY', qty = 10, price = 100, init) => {
    const box = parseHTML('<div id="mv"></div>').querySelector('#mv');
    const ctx = { acc, h: acc.holdings[0], type, qty, price };
    F.mvMount(box, () => ctx, init);
    return { box, ctx };
  };
  it('frais estimés d\'après la tarification, modifiables', () => {
    const acc = { currency: 'EUR', type: 'CTO', fees: { pct: 0.5 }, holdings: [hold({ currency: 'EUR', ticker: 'MC.PA' })] };
    const { box } = setup(acc);
    expect(box.querySelector('.mv-fee').value).toBe('5');
    expect(F.mvRead(box)).toEqual({ fee: 5 });
    box.querySelector('.mv-fee').value = '3'; box.querySelector('.mv-fee').dataset.touched = '1';
    F.mvRefresh(box);
    expect(box.querySelector('.mv-fee').value).toBe('3');
    expect(box.querySelector('.mv-hint').innerHTML).toContain('Tarification du compte');
  });
  it('PEA : signale des frais au-delà du plafond de 0,5 %', () => {
    const acc = { currency: 'EUR', type: "Plan d'Épargne en Actions (PEA)", holdings: [hold({ currency: 'EUR' })] };
    const { box } = setup(acc);
    box.querySelector('.mv-fee').value = '8'; box.querySelector('.mv-fee').dataset.touched = '1';
    F.mvRefresh(box);
    expect(box.querySelector('.mv-hint').innerHTML).toContain('plafonnés');
  });
  it('modification d\'un mouvement : ses frais ne sont pas remplacés par l\'estimation', () => {
    const acc = { currency: 'EUR', type: 'CTO', fees: { pct: 0.5 }, holdings: [hold({ currency: 'EUR' })] };
    const { box } = setup(acc, 'BUY', 10, 100, { fee: 0 });
    expect(box.querySelector('.mv-fee').value).toBe('');
    expect(F.mvRead(box)).toEqual({});
  });
  it('payé avec une autre poche : montant converti proposé, taux affiché, règlement enregistré', () => {
    const acc = { currency: 'EUR', type: 'CTO', holdings: [hold()], cashflows: [{ date: '2026-01-01', type: 'DEP', amount: 5000, ccy: 'EUR' }] };
    expect(F.mvSettleCcys(acc, acc.holdings[0])).toEqual(['USD', 'EUR']);
    const { box } = setup(acc, 'BUY', 10, 108);
    box.querySelector('.mv-settle').value = 'EUR';
    F.mvRefresh(box);
    expect(box.querySelector('.mv-amt').value).toBe('1000');
    expect(box.querySelector('.mv-hint').innerHTML).toContain('1 USD = 0,9259 EUR');
    expect(F.mvRead(box)).toEqual({ settle: { ccy: 'EUR', amount: 1000 } });
    box.querySelector('.mv-amt').value = '';
    box.querySelector('.mv-amt').dataset.touched = '1';
    expect(F.mvRead(box).error).toBe('Montant débité en EUR requis');
  });
  it('frais négatifs ou supérieurs à la vente : refusés', () => {
    const acc = { currency: 'USD', type: 'CTO', holdings: [hold()] };
    const { box } = setup(acc, 'SELL', 1, 10);
    box.querySelector('.mv-fee').value = '-1';
    expect(F.mvRead(box).error).toBe('Les frais doivent être un nombre positif');
    box.querySelector('.mv-fee').value = '10';
    expect(F.mvRead(box).error).toBe('Les frais dépassent le montant de la vente');
  });
  it('mvApply retire frais et règlement devenus vides', () => {
    expect(F.mvApply({ type: 'BUY', qty: 1, price: 1, fee: 3, settle: { ccy: 'EUR', amount: 1 } }, {})).toEqual({ type: 'BUY', qty: 1, price: 1 });
  });
});

describe('échange entre cryptos', () => {
  const crypto = (id, ticker, qty, price, ccy = 'USD') => {
    const h = { id, ticker, name: ticker, type: 'Crypto', currency: ccy, currentPrice: price, quantity: 0, transactions: qty ? [{ date: '2026-01-01', type: 'BUY', qty, price }] : [] };
    PU.recalcHolding(h, FX_RATES, 'EUR');
    return h;
  };
  it('vente de la crypto cédée et achat de la reçue, au même identifiant, sans liquidités', () => {
    const btc = crypto('b', 'BTC', 1, 50000), eth = crypto('e', 'ETH', 0, 2500);
    const acc = { holdings: [btc, eth], cashflows: [{ date: '2026-01-01', type: 'DEP', amount: 50000, ccy: 'USD' }] };
    expect(F.swapSources(acc, eth).map(h => h.ticker)).toEqual(['BTC']);
    expect(F.swapExecute(acc, eth, btc, '2026-03-01', 8, 2500, 0.4)).toBeNull();
    expect(eth.quantity).toBe(8);
    expect(btc.quantity).toBeCloseTo(0.6, 10);
    const sell = btc.transactions[1], buy = eth.transactions[0];
    expect(sell.swap).toBe(buy.swap);
    expect(sell.price).toBeCloseTo(50000, 6);   // 8 × 2500 = 20 000 pour 0,4 BTC
    expect(PU.accCashByCcy(acc)).toEqual({ USD: 0 });
    expect(F.swapPartner(acc, buy)).toEqual({ h: btc, idx: 1 });
  });
  it('céder plus que détenu : refusé, rien n\'est modifié', () => {
    const btc = crypto('b', 'BTC', 1, 50000), eth = crypto('e', 'ETH', 0, 2500);
    const acc = { holdings: [btc, eth] };
    expect(F.swapExecute(acc, eth, btc, '2026-03-01', 8, 2500, 2)).toBeTruthy();
    expect(btc.transactions).toHaveLength(1);
    expect(eth.transactions).toHaveLength(0);
  });
});

describe('CSV complet : frais, règlement et échange', () => {
  const rules = loadClassic('js/features/account-rules.ts', { exports: ['ACCOUNT_TYPES', 'accTypeLimitError', 'assetTypeError'] });
  const C = loadClassic('js/features/csv-full.ts', { globals: { ...rules, ...txc, FX_RATES, SECURITIES_DB: {}, ISIN_MAP: {} },
    exports: ['csvfTable', 'csvfParse', 'csvfPlan', 'csvfExport'] });
  let n = 0;
  const st = () => ({ accounts: [], properties: [], credits: [], today: '2026-12-16', appCcy: 'EUR', ids: p => `${p}${++n}` });
  it('export puis réimport : frais, devise et montant réglés, échange conservés', () => {
    const acc = { id: 'a', name: 'Kraken', type: 'Compte crypto', currency: 'EUR', bank: '', value: 0, holdings: [
      { id: 'b', ticker: 'BTC', name: 'Bitcoin', type: 'Crypto', country: 'Monde', sector: 'Crypto', currency: 'USD', currentPrice: 1, quantity: 0, transactions: [
        { date: '2026-01-02', type: 'BUY', qty: 1, price: 50000, fee: 12.5, settle: { ccy: 'EUR', amount: 46308.8 } },
        { date: '2026-03-01', type: 'SELL', qty: 0.4, price: 50000, swap: 'sw1' }] },
      { id: 'e', ticker: 'ETH', name: 'Ether', type: 'Crypto', country: 'Monde', sector: 'Crypto', currency: 'USD', currentPrice: 1, quantity: 0, transactions: [
        { date: '2026-03-01', type: 'BUY', qty: 8, price: 2500, swap: 'sw1' }] }] };
    const out = C.csvfExport({ accounts: [acc], properties: [], credits: [] });
    expect(out.text).toContain(';12,5;EUR;46308,8;');
    const again = C.csvfPlan(C.csvfParse(C.csvfTable(out.text)), st());
    expect(again.errors).toEqual([]);
    const txs = again.accounts[0].holdings.flatMap(h => h.transactions);
    expect(txs[0]).toEqual({ date: '2026-01-02', type: 'BUY', qty: 1, price: 50000, fee: 12.5, settle: { ccy: 'EUR', amount: 46308.8 } });
    expect(txs.filter(t => t.swap === 'sw1')).toHaveLength(2);
  });
  it('règlement sans montant : ligne refusée', () => {
    const p = C.csvfParse(C.csvfTable('Nature;Compte;Type de compte;Date;Code;Quantité;Prix;Devise de règlement\nAchat;CTO;CTO;2026-01-02;AAPL;1;100;EUR'));
    expect(p.errors.map(e => e.msg).join()).toContain('Montant réglé en EUR obligatoire');
  });
});
