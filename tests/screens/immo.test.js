import { beforeEach, describe, expect, it } from 'vitest';
import { loadClassic, fakeDocument } from '../helpers/load-classic.js';
import { LOAN } from '../helpers/loan.js';

const CALC = ['immoDebtShare', 'IMMO_KINDS', 'immoValid', 'immoFormError', 'immoLoan', 'immoLoans', 'immoLoanSchedules', 'immoCalc', 'immoTotals', 'immoAge', 'immoNotaryEstimate'];
const calc = loadClassic('js/features/realestate-calc.ts', { globals: LOAN, exports: CALC });
const { createImmoStore } = loadClassic('js/features/realestate-storage.ts', { globals: { immoValid: calc.immoValid }, exports: ['createImmoStore'] });

function makeDom() {
  const els = {}, handlers = {}, base = fakeDocument();
  const get = id => (els[id] ??= {
    id, value: '', innerHTML: '', textContent: '', disabled: false,
    classList: { add() {}, remove() {}, toggle() {} },
    addEventListener(type, fn) { (handlers[id] ??= {})[type] = fn; },
  });
  // Blocs de crédit du formulaire (#im-loans [data-loan]) : chacun lit ses champs data-lf
  const loanBlocks = [];
  const querySelectorAll = sel => (sel === '#im-loans [data-loan]' ? loanBlocks : []);
  return { els, handlers, loanBlocks, document: { ...base, getElementById: get, querySelectorAll } };
}
function memoryStorage() {
  const data = new Map();
  return { data, getItem: k => (data.has(k) ? data.get(k) : null), setItem: (k, v) => { data.set(k, v); }, removeItem: k => { data.delete(k); } };
}
const clickOn = (attr, value = '1') => ({ target: { closest: sel => (sel === `[${attr}]` ? { dataset: { [attr.replace('data-', '')]: value } } : null) } });
const prop = (over = {}) => ({ id: 'im1', name: 'Appart', kind: 'main', buyDate: '2025-09-11', price: 100000, notary: 8000, works: 0, otherFees: 0, growth: 2, loan: null, ...over });

describe('Écrans Immobilier', () => {
  let S, dom, storage, toasts, calls, api;
  beforeEach(() => {
    S = { isDemo: false, screen: 'immo', immoId: null };
    dom = makeDom(); storage = memoryStorage();
    toasts = []; calls = { render: [], go: [], back: 0, confirm: null };
    // Tableau d'amortissement : module partagé js/features/loan-amort.ts, chargé pour de vrai sur le même faux DOM
    const amort = loadClassic('js/features/loan-amort.ts', {
      globals: { document: dom.document, masked: v => v.toFixed(2), fmtDate: d => d, esc: s => String(s), registerModal() {} },
      exports: ['openLoanAmort'],
    });
    api = loadClassic('js/screens/immo.ts', {
      globals: {
        ...calc, ...amort, createImmoStore, document: dom.document, S, localStorage: storage, SCREEN_BIND: {}, registerModal() {},
        toast: m => toasts.push(m), esc: s => String(s), masked: v => v.toFixed(2), fmtDate: d => d, _dayKey: () => '2026-11-22',
        renderScreen: id => calls.render.push(id), go: id => calls.go.push(id), back() { calls.back++; },
        openConfirm: (m, cb, ok) => { calls.confirm = { m, cb, ok }; },
        // Autres crédits (js/screens/credits.ts, js/features/credits.ts)
        crRead: () => [], creditTotals: () => ({ myRemaining: 0, myMonthly: 0, remaining: 0 }), crSectionHTML: () => '<AUTRES-CREDITS/>',
        openCreditForm: () => { calls.crnew = true; },
      },
      exports: ['renderImmo', 'renderImmoDetail', 'openImmoForm', 'openImmoAmort', 'SCREEN_BIND'],
    });
  });
  const store = mode => createImmoStore(storage, mode || 'real');
  const bind = id => { const el = { querySelector: () => null }; api.SCREEN_BIND[id](el); return el; };
  const fillForm = (v = {}) => {
    const f = { 'im-name': 'Maison', 'im-kind': 'secondary', 'im-date': '2025-09-11', 'im-price': '100000', 'im-notary': '8000', 'im-works': '', 'im-other': '', 'im-growth': '2',
      ...v };
    const loans = f.loans || []; delete f.loans;
    api.openImmoForm();
    Object.entries(f).forEach(([id, value]) => { dom.els[id].value = value; });
    dom.loanBlocks.length = 0;
    loans.forEach(L => dom.loanBlocks.push({ dataset: { lid: '' }, querySelector: s => ({ value: L[/data-lf="(\w+)"/.exec(s)[1]] ?? '' }),
      // paliers saisis : une ligne [data-step] par palier, champs data-sf
      querySelectorAll: sel => (sel === '[data-step]' ? (L.steps || []).map(st => ({ querySelector: q => ({ value: st[/data-sf="(\w+)"/.exec(q)[1]] ?? '' }) })) : []) }));
  };
  const save = () => dom.handlers['im-save'].click();

  describe('retirer un crédit du formulaire', () => {
    // Bloc de crédit simulé : data-lid rempli = crédit déjà enregistré
    const block = (lid, label = 'Prêt principal') => {
      const b = { dataset: { lid, loan: '0' }, removed: false, remove() { this.removed = true; },
        querySelector: sel => (sel === '[data-lf="label"]' ? { value: label } : sel === 'b' ? { textContent: '' } : null) };
      return b;
    };
    const clickDel = b => dom.handlers['im-loans'].click({ target: { closest: sel => (sel === '[data-loan-del]' ? { closest: () => b } : null) } });
    it('crédit déjà enregistré : confirmation avant de le retirer', () => {
      api.openImmoForm();
      const b = block('L1');
      clickDel(b);
      expect(b.removed).toBe(false);
      expect(calls.confirm.m).toBe("Retirer « Prêt principal » du bien ? Il sera supprimé à l'enregistrement du bien.");
      expect(calls.confirm.ok).toBe('Retirer');
      calls.confirm.cb();
      expect(b.removed).toBe(true);
    });
    it('crédit ajouté dans ce formulaire : retiré sans question', () => {
      api.openImmoForm();
      const b = block('');
      clickDel(b);
      expect(b.removed).toBe(true);
      expect(calls.confirm).toBe(null);
    });
  });

  describe('liste', () => {
    it('module « Immo & crédits » : immobilier net, valeur, crédits, mensualités ; chaque bien avec ses crédits ; puis les autres crédits', () => {
      store().save([prop({ growth: 0, loan: { amount: 50000, rate: 0, years: 10, payment: 0, first: '' } })]);
      const html = api.renderImmo();
      expect(html).toContain('Immobilier net');
      expect(html).toContain('Valeur des biens</div><div class="t-num im-fig">100000.00');
      expect(html).toContain('Crédits restant dus');
      expect(html).toContain('Mensualités');
      expect(html).toContain('data-imopen="im1"');
      expect(html).toMatch(/data-imopen="im1"[\s\S]*[\d,]+ % remboursé<\/span><span class="t-num">reste /);   // synthèse du crédit dans la tuile du bien
      expect(html.includes('crédits · ')).toBe(false);
      expect(html.indexOf('data-imopen="im1"')).toBeLessThan(html.indexOf('<AUTRES-CREDITS/>'));
    });
    it('plusieurs crédits sur un bien : une seule ligne, % remboursé cumulé et reste dû total (ma part)', () => {
      store().save([prop({ growth: 0, loans: [{ id: 'l1', amount: 60000, rate: 0, years: 10 }, { id: 'l2', amount: 40000, rate: 0, years: 20 }] })]);
      const html = api.renderImmo();
      expect(html.match(/im-loan-sum/g)).toHaveLength(1);
      expect(html).toMatch(/2 crédits · [\d,]+ % remboursé/);
    });
    it('liste vide : message d\'invitation, sans bloc de totaux à 0,00 €, section autres crédits présente', () => {
      const html = api.renderImmo();
      expect(html).toContain('Aucun bien');
      expect(html).not.toContain('Immobilier net');
      expect(html).toContain('<AUTRES-CREDITS/>');
    });
    it('« + Crédit » ouvre le formulaire de crédit ; toucher un crédit ouvre sa fiche', () => {
      const el = bind('immo');
      el.onclick(clickOn('data-crnew'));
      expect(calls.crnew).toBe(true);
      el.onclick(clickOn('data-cropen', 'c1'));
      expect(S.creditId).toBe('c1');
      expect(calls.go).toEqual(['creditdetail']);
    });
    it('mode courant uniquement', () => {
      store('demo').save([prop({ id: 'imD', name: 'Bien démo' })]);
      expect(api.renderImmo().includes('imD')).toBe(false);
      S.isDemo = true;
      expect(api.renderImmo()).toContain('data-imopen="imD"');
    });
    it('données corrompues : bandeau d\'erreur, rien d\'effacé', () => {
      storage.setItem('patrimoine-immo-real', '[broken');
      expect(api.renderImmo()).toContain('Données illisibles');
      expect(storage.getItem('patrimoine-immo-real')).toBe('[broken');
    });
    it('toucher une tuile ouvre la fiche du bien', () => {
      bind('immo').onclick(clickOn('data-imopen', 'im1'));
      expect(S.immoId).toBe('im1');
      expect(calls.go).toEqual(['immodetail']);
    });
    it('anciens biens : proposés seulement si le mode est vide, copiés après confirmation', () => {
      storage.setItem('patrimoine-immo', JSON.stringify([prop()]));
      expect(api.renderImmo()).toContain('Anciens biens détectés');
      bind('immo').onclick(clickOn('data-imlegacy'));
      expect(calls.confirm.m).toContain('mode réel');
      expect(store().read()).toHaveLength(0);
      calls.confirm.cb();
      expect(store().read()).toHaveLength(1);
      expect(calls.render).toContain('immo');
      expect(api.renderImmo().includes('Anciens biens détectés')).toBe(false);
    });
  });

  describe('fiche', () => {
    it('affichez prix, notaire, autres frais (sous le notaire), coût total, valeur estimée et patrimoine net', () => {
      store().save([prop({ price: 455000, notary: 36400, otherFees: 600 })]);
      S.immoId = 'im1';
      const html = api.renderImmoDetail();
      expect(html).toContain('Frais de notaire');
      expect(html.indexOf('Autres frais')).toBeGreaterThan(html.indexOf('Frais de notaire'));
      expect(html.indexOf('Autres frais')).toBeLessThan(html.indexOf('Coût total'));
      expect(html).toContain('492000.00');
      expect(html).toContain('Résidence principale');
      expect(html).toContain('Patrimoine net du bien');
    });
    it('lignes facultatives absentes quand elles valent 0', () => {
      store().save([prop()]);
      S.immoId = 'im1';
      const html = api.renderImmoDetail();
      expect(html.includes('Autres frais')).toBe(false);
      expect(html.includes('Travaux')).toBe(false);
    });
    it('bouton « Tableau d\'amortissement » seulement avec un crédit', () => {
      S.immoId = 'im1';
      store().save([prop()]);
      expect(api.renderImmoDetail().includes('data-imamort')).toBe(false);
      store().save([prop({ loan: { amount: 90000, rate: 3.5, years: 20, payment: 560, first: '' } })]);
      const html = api.renderImmoDetail();
      expect(html).toContain('data-imamort');
      expect(html).toContain('dont assurance');
    });
    it('plusieurs crédits : un bloc et un tableau par crédit, puis le total', () => {
      S.immoId = 'im1';
      store().save([prop({ loans: [{ id: 'a', label: 'Prêt principal', amount: 90000, rate: 3.5, years: 20 }, { id: 'b', label: 'PTZ', amount: 20000, rate: 0, years: 10 }] })]);
      const html = api.renderImmoDetail();
      expect(html).toContain('Prêt principal');
      expect(html).toContain('PTZ');
      expect(html).toContain('data-imamort="1"');
      expect(html).toContain('data-imer="1"');   // simulation de remboursement anticipé, par crédit
      expect(html).toContain('Total des 2 crédits');
      api.openImmoAmort('im1', 1);
      expect(dom.els['ima-body'].innerHTML).toContain('Amortissement — Appart · PTZ');
      expect(dom.els['ima-body'].innerHTML).toContain('120 échéances');
    });
    it('bien introuvable : message', () => {
      S.immoId = 'absent';
      expect(api.renderImmoDetail()).toContain('Bien introuvable');
    });
    it('supprimer : confirmation, puis le bien disparaît, la liste est re-rendue AVANT le retour', () => {
      store().save([prop(), prop({ id: 'im2', kind: 'rental' })]);
      S.immoId = 'im1'; S.screen = 'immodetail';
      bind('immodetail').onclick(clickOn('data-imdel'));
      expect(calls.confirm.m).toContain('Appart');
      calls.confirm.cb();
      expect(store().read().map(p => p.id)).toEqual(['im2']);
      expect(calls.render).toEqual(['immo', 'immodetail', 'dashboard', 'analysis']);   // liste, fiche, puis écrans qui affichent le patrimoine net
      expect(calls.back).toBe(1);
    });
    it('suppression impossible (données corrompues) : rien ne bouge', () => {
      storage.setItem('patrimoine-immo-real', '[broken');
      S.immoId = 'im1';
      bind('immodetail').onclick(clickOn('data-imdel'));
      calls.confirm.cb();
      expect(storage.getItem('patrimoine-immo-real')).toBe('[broken');
      expect(calls.back).toBe(0);
    });
    it('« Modifier » ouvre le formulaire prérempli', () => {
      store().save([prop({ name: 'Mon bien', otherFees: 600 })]);
      S.immoId = 'im1';
      bind('immodetail').onclick(clickOn('data-imedit'));
      expect(dom.els['im-name'].value).toBe('Mon bien');
      expect(dom.els['im-other'].value).toBe(600);
      expect(dom.els['im-title'].textContent).toBe('Modifier le bien');
    });
  });

  describe('formulaire', () => {
    it('enregistrez un nouveau bien dans le mode courant et rafraîchit la liste', () => {
      fillForm({ 'im-other': '600' });
      save();
      const [p] = store().read();
      expect({ name: p.name, kind: p.kind, price: p.price, notary: p.notary, otherFees: p.otherFees, growth: p.growth, loans: p.loans })
        .toEqual({ name: 'Maison', kind: 'secondary', price: 100000, notary: 8000, otherFees: 600, growth: 2, loans: [] });
      expect(store('demo').read()).toHaveLength(0);
      expect(calls.render).toContain('immo');
      expect(toasts.at(-1)).toBe('Bien enregistré ✓');
    });
    it('nom vide : prend le libellé du type', () => {
      fillForm({ 'im-name': '' }); save();
      expect(store().read()[0].name).toBe('Résidence secondaire');
    });
    it('enregistrez le crédit saisi (virgule décimale acceptée), au format « loans »', () => {
      fillForm({ loans: [{ label: 'Prêt principal', amount: '90000', rate: '3,5', years: '20', insurance: '25' }] }); save();
      const p = store().read()[0];
      expect(p.loans).toHaveLength(1);
      expect(p.loans[0]).toMatchObject({ label: 'Prêt principal', amount: 90000, rate: 3.5, years: 20, insurance: 25, first: '' });
      expect(p.loan).toBeFalsy();
    });
    it('nouveau bien : un bloc de crédit vide est affiché d\'emblée (taux, durée…), ignoré s\'il reste vide', () => {
      api.openImmoForm();
      expect(dom.els['im-loans'].innerHTML).toContain('data-lf="rate"');
      expect(dom.els['im-loans'].innerHTML).toContain('Type de crédit');
      expect((dom.els['im-loans'].innerHTML.match(/data-loan="/g) || []).length).toBe(1);
      fillForm({ loans: [{ amount: '' }] }); save();
      expect(store().read()[0].loans).toEqual([]);
    });
    it('prêt in fine : type enregistré ; amortissable : rien d\'ajouté (format inchangé)', () => {
      fillForm({ loans: [{ label: 'In fine', amount: '250000', rate: '3,4', years: '15', type: 'infine' }, { label: 'PTZ', amount: '40000', rate: '0', years: '20', type: 'amort' }] }); save();
      const [a, b] = store().read()[0].loans;
      expect(a).toMatchObject({ label: 'In fine', amount: 250000, type: 'infine' });
      expect(b.type).toBeUndefined();
    });
    it('fiche d\'un bien in fine : mensualité « intérêts seuls », capital à rembourser à la fin, pas de remboursement anticipé', () => {
      store().save([prop({ loans: [{ id: 'l1', amount: 80000, rate: 3, years: 10, type: 'infine' }] })]);
      S.immoId = 'im1';
      const html = api.renderImmoDetail();
      expect(html).toContain('Mensualité (intérêts seuls)');
      expect(html).toContain('200.00');                                   // 80 000 × 3 % / 12
      expect(html).toContain('3 % · 10 ans · in fine');
      expect(html).toContain('Capital à rembourser le 2035-09-11');
      expect(html).not.toContain('Simuler un remboursement anticipé');
      expect(html).toContain("Tableau d'amortissement");
    });
    it('prêt à paliers : paliers enregistrés (ligne vide ignorée), fiche avec mensualité actuelle et paliers datés, sans simulateur', () => {
      fillForm({ 'im-date': '2024-12-05', loans: [{ label: 'Prêt', amount: '255000', rate: '3,2', years: '20', insurance: '34,18', type: 'paliers',
        steps: [{ months: '120', payment: '732,25' }, { months: '', payment: '' }] }] }); save();
      const p = store().read()[0];
      expect(p.loans[0]).toMatchObject({ type: 'paliers', steps: [{ months: 120, payment: 732.25 }] });
      S.immoId = p.id;
      const html = api.renderImmoDetail();
      expect(html).toContain('Mensualité actuelle');
      expect(html).toContain('766.43');                                     // 732,25 + 34,18 d'assurance
      expect(html).toContain('3,2 % · 20 ans · à paliers');
      expect(html).toMatch(/<b>732\.25<\/b>\/mois pendant 120 mois \(2025-01-05 → 2034-12-05\)<br>puis <b>2413\.99<\/b>\/mois \(calculée\) pendant 120 mois/);
      expect(html).not.toContain('Simuler un remboursement anticipé');
    });
    it('prêt à paliers sans palier saisi : refusé avec un message', () => {
      fillForm({ loans: [{ amount: '100000', rate: '3', years: '20', type: 'paliers', steps: [] }] }); save();
      expect(store().read()).toEqual([]);
      expect(toasts.at(-1)).toBe('Indiquez au moins un palier (durée et mensualité)');
    });
    it('« Modifier » un prêt à paliers : type présélectionné, paliers remplis et visibles', () => {
      store().save([prop({ loans: [{ id: 'l1', amount: 100000, rate: 3, years: 20, type: 'paliers', steps: [{ months: 60, payment: 400 }] }] })]);
      api.openImmoForm('im1');
      const h = dom.els['im-loans'].innerHTML;
      expect(h).toContain('<option value="paliers" selected>');
      expect(h).toContain('class="im-steps" data-steps');
      expect(h).toContain('data-sf="months" type="number" min="1" step="1" inputmode="numeric" placeholder="120" value="60"');
      expect(h).toContain('value="400"');
    });
    it('« Modifier » un bien in fine : le type est présélectionné', () => {
      store().save([prop({ loans: [{ id: 'l1', amount: 80000, rate: 3, years: 10, type: 'infine' }] })]);
      api.openImmoForm('im1');
      expect(dom.els['im-loans'].innerHTML).toContain('<option value="infine" selected>');
    });
    it('quote-part : 60 % du bien, 50 % de la dette du crédit ; 100 % ou vide → rien d\'enregistré', () => {
      fillForm({ 'im-share': '60', loans: [{ amount: '100000', rate: '1', years: '20', debtShare: '50' }] }); save();
      const p = store().read()[0];
      expect(p.share).toBe(60);
      expect(p.loans[0].debtShare).toBe(50);
      S.immoId = p.id;
      const html = api.renderImmoDetail();
      expect(html).toContain('Ma part de propriété (60 %)');
      expect(html).toContain('Ma part de cette dette (50 %)');
      expect(html).toContain('Mon patrimoine net dans ce bien');
    });
    it('quote-part invalide refusée', () => {
      fillForm({ 'im-share': '0' }); save();
      expect(toasts.at(-1)).toBe('La part de propriété doit être comprise entre 1 et 100 %');
    });
    it('plusieurs crédits pour un même bien (prêt principal + PTZ)', () => {
      fillForm({ loans: [{ label: 'Prêt principal', amount: '150000', rate: '3.2', years: '25' }, { label: 'PTZ', amount: '40000', rate: '0', years: '20' }] }); save();
      expect(store().read()[0].loans.map(L => L.label)).toEqual(['Prêt principal', 'PTZ']);
    });
    it.each([
      ['sans date', { 'im-date': '' }, "La date d'achat est obligatoire"],
      ['sans prix', { 'im-price': '' }, "Indiquez le prix d'achat"],
      ['autres frais négatifs', { 'im-other': '-5' }, 'Autres frais : indiquez un montant positif ou nul'],
      ['crédit sans durée', { loans: [{ amount: '1000' }] }, 'Indiquez la durée du crédit'],
    ])('refuse : %s', (_, v, msg) => {
      fillForm(v); save();
      expect(toasts.at(-1)).toBe(msg);
      expect(store().read()).toHaveLength(0);
    });
    it('refuse une seconde résidence principale', () => {
      store().save([prop()]);
      fillForm({ 'im-kind': 'main' }); save();
      expect(toasts.at(-1)).toBe('Une résidence principale existe déjà');
      expect(store().read()).toHaveLength(1);
    });
    it('l\'option « résidence principale » est désactivée si une autre existe, et le type par défaut devient « secondaire »', () => {
      store().save([prop()]);
      api.openImmoForm();
      expect(dom.els['im-kind-main'].disabled).toBe(true);
      expect(dom.els['im-kind'].value).toBe('secondary');
    });
    it('en modifiant LA résidence principale, l\'option reste active', () => {
      store().save([prop()]);
      api.openImmoForm('im1');
      expect(dom.els['im-kind-main'].disabled).toBe(false);
      expect(dom.els['im-kind'].value).toBe('main');
    });
    it('modifier un bien existant ne crée pas de doublon et conserve son identifiant', () => {
      store().save([prop()]);
      api.openImmoForm('im1');
      dom.els['im-price'].value = '120000';
      save();
      const list = store().read();
      expect(list).toHaveLength(1);
      expect(list[0].id).toBe('im1');
      expect(list[0].price).toBe(120000);
    });
    it('bien à modifier introuvable : prévient', () => {
      api.openImmoForm('absent');
      expect(toasts.at(-1)).toBe('Bien introuvable');
    });
    it('ne remplacez pas des données corrompues', () => {
      storage.setItem('patrimoine-immo-real', '[broken');
      fillForm(); save();
      expect(storage.getItem('patrimoine-immo-real')).toBe('[broken');
      expect(toasts.at(-1).startsWith('Enregistrement impossible')).toBe(true);
    });
    it('« Estimer à 8 % » remplit les frais de notaire, et demandez d\'abord le prix', () => {
      api.openImmoForm();
      dom.els['im-price'].value = '';
      dom.handlers['im-notary-est'].click();
      expect(toasts.at(-1)).toBe("Saisissez d'abord le prix d'achat");
      dom.els['im-price'].value = '455000';
      dom.handlers['im-notary-est'].click();
      expect(dom.els['im-notary'].value).toBe(36400);
    });
    it('aperçu des crédits : mensualité de chacun, assurance et total', () => {
      fillForm({ loans: [{ label: 'Prêt', amount: '90000', rate: '3.5', years: '20', insurance: '20' }, { label: 'PTZ', amount: '20000', rate: '0', years: '10' }] });
      dom.handlers['im-sheet'].input();
      const html = dom.els['im-prev'].innerHTML;
      expect(html).toContain('Prêt : <b>521.96</b>/mois sur 240 mois + assurance 20.00');
      expect(html).toContain('PTZ : <b>166.67</b>/mois sur 120 mois');
      expect(html).toContain('Total : <b>708.63</b>/mois assurance comprise');
    });
  });

  describe('tableau d\'amortissement', () => {
    it('une ligne par année, l\'année en cours dépliée, la prochaine échéance mise en évidence', () => {
      store().save([prop({ loan: { amount: 90000, rate: 3.5, years: 20, payment: 0, first: '' } })]);
      api.openImmoAmort('im1');
      const html = dom.els['ima-body'].innerHTML;
      expect(html).toContain('Amortissement — Appart');
      expect(html).toContain('240 échéances');
      expect(html).toContain('<b>2025 ✓</b>');   // année entièrement remboursée
      expect(html).toContain('<b>2045</b>');     // dernière année : rien de payé
      expect(html).toContain('<details class="ima-year" open>');
      expect(html).toContain('ima-m next');
    });
    it('bien sans crédit : rien n\'est ouvert', () => {
      store().save([prop()]);
      api.openImmoAmort('im1');
      expect(dom.els['ima-body'].innerHTML).toBe('');
    });
  });
});
