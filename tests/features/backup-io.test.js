import { describe, it, expect, afterEach, vi } from 'vitest';
import { loadClassic } from '../helpers/load-classic.js';

// Interface de la sauvegarde (js/features/backup.ts, partie basse du fichier) : enregistrement du fichier (partage,
// « Enregistrer sous », téléchargement), restauration depuis un fichier choisi, rappel à l'ouverture, câblage des boutons.
// La logique pure (buildBackup, parseBackup, restoreBackup, dates) est dans backup.test.js ; backupTargets dans backup-targets.test.js.

function fakeStorage(init = {}) {
  const m = new Map(Object.entries(init));
  return {
    get length() { return m.size; },
    key: i => [...m.keys()][i] ?? null,
    getItem: k => (m.has(k) ? m.get(k) : null),
    setItem: vi.fn((k, v) => { m.set(k, String(v)); }),
    removeItem: k => { m.delete(k); },
    dump: () => Object.fromEntries(m),
  };
}
const classList = () => { const s = new Set(); return { add: c => s.add(c), remove: c => s.delete(c), contains: c => s.has(c) }; };

// FileReader minimal (absent de Node) : lit le texte du File/Blob, ou échoue si `fail`
function makeFileReader(fail) {
  return class {
    readAsText(file) {
      Promise.resolve(file.text()).then(t => {
        if (fail) this.onerror?.(); else { this.result = t; this.onload?.(); }
      });
    }
  };
}

const NOW = new Date(2026, 10, 25, 12).getTime();   // 25/11/2026 midi, heure locale
const goodFile = (over = {}) => JSON.stringify({
  app: 'mon-patrimoine', format: 2, appVersion: '1.11.200', exportedAt: '2026-11-20T10:00:00.000Z',
  data: { 'patrimoine-accounts': '{"accounts":[{"id":"nouveau"}]}', 'patrimoine-settings': '{"theme":"light"}' }, ...over,
});
const asFile = text => ({ text: async () => text });

function make({ storage = fakeStorage({ 'patrimoine-accounts': '{"accounts":[{"id":"ancien"}]}', 'patrimoine-settings': '{"theme":"dark","fmpApiKey":"SECRET","lockHash":"h"}' }),
  S: s0 = {}, navigatorOverrides = {}, windowOverrides = {}, readerFails = false, extra = {}, busy = null } = {}) {
  const S = { isDemo: false, screen: 'settings', ...s0 };
  const els = {};
  const mk = () => ({ textContent: '', innerHTML: '', value: 'x', dataset: {}, classList: classList(), handlers: {}, addEventListener(t, f) { this.handlers[t] = f; } });
  const byId = id => (els[id] ??= mk());
  const anchor = { click: vi.fn() };
  const document = {
    getElementById: byId, createElement: vi.fn(() => anchor),
    body: { appendChild: vi.fn(), removeChild: vi.fn() },
    documentElement: { classList: classList() },
    querySelector: vi.fn(() => busy),
  };
  const hold = {};
  const location = { reload: vi.fn() };
  const fns = {
    toast: vi.fn(), renderScreen: vi.fn(), registerModal: vi.fn(),
    openConfirm: vi.fn((msg, cb, label) => { hold.msg = msg; hold.confirm = cb; hold.label = label; }),
  };
  const m = loadClassic('js/features/backup.ts', {
    globals: { S, APP_VERSION: '1.11.200', localStorage: storage, document, location, navigator: { ...navigatorOverrides }, window: { ...windowOverrides },
      FileReader: makeFileReader(readerFails), ...fns, ...extra },
    exports: ['saveBackupFile', 'backupTo', 'restoreBackupFromFile', 'backupFileName', 'maybeRemindBackup', 'openBackupReminder', 'closeBackupReminder',
      'runBackup', 'closeBackupSheet', 'lastBackupAt', 'markBackup'],
  });
  return { S, storage, els, document, anchor, hold, location, ...fns, ...m };
}
const abort = () => Object.assign(new Error('annulé'), { name: 'AbortError' });
const readBlob = async blob => blob.text();

it('exportez le mouvement encore en mémoire après un refus du stockage', async () => {
  const storage = fakeStorage({ 'patrimoine-accounts': '{"accounts":[]}', 'patrimoine-immo-real': '[]' });
  let file;
  const t = make({ storage, navigatorOverrides: { share: async data => { [file] = data.files; } },
    extra: { STORE_ACCOUNTS: 'patrimoine-accounts', activeAccountsRecord: () => api.activeAccountsRecord() } });
  const api = loadClassic('js/core/storage.ts', {
    globals: { S: t.S, localStorage: storage, toast: t.toast }, exports: ['saveAccounts', 'activeAccountsRecord'],
  });
  t.S.accounts = [{ id: 'a', cashflows: [{ id: 'virement', amount: 25 }] }];
  storage.setItem.mockImplementationOnce(() => { throw new Error('quota'); });
  expect(api.saveAccounts()).toBe(false);
  t.runBackup();
  expect(t.els['bk-age'].textContent).toContain('secours');
  storage.setItem.mockImplementationOnce(() => { throw new Error('quota'); }); // date de sauvegarde
  expect(await t.backupTo('share')).toBe(true);
  const { data } = JSON.parse(await file.text());
  expect(JSON.parse(data['patrimoine-accounts']).accounts).toEqual(t.S.accounts);
  expect(data['patrimoine-immo-real']).toBe('[]');
  expect(storage.getItem('patrimoine-accounts')).toBe('{"accounts":[]}');
  expect(t.S.accountsSavePending).toBe(true);
  expect(api.saveAccounts()).toBe(true);
  expect(t.S.accountsSavePending).toBe(false);
});

afterEach(() => { vi.useRealTimers(); });

// ═══════════════════════════════════════════════
describe('backupFileName', () => {
  it('date locale AAAA-MM-JJ, extension .json par défaut ou .txt (partagez)', () => {
    const t = make();
    expect(t.backupFileName(NOW)).toBe('patrimoine-sauvegarde-2026-11-25.json');
    expect(t.backupFileName(NOW, 'txt')).toBe('patrimoine-sauvegarde-2026-11-25.txt');
  });
});

describe('saveBackupFile : destination « partager »', () => {
  it('envoyez un fichier .txt (Chrome refuse .json) au contenu identique, true', async () => {
    let sent;
    const t = make({ navigatorOverrides: { share: vi.fn(async d => { sent = d; }) } });
    expect(await t.saveBackupFile('{"a":1}', NOW, 'share')).toBe(true);
    expect(sent.files).toHaveLength(1);
    expect(sent.files[0].name).toBe('patrimoine-sauvegarde-2026-11-25.txt');
    expect(sent.files[0].type).toBe('text/plain');
    expect(await sent.files[0].text()).toBe('{"a":1}');
  });
  it('menu de partage fermé par l\'utilisateur (AbortError) : false, pas d\'erreur', async () => {
    const t = make({ navigatorOverrides: { share: async () => { throw abort(); } } });
    expect(await t.saveBackupFile('{}', NOW, 'share')).toBe(false);
  });
  it('toute autre erreur est remontée à l\'appelant', async () => {
    const t = make({ navigatorOverrides: { share: async () => { throw new Error('quota'); } } });
    await expect(t.saveBackupFile('{}', NOW, 'share')).rejects.toThrow('quota');
  });
});

describe('saveBackupFile : destination « dossier »', () => {
  it('« Enregistrer sous » : nom proposé en .json, contenu écrit puis fichier fermé', async () => {
    const written = [];
    const writable = { write: vi.fn(async b => { written.push(await readBlob(b)); }), close: vi.fn(async () => {}) };
    const showSaveFilePicker = vi.fn(async () => ({ createWritable: async () => writable }));
    const t = make({ windowOverrides: { showSaveFilePicker } });
    expect(await t.saveBackupFile('{"a":2}', NOW, 'folder')).toBe(true);
    expect(showSaveFilePicker.mock.calls[0][0]).toMatchObject({ suggestedName: 'patrimoine-sauvegarde-2026-11-25.json', id: 'patrimoine-sauvegarde' });
    expect(written).toEqual(['{"a":2}']);
    expect(writable.close).toHaveBeenCalledTimes(1);
  });
  it('sélecteur annulé : false ; erreur d\'écriture : remontée', async () => {
    expect(await make({ windowOverrides: { showSaveFilePicker: async () => { throw abort(); } } }).saveBackupFile('{}', NOW, 'folder')).toBe(false);
    const t = make({ windowOverrides: { showSaveFilePicker: async () => ({ createWritable: async () => { throw new Error('disque plein'); } }) } });
    await expect(t.saveBackupFile('{}', NOW, 'folder')).rejects.toThrow('disque plein');
  });
});

describe('saveBackupFile : destination « télécharger »', () => {
  it('lien temporaire cliqué puis retiré, avec le bon nom de fichier', async () => {
    const t = make();
    expect(await t.saveBackupFile('{}', NOW, 'download')).toBe(true);
    expect(t.document.createElement).toHaveBeenCalledWith('a');
    expect(t.anchor.download).toBe('patrimoine-sauvegarde-2026-11-25.json');
    expect(t.anchor.href).toMatch(/^blob:/);
    expect(t.anchor.click).toHaveBeenCalledTimes(1);
    expect(t.document.body.appendChild).toHaveBeenCalledWith(t.anchor);
    expect(t.document.body.removeChild).toHaveBeenCalledWith(t.anchor);
  });
});

// ═══════════════════════════════════════════════
describe('backupTo : sauvegarde complète', () => {
  it('enregistrez, fermez la fenêtre, mémorise la date, affichez « enregistrée » et rafraîchit les Réglages', async () => {
    vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(NOW);
    const t = make({ windowOverrides: { showSaveFilePicker: async () => ({ createWritable: async () => ({ write: async () => {}, close: async () => {} }) }) } });
    t.els['bk-sheet'] = { classList: classList() }; t.els['bk-sheet'].classList.add('show');
    expect(await t.backupTo('folder')).toBe(true);
    expect(t.lastBackupAt(t.storage)).toBe(NOW);
    expect(t.toast).toHaveBeenCalledWith('Sauvegarde enregistrée ✓');
    expect(t.renderScreen).toHaveBeenCalledWith('settings');
  });

  it('partagez : message « envoyée » ; le fichier contient les données mais jamais les secrets de l\'appareil', async () => {
    let file;
    const t = make({ navigatorOverrides: { share: async d => { file = d.files[0]; } } });
    expect(await t.backupTo('share')).toBe(true);
    expect(t.toast).toHaveBeenCalledWith('Sauvegarde envoyée ✓');
    const text = await file.text();
    const b = JSON.parse(text);
    expect(b).toMatchObject({ app: 'mon-patrimoine', format: 2, appVersion: '1.11.200' });
    expect(b.data['patrimoine-accounts']).toBe('{"accounts":[{"id":"ancien"}]}');
    expect(text).not.toContain('SECRET');
    expect(text).not.toContain('lockHash');
  });

  it('hors écran Réglages : pas de re-rendu', async () => {
    const t = make({ S: { screen: 'dashboard' }, navigatorOverrides: { share: async () => {} } });
    await t.backupTo('share');
    expect(t.renderScreen).not.toHaveBeenCalled();
  });

  it('annulée par l\'utilisateur : « Sauvegarde annulée », false, la date n\'est PAS mise à jour', async () => {
    const t = make({ navigatorOverrides: { share: async () => { throw abort(); } } });
    expect(await t.backupTo('share')).toBe(false);
    expect(t.toast).toHaveBeenCalledWith('Sauvegarde annulée');
    expect(t.lastBackupAt(t.storage)).toBeNull();
  });

  it('échec d\'enregistrement : message avec la cause et la piste « Télécharger », date non mise à jour', async () => {
    const t = make({ navigatorOverrides: { share: async () => { throw new Error('quota dépassé'); } } });
    expect(await t.backupTo('share')).toBe(false);
    expect(t.toast).toHaveBeenCalledWith('Enregistrement impossible : quota dépassé. Essayez « Télécharger ».');
    expect(t.lastBackupAt(t.storage)).toBeNull();
    expect(t.renderScreen).not.toHaveBeenCalled();
  });
});

// ═══════════════════════════════════════════════
describe('restoreBackupFromFile : restauration depuis un fichier', () => {
  it('aucun fichier choisi : rien ne se passe', () => {
    const t = make();
    t.restoreBackupFromFile(undefined);
    expect(t.openConfirm).not.toHaveBeenCalled();
    expect(t.toast).not.toHaveBeenCalled();
  });

  it('fichier valide : demandez confirmation (avec la date de la sauvegarde) AVANT de toucher aux données', async () => {
    const t = make();
    t.restoreBackupFromFile(asFile(goodFile()));
    await vi.waitFor(() => expect(t.openConfirm).toHaveBeenCalled());
    expect(t.hold.msg).toContain('20/11/2026');
    expect(t.hold.msg).toContain('Remplacer toutes les données');
    expect(t.hold.label).toBe('Restaurer');
    expect(t.storage.getItem('patrimoine-accounts')).toBe('{"accounts":[{"id":"ancien"}]}');   // rien de remplacé sans confirmation
  });

  it('confirmation : données remplacées, secrets de l\'appareil conservés, puis rechargement après 700 ms', async () => {
    const t = make();
    t.restoreBackupFromFile(asFile(goodFile()));
    await vi.waitFor(() => expect(t.hold.confirm).toBeTypeOf('function'));
    vi.useFakeTimers();
    t.hold.confirm();
    expect(t.storage.getItem('patrimoine-accounts')).toBe('{"accounts":[{"id":"nouveau"}]}');
    expect(JSON.parse(t.storage.getItem('patrimoine-settings'))).toMatchObject({ theme: 'light', fmpApiKey: 'SECRET', lockHash: 'h' });
    expect(t.toast).toHaveBeenCalledWith('Sauvegarde restaurée ✓ — rechargement…');
    expect(t.location.reload).not.toHaveBeenCalled();
    vi.advanceTimersByTime(700);
    expect(t.location.reload).toHaveBeenCalledTimes(1);
  });

  it('refus de la confirmation (jamais rappelée) : aucune donnée modifiée', async () => {
    const t = make();
    t.restoreBackupFromFile(asFile(goodFile()));
    await vi.waitFor(() => expect(t.openConfirm).toHaveBeenCalled());
    expect(t.hold.msg).toContain('Mode démo : 1 compte.');
    expect(t.storage.dump()['patrimoine-accounts']).toContain('ancien');
    expect(t.location.reload).not.toHaveBeenCalled();
  });

  it('date d\'export absente : « date inconnue »', async () => {
    const t = make();
    t.restoreBackupFromFile(asFile(goodFile({ exportedAt: undefined })));
    await vi.waitFor(() => expect(t.openConfirm).toHaveBeenCalled());
    expect(t.hold.msg).toContain('date inconnue');
  });

  it.each([
    ['pas du json', 'Fichier illisible'],
    [goodFile({ data: { 'patrimoine-accounts-real': '[null]' } }), 'patrimoine-accounts-real'],
    [goodFile({ data: { 'patrimoine-accounts': '{"accounts":[],"isDemo":"true"}' } }), 'patrimoine-accounts'],
    ['{"foo":1}', 'pas une sauvegarde de Mon patrimoine'],
    [JSON.stringify({ app: 'mon-patrimoine', format: 9, data: { 'patrimoine-x': '1' } }), 'plus récente'],
  ])('fichier inutilisable (%#) : message clair, aucune confirmation, données intactes', async (content, message) => {
    const t = make();
    t.restoreBackupFromFile(asFile(content));
    await vi.waitFor(() => expect(t.toast).toHaveBeenCalled());
    expect(t.toast.mock.calls[0][0]).toContain(message);
    expect(t.openConfirm).not.toHaveBeenCalled();
    expect(t.storage.getItem('patrimoine-accounts')).toContain('ancien');
  });

  it('erreur de lecture du fichier : « Fichier illisible »', async () => {
    const t = make({ readerFails: true });
    t.restoreBackupFromFile(asFile('x'));
    await vi.waitFor(() => expect(t.toast).toHaveBeenCalledWith('Fichier illisible'));
  });

  it('échec pendant l\'écriture : message « Restauration impossible », pas de rechargement', async () => {
    const t = make();
    t.restoreBackupFromFile(asFile(goodFile()));
    await vi.waitFor(() => expect(t.hold.confirm).toBeTypeOf('function'));
    const before = t.storage.dump();
    t.storage.setItem.mockImplementation(() => { throw new Error('quota'); });
    vi.useFakeTimers();
    t.hold.confirm();
    expect(t.storage.dump()).toEqual(before);
    expect(t.toast).toHaveBeenCalledWith('Restauration impossible : quota');
    vi.advanceTimersByTime(2000);
    expect(t.location.reload).not.toHaveBeenCalled();
  });

  it('les clés exclues (caches) d\'un fichier trafiqué ne remplacent pas celles de l\'appareil', async () => {
    const storage = fakeStorage({ 'patrimoine-prices': '{"prices":{"MC":1}}', 'patrimoine-accounts': '{}' });
    const t = make({ storage });
    t.restoreBackupFromFile(asFile(goodFile({ data: { 'patrimoine-accounts': '{"accounts":[]}', 'patrimoine-prices': '{"prices":{"MC":999}}' } })));
    await vi.waitFor(() => expect(t.hold.confirm).toBeTypeOf('function'));
    vi.useFakeTimers();
    t.hold.confirm();
    expect(storage.getItem('patrimoine-prices')).toBe('{"prices":{"MC":1}}');
  });

  it('nettoie les clés des comptes liés orphelines : ne garde que les ids restaurés (formats tableau et objet, 3 emplacements)', async () => {
    const linkedKeysPrune = vi.fn();
    const t = make({ extra: { linkedKeysPrune } });
    t.restoreBackupFromFile(asFile(goodFile({ data: {
      'patrimoine-accounts': '{"accounts":[{"id":"a1"},{"id":"a2"}]}',
      'patrimoine-accounts-demo': '[{"id":"d1"}]',
      'patrimoine-accounts-real': '{}',
    } })));
    await vi.waitFor(() => expect(t.hold.confirm).toBeTypeOf('function'));
    expect(t.hold.msg).toContain('Mode réel : 0 compte. Mode démo : 2 comptes.');
    vi.useFakeTimers();
    t.hold.confirm();
    expect(linkedKeysPrune).toHaveBeenCalledTimes(1);
    expect(linkedKeysPrune.mock.calls[0][0].sort()).toEqual(['a1', 'a2', 'd1']);
    expect(linkedKeysPrune.mock.calls[0][1]).toBe(t.storage);
  });

  it.each([
    [{ 'patrimoine-accounts': '{"accounts":[{},{}],"isDemo":true}', 'patrimoine-accounts-real': '[]' }, 0, 2],
    [{ 'patrimoine-accounts-real': '[{}]', 'patrimoine-accounts-demo': '[{},{}]' }, 1, 2],
    [{ 'patrimoine-data': '{"theme":"dark"}', 'patrimoine-accounts-demo': '[{},{}]' }, 0, 2],
    [{ 'patrimoine-accounts': '[{}]' }, 1, 0],
    [{ 'patrimoine-data': '{"accounts":[{}]}' }, 0, 1],
    [{ 'patrimoine-accounts': '{"accounts":[],"isDemo":false}', 'patrimoine-data': '{"accounts":[{},{}],"isDemo":true}', 'patrimoine-accounts-real': '[{}]' }, 0, 0],
  ])('compte chaque mode une fois, même pour les anciens fichiers (%#)', async (data, real, demo) => {
    const t = make();
    t.restoreBackupFromFile(asFile(goodFile({ data })));
    await vi.waitFor(() => expect(t.openConfirm).toHaveBeenCalled());
    expect(t.hold.msg).toContain(`Mode réel : ${real} compte`);
    expect(t.hold.msg).toContain(`Mode démo : ${demo} compte`);
  });

  it('un nettoyage qui échoue ne fait pas échouer la restauration', async () => {
    const t = make({ extra: { linkedKeysPrune: () => { throw new Error('boom'); } } });
    t.restoreBackupFromFile(asFile(goodFile()));
    await vi.waitFor(() => expect(t.hold.confirm).toBeTypeOf('function'));
    vi.useFakeTimers();
    t.hold.confirm();
    expect(t.toast).toHaveBeenCalledWith('Sauvegarde restaurée ✓ — rechargement…');
  });
});

// ═══════════════════════════════════════════════
describe('rappel de sauvegarde à l\'ouverture', () => {
  it('jamais sauvegardé : message dédié, fenêtre affichée', () => {
    const t = make();
    t.maybeRemindBackup();
    expect(t.els['backup-remind-msg'].textContent).toContain('encore jamais sauvegardé');
    expect(t.els['backup-remind-sheet'].classList.contains('show')).toBe(true);
    expect(t.els['backup-remind-bg'].classList.contains('show')).toBe(true);
  });
  it('dernière sauvegarde ancienne : le nombre de jours est indiqué', () => {
    vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(NOW);
    const t = make();
    t.markBackup(t.storage, NOW - 13 * 86400000);
    t.maybeRemindBackup();
    expect(t.els['backup-remind-msg'].textContent).toContain('date de 13 jours');
  });
  it('sauvegarde récente (≤ 10 jours) ou mode démo : aucun rappel', () => {
    vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(NOW);
    const a = make();
    a.markBackup(a.storage, NOW - 2 * 86400000);
    a.maybeRemindBackup();
    expect(a.els['backup-remind-sheet']).toBeUndefined();
    const b = make({ S: { isDemo: true } });
    b.maybeRemindBackup();
    expect(b.els['backup-remind-sheet']).toBeUndefined();
  });
  it('attend la fin d\'une autre fenêtre (verrou, feuille, tiroir), par essais toutes les 1,5 s, puis s\'affiche', () => {
    vi.useFakeTimers();
    const t = make({ busy: {} });
    t.maybeRemindBackup();
    expect(t.els['backup-remind-sheet']).toBeUndefined();
    vi.advanceTimersByTime(1500 * 3);
    expect(t.els['backup-remind-sheet']).toBeUndefined();
    t.document.querySelector.mockReturnValue(null);   // la fenêtre précédente est fermée
    vi.advanceTimersByTime(1500);
    expect(t.els['backup-remind-sheet'].classList.contains('show')).toBe(true);
  });
  it('appli verrouillée : on attend aussi', () => {
    vi.useFakeTimers();
    const t = make();
    t.document.documentElement.classList.add('locked');
    t.maybeRemindBackup();
    expect(t.els['backup-remind-sheet']).toBeUndefined();
  });
  it('abandonnez après 40 essais (une fenêtre bloquée indéfiniment ne crée pas une boucle sans fin)', () => {
    vi.useFakeTimers();
    const t = make({ busy: {} });
    t.maybeRemindBackup();
    vi.advanceTimersByTime(1500 * 100);
    expect(t.document.querySelector.mock.calls.length).toBe(41);   // 1 appel initial + 40 relances
    expect(t.els['backup-remind-sheet']).toBeUndefined();
  });
});

describe('fenêtre « Sauvegarder mes données » et câblage des boutons', () => {
  it('runBackup liste les destinations de l\'appareil, affichez l\'ancienneté et ouvrez la fenêtre', () => {
    const t = make();
    t.runBackup();
    expect(t.els['bk-list'].innerHTML).toContain('data-target="download"');
    expect(t.els['bk-age'].textContent).toBe('Jamais sauvegardé sur cet appareil');
    expect(t.els['bk-sheet'].classList.contains('show')).toBe(true);
    t.closeBackupSheet();
    expect(t.els['bk-sheet'].classList.contains('show')).toBe(false);
    expect(t.els['bk-bg'].classList.contains('show')).toBe(false);
  });
  it('un toucher sur une destination lance la sauvegarde vers elle ; un toucher ailleurs ne fait rien', async () => {
    const download = vi.spyOn(URL, 'createObjectURL');
    const t = make();
    t.els['bk-list'].handlers.click({ target: { closest: () => null } });
    expect(t.anchor.click).not.toHaveBeenCalled();
    t.els['bk-list'].handlers.click({ target: { closest: () => ({ dataset: { target: 'download' } }) } });
    await vi.waitFor(() => expect(t.anchor.click).toHaveBeenCalledTimes(1));
    download.mockRestore();
  });
  it('le choix d\'un fichier lance la restauration puis vide le champ (pour pouvoir rechoisir le même fichier)', async () => {
    const t = make();
    const input = { files: [asFile(goodFile())], value: 'C:\\fakepath\\f.json' };
    t.els['backup-file'].handlers.change({ target: input });
    expect(input.value).toBe('');
    await vi.waitFor(() => expect(t.openConfirm).toHaveBeenCalled());
  });
  it('« Plus tard » ferme le rappel ; « Sauvegarder » le ferme et ouvrez la fenêtre de sauvegarde', () => {
    const t = make();
    t.openBackupReminder();
    t.els['backup-remind-later'].handlers.click();
    expect(t.els['backup-remind-sheet'].classList.contains('show')).toBe(false);
    t.openBackupReminder();
    t.els['backup-remind-ok'].handlers.click();
    expect(t.els['backup-remind-sheet'].classList.contains('show')).toBe(false);
    expect(t.els['bk-sheet'].classList.contains('show')).toBe(true);
  });
  it('les deux fenêtres sont enregistrées pour Échap / retour Android', () => {
    const t = make();
    const ids = t.registerModal.mock.calls.map(c => c[0]);
    expect(ids).toEqual(expect.arrayContaining(['backup-remind-sheet', 'bk-sheet']));
  });
});
