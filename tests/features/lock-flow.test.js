import { describe, it, expect, afterEach, vi } from 'vitest';
import { webcrypto } from 'node:crypto';
import { loadClassic } from '../helpers/load-classic.js';

// Verrou d'accès (js/features/lock.ts) : parcours complets de la machine à états du code PIN, anti-force brute persistant,
// biométrie, secours « code oublié », re-verrouillage. Les fonctions pures (_lockPenalty, _pinHash…) sont dans lock.test.js.
// Le DOM est simulé : on observe ce que voit l'utilisateur (titre, message d'erreur, points saisis, classes de l'overlay).

const GOOD = '123456';
const SALT = 'ab'.repeat(16);

function classList() {
  const set = new Set();
  return {
    add: c => set.add(c), remove: c => set.delete(c), contains: c => set.has(c),
    toggle: (c, force) => { (force === undefined ? !set.has(c) : force) ? set.add(c) : set.delete(c); },
  };
}

function make({ S: init = {}, bioOk = false, credentials = {}, secure = true, publicKeyCredential } = {}) {
  const S = { lockEnabled: false, lockHash: '', lockSalt: '', lockBio: false, lockBioId: '', lockDelay: 60, lockFails: 0, lockUntil: 0, ...init };
  const els = {}, docHandlers = {};
  const el = () => ({ textContent: '', innerHTML: '', dataset: {}, classList: classList(), handlers: {}, addEventListener(t, f) { this.handlers[t] = f; } });
  const byId = id => (els[id] ??= el());
  const document = {
    hidden: false, documentElement: { classList: classList() },
    getElementById: byId, querySelectorAll: () => [], addEventListener: (t, f) => { docHandlers[t] = f; },
  };
  const navigator = { credentials: { create: vi.fn(), get: vi.fn(), ...credentials } };
  const location = { hostname: 'patrimoine.test' };
  const hold = {};
  const fns = { saveSettings: vi.fn(), toast: vi.fn(), haptic: vi.fn(), renderScreen: vi.fn(), openConfirm: vi.fn((_m, cb) => { hold.confirmP = cb(); }), registerModal: vi.fn() };
  const m = loadClassic('js/features/lock.ts', {
    globals: { S, document, navigator, location, window: { crypto: webcrypto, isSecureContext: secure, PublicKeyCredential: publicKeyCredential }, PublicKeyCredential: publicKeyCredential, ...fns },
    exports: ['cryptoOk', 'lockArmed', 'isLocked', 'lockApp', 'unlockApp', '_lockKey', '_pinHash', 'lockEnable', 'lockChange', 'lockDisable',
      'lockResetCode', 'bioAvailable', 'bioRegister', 'bioVerify', 'showNewCode', 'closeNewCode', '_b64u',
      'setBioOk: v => { _bioOk = v; }', 'state: () => _lockState', 'setPending: f => { _lockPending = f; }'],
  });
  m.setBioOk(bioOk);
  const t = {
    hold, S, els, docHandlers, document, navigator, ...fns, ...m,
    // _lockKey('bio') lance la biométrie sans l'attendre : on laisse la promesse se résoudre
    settle: () => new Promise(r => setTimeout(r, 15)),
    type: async (digits) => { for (const d of String(digits)) await m._lockKey(d); },
    err: () => byId('lock-err').textContent,
    title: () => byId('lock-title').textContent,
    dots: () => (byId('lock-dots').innerHTML.match(/lock-dot on/g) || []).length,
    overlayLocked: () => document.documentElement.classList.contains('locked'),
    pad: () => byId('lock-pad').classList.contains('busy'),
  };
  return t;
}
// Verrou déjà configuré avec le code GOOD
async function armed(opts = {}) {
  const t = make(opts);
  t.S.lockSalt = SALT; t.S.lockHash = await t._pinHash(GOOD, SALT); t.S.lockEnabled = true;
  return t;
}

afterEach(() => { vi.useRealTimers(); });

// ═══════════════════════════════════════════════
describe('état du verrou', () => {
  it('lockArmed : actif seulement si activé ET code + sel présents', async () => {
    const t = await armed();
    expect(t.lockArmed()).toBe(true);
    t.S.lockEnabled = false; expect(t.lockArmed()).toBe(false);
    t.S.lockEnabled = true; t.S.lockHash = ''; expect(t.lockArmed()).toBe(false);
    t.S.lockHash = 'x'; t.S.lockSalt = ''; expect(t.lockArmed()).toBe(false);
  });
  it('cryptoOk : exige crypto.subtle ET un contexte sécurisé (https / localhost)', () => {
    expect(make().cryptoOk()).toBe(true);
    expect(make({ secure: false }).cryptoOk()).toBe(false);
  });
  it('lockApp : sans verrou configuré, ne verrouillez rien ; déjà verrouillé, ne se relance pas', async () => {
    const t = make();
    t.lockApp();
    expect(t.isLocked()).toBe(false);
    expect(t.overlayLocked()).toBe(false);
    const a = await armed();
    a.lockApp(); a.lockApp();
    expect(a.isLocked()).toBe(true);
  });
});

describe('déverrouillage par code', () => {
  it('lockApp affiche le verrou d\'ouverture, sans bouton Annuler (on ne peut pas y échapper)', async () => {
    const t = await armed();
    t.lockApp();
    expect(t.overlayLocked()).toBe(true);
    expect(t.title()).toBe('Mon patrimoine');
    expect(t.els['lock-cancel'].classList.contains('off')).toBe(true);
  });

  it('le bon code déverrouille, remet les compteurs à zéro et l\'enregistre', async () => {
    const t = await armed({ S: { lockFails: 3, lockUntil: 0 } });
    t.lockApp();
    await t.type(GOOD);
    expect(t.isLocked()).toBe(false);
    expect(t.overlayLocked()).toBe(false);
    expect(t.S.lockFails).toBe(0);
    expect(t.S.lockUntil).toBe(0);
    expect(t.saveSettings).toHaveBeenCalled();
  });

  it('une action différée jusqu\'au déverrouillage (changelog…) est lancée après 400 ms, une seule fois', async () => {
    vi.useFakeTimers();
    const t = await armed();
    const pending = vi.fn();
    t.setPending(pending);
    t.lockApp();
    await t.type(GOOD);
    expect(pending).not.toHaveBeenCalled();
    vi.advanceTimersByTime(400);
    expect(pending).toHaveBeenCalledTimes(1);
    t.lockApp(); await t.type(GOOD); vi.advanceTimersByTime(1000);
    expect(pending).toHaveBeenCalledTimes(1);
  });

  it('un mauvais code reste verrouillé, vide la saisie, compte l\'échec et le persiste', async () => {
    const t = await armed();
    t.lockApp();
    await t.type('000000');
    expect(t.isLocked()).toBe(true);
    expect(t.err()).toBe('Code incorrect');
    expect(t.dots()).toBe(0);
    expect(t.S.lockFails).toBe(1);
    expect(t.S.lockUntil).toBe(0);   // pas de pénalité sous 5 échecs
    expect(t.saveSettings).toHaveBeenCalled();
    expect(t.haptic).toHaveBeenCalledWith(40);
  });

  it('le compteur d\'échecs survit à un code juste puis repart de zéro', async () => {
    const t = await armed();
    t.lockApp();
    await t.type('111111'); await t.type('222222');
    expect(t.S.lockFails).toBe(2);
    await t.type(GOOD);
    expect(t.S.lockFails).toBe(0);
  });
});

describe('saisie au clavier de l\'overlay', () => {
  it('ne prend que des chiffres, « del » efface le dernier, jamais plus de 6 points', async () => {
    const t = await armed();
    t.lockApp();
    await t._lockKey('1'); await t._lockKey('x'); await t._lockKey('2'); await t._lockKey('');
    expect(t.dots()).toBe(2);
    await t._lockKey('del');
    expect(t.dots()).toBe(1);
    await t._lockKey('del'); await t._lockKey('del');
    expect(t.dots()).toBe(0);   // « del » à vide : sans effet
  });
  it('sans session de saisie ouverte, les touches sont ignorées', async () => {
    const t = await armed();
    await t._lockKey('1');
    expect(t.dots()).toBe(0);
  });
  it('clavier physique : chiffres, Retour arrière ; Échap n\'ferme PAS le verrou d\'ouverture', async () => {
    const t = await armed();
    t.lockApp();
    const kd = t.docHandlers.keydown;
    const ev = key => ({ key, preventDefault: vi.fn() });
    const e1 = ev('4'); kd(e1);
    expect(e1.preventDefault).toHaveBeenCalled();
    expect(t.dots()).toBe(1);
    kd(ev('Backspace'));
    expect(t.dots()).toBe(0);
    kd(ev('Escape'));
    expect(t.state()).not.toBeNull();
    expect(t.isLocked()).toBe(true);
  });
  it('le clavier physique est ignoré quand aucune saisie n\'est en cours', async () => {
    const t = await armed();
    const e = { key: '1', preventDefault: vi.fn() };
    t.docHandlers.keydown(e);
    expect(e.preventDefault).not.toHaveBeenCalled();
  });
  it('le pavé de l\'overlay transmet la touche cliquée', async () => {
    const t = await armed();
    t.lockApp();
    t.els['lock-pad'].handlers.click({ target: { closest: () => ({ dataset: { k: '7' } }) } });
    expect(t.dots()).toBe(1);
    t.els['lock-pad'].handlers.click({ target: { closest: () => null } });   // clic hors d'une touche
    expect(t.dots()).toBe(1);
  });
});

// ═══════════════════════════════════════════════
describe('anti-force brute', () => {
  it('au 5e échec : blocage de 30 s, enregistré, message avec compte à rebours, pavé neutralisé', async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 0, 1, 12));
    const t = await armed({ S: { lockFails: 4 } });
    t.lockApp();
    await t.type('000000');
    expect(t.S.lockFails).toBe(5);
    expect(t.S.lockUntil).toBe(Date.now() + 30_000);
    expect(t.err()).toBe('Trop d\'essais — réessayez dans 30 s');
    expect(t.pad()).toBe(true);
  });

  it('pendant le blocage, même le BON code est refusé', async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 0, 1, 12));
    const t = await armed({ S: { lockFails: 4 } });
    t.lockApp();
    await t.type('000000');
    await t.type(GOOD);
    expect(t.isLocked()).toBe(true);
    expect(t.S.lockFails).toBe(5);
    expect(t.dots()).toBe(0);
  });

  it('le compte à rebours s\'affiche seconde après seconde, puis le pavé se débloque', async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 0, 1, 12));
    const t = await armed({ S: { lockFails: 4 } });
    t.lockApp();
    await t.type('000000');
    vi.advanceTimersByTime(10_000);
    expect(t.err()).toBe('Trop d\'essais — réessayez dans 20 s');
    vi.advanceTimersByTime(21_000);
    expect(t.err()).toBe('');
    expect(t.pad()).toBe(false);
    await t.type(GOOD);
    expect(t.isLocked()).toBe(false);
    expect(t.S.lockUntil).toBe(0);
  });

  it('les paliers montent : 7 échecs → 60 s, 9 échecs → 300 s', async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 0, 1, 12));
    const a = await armed({ S: { lockFails: 6 } });
    a.lockApp(); await a.type('000000');
    expect(a.S.lockUntil - Date.now()).toBe(60_000);
    const b = await armed({ S: { lockFails: 8 } });
    b.lockApp(); await b.type('000000');
    expect(b.S.lockUntil - Date.now()).toBe(300_000);
  });

  it('le blocage est persistant : un rechargement de l\'appli ne le remet pas à zéro', async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 0, 1, 12));
    const t = await armed({ S: { lockFails: 5, lockUntil: Date.now() + 45_000 } });   // état relu depuis localStorage
    t.lockApp();
    expect(t.err()).toBe('Trop d\'essais — réessayez dans 45 s');
    await t.type(GOOD);
    expect(t.isLocked()).toBe(true);
  });
});

// ═══════════════════════════════════════════════
describe('définir un code (lockEnable)', () => {
  it('saisie puis confirmation identique : verrou activé, seul un dérivé salé est stocké', async () => {
    const t = make();
    const done = vi.fn();
    t.lockEnable(done);
    expect(t.title()).toBe('Nouveau code');
    expect(t.els['lock-cancel'].classList.contains('off')).toBe(false);   // on peut annuler hors verrou d'ouverture
    await t.type(GOOD);
    expect(t.title()).toBe('Nouveau code');
    expect(t.els['lock-sub'].textContent).toBe('Saisissez-le à nouveau');
    await t.type(GOOD);
    expect(t.S.lockEnabled).toBe(true);
    expect(t.S.lockSalt).toMatch(/^[0-9a-f]{32}$/);
    expect(t.S.lockHash).toMatch(/^[0-9a-f]{64}$/);
    expect(t.S.lockHash).toBe(await t._pinHash(GOOD, t.S.lockSalt));
    expect(JSON.stringify(t.S)).not.toContain(GOOD);   // le code lui-même n'est jamais conservé
    expect(t.saveSettings).toHaveBeenCalled();
    expect(t.toast).toHaveBeenCalledWith('Verrouillage activé ✓');
    expect(done).toHaveBeenCalledWith(true);
    expect(t.state()).toBeNull();
    expect(t.overlayLocked()).toBe(false);
  });

  it('deux sels différents pour deux activations successives (pas de sel constant)', async () => {
    const a = make(), b = make();
    for (const t of [a, b]) { t.lockEnable(); await t.type(GOOD); await t.type(GOOD); }
    expect(a.S.lockSalt).not.toBe(b.S.lockSalt);
    expect(a.S.lockHash).not.toBe(b.S.lockHash);
  });

  it('confirmation différente : message d\'erreur, retour à la saisie, rien d\'activé', async () => {
    const t = make();
    const done = vi.fn();
    t.lockEnable(done);
    await t.type(GOOD);
    await t.type('654321');
    expect(t.err()).toBe('Les codes ne correspondent pas');
    expect(t.els['lock-sub'].textContent).toBe('Choisissez un code à 6 chiffres');
    expect(t.S.lockEnabled).toBe(false);
    expect(t.S.lockHash).toBe('');
    expect(done).not.toHaveBeenCalled();
    // on peut recommencer
    await t.type(GOOD); await t.type(GOOD);
    expect(t.S.lockEnabled).toBe(true);
  });

  it('Annuler (bouton ou Échap) ferme sans rien activer et prévient avec false', async () => {
    const t = make();
    const done = vi.fn();
    t.lockEnable(done);
    await t.type('12');
    t.els['lock-cancel'].handlers.click();
    expect(done).toHaveBeenCalledWith(false);
    expect(t.S.lockEnabled).toBe(false);
    expect(t.toast).not.toHaveBeenCalled();

    const d2 = vi.fn();
    t.lockEnable(d2);
    t.docHandlers.keydown({ key: 'Escape', preventDefault() {} });
    expect(d2).toHaveBeenCalledWith(false);
  });

  it('Annuler est sans effet sur le verrou d\'ouverture', async () => {
    const t = await armed();
    t.lockApp();
    t.els['lock-cancel'].handlers.click();
    expect(t.isLocked()).toBe(true);
    expect(t.state()).not.toBeNull();
  });
});

describe('changer le code (lockChange)', () => {
  it('code actuel juste → nouveau code saisi deux fois → nouveau dérivé, ancien code invalide, compteurs remis à zéro', async () => {
    const t = await armed({ S: { lockFails: 2 } });
    const done = vi.fn();
    t.lockChange(done);
    expect(t.title()).toBe('Code actuel');
    await t.type(GOOD);
    expect(t.title()).toBe('Nouveau code');
    const oldHash = t.S.lockHash;
    await t.type('246810'.slice(0, 6)); await t.type('246810'.slice(0, 6));
    expect(t.S.lockHash).not.toBe(oldHash);
    expect(t.S.lockHash).toBe(await t._pinHash('246810', t.S.lockSalt));
    expect(t.S.lockHash).not.toBe(await t._pinHash(GOOD, t.S.lockSalt));
    expect(t.S.lockFails).toBe(0);
    expect(t.toast).toHaveBeenCalledWith('Code modifié ✓');
    expect(done).toHaveBeenCalledWith(true);
  });

  it('code actuel faux : on reste à l\'étape « code actuel », rien ne change', async () => {
    const t = await armed();
    const hash = t.S.lockHash;
    t.lockChange();
    await t.type('999999');
    expect(t.title()).toBe('Code actuel');
    expect(t.err()).toBe('Code incorrect');
    expect(t.S.lockHash).toBe(hash);
    expect(t.S.lockFails).toBe(1);
  });
});

describe('désactiver le verrou (lockDisable)', () => {
  it('code juste : verrou, empreinte, compteurs effacés et enregistrés', async () => {
    const t = await armed({ S: { lockBio: true, lockBioId: 'abc', lockFails: 2 } });
    const done = vi.fn();
    t.lockDisable(done);
    await t.type(GOOD);
    expect(t.S).toMatchObject({ lockEnabled: false, lockHash: '', lockSalt: '', lockBio: false, lockBioId: '', lockFails: 0, lockUntil: 0 });
    expect(t.saveSettings).toHaveBeenCalled();
    expect(t.toast).toHaveBeenCalledWith('Verrouillage désactivé');
    expect(done).toHaveBeenCalledWith(true);
    expect(t.lockArmed()).toBe(false);
  });
  it('code faux : le verrou reste en place', async () => {
    const t = await armed();
    const done = vi.fn();
    t.lockDisable(done);
    await t.type('000000');
    expect(t.S.lockEnabled).toBe(true);
    expect(t.S.lockHash).not.toBe('');
    expect(done).not.toHaveBeenCalled();
  });
  it('annulé : rien n\'est désactivé', async () => {
    const t = await armed();
    const done = vi.fn();
    t.lockDisable(done);
    t.els['lock-cancel'].handlers.click();
    expect(done).toHaveBeenCalledWith(false);
    expect(t.S.lockEnabled).toBe(true);
  });
});

// ═══════════════════════════════════════════════
describe('biométrie', () => {
  const bioS = { lockBio: true, lockBioId: 'AQID' };   // AQID = octets 1, 2, 3

  it('bioAvailable : faux sans WebAuthn ou hors contexte sécurisé, vrai avec capteur de plateforme, faux si l\'API lève', async () => {
    expect(await make().bioAvailable()).toBe(false);
    expect(await make({ publicKeyCredential: { isUserVerifyingPlatformAuthenticatorAvailable: async () => true }, secure: false }).bioAvailable()).toBe(false);
    expect(await make({ publicKeyCredential: { isUserVerifyingPlatformAuthenticatorAvailable: async () => true } }).bioAvailable()).toBe(true);
    expect(await make({ publicKeyCredential: { isUserVerifyingPlatformAuthenticatorAvailable: async () => false } }).bioAvailable()).toBe(false);
    expect(await make({ publicKeyCredential: { isUserVerifyingPlatformAuthenticatorAvailable: async () => { throw new Error('x'); } } }).bioAvailable()).toBe(false);
  });

  it('bioRegister : créez une clé de plateforme avec vérification utilisateur obligatoire et renvoie l\'id en base64url', async () => {
    const create = vi.fn(async () => ({ rawId: new Uint8Array([0xfb, 0xff, 0xfe]).buffer }));
    const t = make({ credentials: { create } });
    expect(await t.bioRegister()).toBe('-__-');
    const opts = create.mock.calls[0][0].publicKey;
    expect(opts.rp.id).toBe('patrimoine.test');
    expect(opts.authenticatorSelection).toMatchObject({ authenticatorAttachment: 'platform', userVerification: 'required' });
    expect(opts.challenge).toHaveLength(32);
  });
  it('bioRegister : lève si le navigateur ne renvoie aucun credential', async () => {
    await expect(make({ credentials: { create: async () => null } }).bioRegister()).rejects.toThrow('no-credential');
  });

  it('bioVerify : faux sans clé enregistrée ; sinon vrai ssi une assertion est rendue, avec la bonne clé autorisée', async () => {
    const get = vi.fn(async () => ({}));
    expect(await make({ credentials: { get } }).bioVerify()).toBe(false);
    expect(get).not.toHaveBeenCalled();
    const t = make({ S: bioS, credentials: { get } });
    expect(await t.bioVerify()).toBe(true);
    const o = get.mock.calls[0][0].publicKey;
    expect([...o.allowCredentials[0].id]).toEqual([1, 2, 3]);
    expect(o).toMatchObject({ rpId: 'patrimoine.test', userVerification: 'required' });
    expect(await make({ S: bioS, credentials: { get: async () => null } }).bioVerify()).toBe(false);
  });

  it('l\'empreinte déverrouille (bouton « bio »)', async () => {
    const t = await armed({ S: bioS, bioOk: true, credentials: { get: async () => ({}) } });
    t.lockApp();
    await t._lockKey('bio'); await t.settle();
    expect(t.isLocked()).toBe(false);
    expect(t.overlayLocked()).toBe(false);
  });

  it('au verrouillage, l\'empreinte est proposée automatiquement après 400 ms', async () => {
    vi.useFakeTimers();
    const get = vi.fn(async () => ({}));
    const t = await armed({ S: bioS, bioOk: true, credentials: { get } });
    t.lockApp();
    expect(get).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(400);
    expect(get).toHaveBeenCalledTimes(1);
    expect(t.isLocked()).toBe(false);
  });

  it('le bouton empreinte n\'apparaît que si capteur + empreinte enregistrée (et jamais hors verrou d\'ouverture)', async () => {
    const a = await armed({ S: bioS, bioOk: true });
    a.lockApp();
    expect(a.els['lock-bio'].classList.contains('off')).toBe(false);
    const b = await armed({ S: bioS, bioOk: false });
    b.lockApp();
    expect(b.els['lock-bio'].classList.contains('off')).toBe(true);
    const c = await armed({ S: bioS, bioOk: true });
    c.lockChange();
    expect(c.els['lock-bio'].classList.contains('off')).toBe(true);
  });

  it('empreinte non reconnue → message ; abandon volontaire → silence ; autre erreur → « Biométrie indisponible »', async () => {
    const refused = await armed({ S: bioS, bioOk: true, credentials: { get: async () => null } });
    refused.lockApp(); await refused._lockKey('bio'); await refused.settle();
    expect(refused.err()).toBe('Empreinte non reconnue');
    expect(refused.isLocked()).toBe(true);

    for (const name of ['NotAllowedError', 'AbortError']) {
      const t = await armed({ S: bioS, bioOk: true, credentials: { get: async () => { throw Object.assign(new Error('x'), { name }); } } });
      t.lockApp(); await t._lockKey('bio'); await t.settle();
      expect(t.err()).toBe('');
      expect(t.isLocked()).toBe(true);
    }
    const broken = await armed({ S: bioS, bioOk: true, credentials: { get: async () => { throw Object.assign(new Error('x'), { name: 'SecurityError' }); } } });
    broken.lockApp(); await broken._lockKey('bio'); await broken.settle();
    expect(broken.err()).toBe('Biométrie indisponible');
  });

  it('l\'empreinte ne contourne pas le blocage anti-force brute', async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 0, 1, 12));
    const get = vi.fn(async () => ({}));
    const t = await armed({ S: { ...bioS, lockFails: 5, lockUntil: Date.now() + 30_000 }, bioOk: true, credentials: { get } });
    t.lockApp();
    await t._lockKey('bio');
    await vi.advanceTimersByTimeAsync(500);
    expect(get).not.toHaveBeenCalled();
    expect(t.isLocked()).toBe(true);
  });

  it('l\'empreinte n\'est pas utilisable pendant les saisies des Réglages (changement de code)', async () => {
    const get = vi.fn(async () => ({}));
    const t = await armed({ S: bioS, bioOk: true, credentials: { get } });
    t.lockChange();
    await t._lockKey('bio'); await t.settle();
    expect(get).not.toHaveBeenCalled();
  });
});

// ═══════════════════════════════════════════════
describe('secours « code oublié » (lockResetCode)', () => {
  const bioS = { lockBio: true, lockBioId: 'AQID' };

  it('exige un verrou configuré et l\'appli déverrouillée', async () => {
    const t = make({ bioOk: true, S: bioS });
    await t.lockResetCode(); await t.hold.confirmP;
    expect(t.openConfirm).not.toHaveBeenCalled();
    const a = await armed({ S: bioS, bioOk: true });
    a.lockApp();
    await a.lockResetCode(); await a.hold.confirmP;
    expect(a.openConfirm).not.toHaveBeenCalled();
  });

  it('exige la biométrie activée : sinon message explicite, aucun changement', async () => {
    const t = await armed();
    const hash = t.S.lockHash;
    await t.lockResetCode(); await t.hold.confirmP;
    expect(t.toast).toHaveBeenCalledWith('Activez la biométrie pour pouvoir réinitialiser');
    expect(t.openConfirm).not.toHaveBeenCalled();
    expect(t.S.lockHash).toBe(hash);
  });

  it('empreinte validée : nouveau code aléatoire affiché UNE fois, seul son dérivé est conservé, pénalité levée', async () => {
    const t = await armed({ S: { ...bioS, lockFails: 6, lockUntil: Date.now() + 99_000 }, bioOk: true, credentials: { get: async () => ({}) } });
    const oldHash = t.S.lockHash, oldSalt = t.S.lockSalt;
    const done = vi.fn();
    await t.lockResetCode(done); await t.hold.confirmP;
    const shown = t.els['newcode-digits'].textContent;
    expect(shown).toMatch(/^\d{6}$/);
    expect(t.els['newcode-sheet'].classList.contains('show')).toBe(true);
    expect(t.S.lockSalt).not.toBe(oldSalt);
    expect(t.S.lockHash).not.toBe(oldHash);
    expect(t.S.lockHash).toBe(await t._pinHash(shown, t.S.lockSalt));
    expect(JSON.stringify(t.S)).not.toContain(shown);
    expect(t.S.lockFails).toBe(0);
    expect(t.S.lockUntil).toBe(0);
    expect(t.saveSettings).toHaveBeenCalled();
    expect(done).toHaveBeenCalled();
    // fermer efface le code de l'écran
    t.closeNewCode();
    expect(t.els['newcode-digits'].textContent).toBe('');
    expect(t.els['newcode-sheet'].classList.contains('show')).toBe(false);
  });

  it('empreinte refusée : « Biométrie non reconnue », ancien code intact, rien d\'affiché', async () => {
    const t = await armed({ S: bioS, bioOk: true, credentials: { get: async () => null } });
    const hash = t.S.lockHash;
    await t.lockResetCode(); await t.hold.confirmP;
    expect(t.toast).toHaveBeenCalledWith('Biométrie non reconnue');
    expect(t.S.lockHash).toBe(hash);
    expect(t.els['newcode-digits']?.textContent || '').toBe('');
  });

  it('abandon de la fenêtre système : silence ; autre erreur : « Biométrie indisponible » ; dans les deux cas, code intact', async () => {
    const quiet = await armed({ S: bioS, bioOk: true, credentials: { get: async () => { throw Object.assign(new Error(), { name: 'NotAllowedError' }); } } });
    const h1 = quiet.S.lockHash;
    await quiet.lockResetCode(); await quiet.hold.confirmP;
    expect(quiet.toast).not.toHaveBeenCalled();
    expect(quiet.S.lockHash).toBe(h1);

    const loud = await armed({ S: bioS, bioOk: true, credentials: { get: async () => { throw Object.assign(new Error(), { name: 'SecurityError' }); } } });
    const h2 = loud.S.lockHash;
    await loud.lockResetCode(); await loud.hold.confirmP;
    expect(loud.toast).toHaveBeenCalledWith('Biométrie indisponible');
    expect(loud.S.lockHash).toBe(h2);
  });

  it('« Choisir mon code » : efface le code affiché et ouvrez directement la saisie d\'un nouveau code', async () => {
    const t = await armed({ S: bioS, bioOk: true, credentials: { get: async () => ({}) } });
    await t.lockResetCode(); await t.hold.confirmP;
    t.els['newcode-change'].handlers.click();
    expect(t.els['newcode-digits'].textContent).toBe('');
    expect(t.title()).toBe('Nouveau code');
    await t.type('135790'.slice(0, 6)); await t.type('135790'.slice(0, 6));
    expect(t.S.lockHash).toBe(await t._pinHash('135790', t.S.lockSalt));
    expect(t.toast).toHaveBeenCalledWith('Code modifié ✓');
    expect(t.renderScreen).toHaveBeenCalledWith('settings');
  });

  it('« Terminé » ferme la feuille ; la feuille est enregistrée pour Échap / retour Android', async () => {
    const t = await armed();
    t.showNewCode('123456');
    expect(t.els['newcode-digits'].textContent).toBe('123456');
    t.els['newcode-done'].handlers.click();
    expect(t.els['newcode-digits'].textContent).toBe('');
    expect(t.registerModal).toHaveBeenCalledWith('newcode-sheet', expect.any(Function));
  });
});

// ═══════════════════════════════════════════════
describe('re-verrouillage au retour d\'arrière-plan', () => {
  const hide = (t, hidden) => { t.document.hidden = hidden; t.docHandlers.visibilitychange(); };

  it('reverrouille si l\'absence dure au moins le délai choisi', async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 0, 1, 12));
    const t = await armed({ S: { lockDelay: 60 } });
    hide(t, true);
    vi.advanceTimersByTime(60_000);
    hide(t, false);
    expect(t.isLocked()).toBe(true);
  });
  it('ne reverrouille pas pour une absence plus courte', async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 0, 1, 12));
    const t = await armed({ S: { lockDelay: 60 } });
    hide(t, true);
    vi.advanceTimersByTime(59_000);
    hide(t, false);
    expect(t.isLocked()).toBe(false);
  });
  it('délai 0 : reverrouille immédiatement', async () => {
    const t = await armed({ S: { lockDelay: 0 } });
    hide(t, true); hide(t, false);
    expect(t.isLocked()).toBe(true);
  });
  it('sans verrou configuré : jamais', () => {
    const t = make();
    hide(t, true); hide(t, false);
    expect(t.isLocked()).toBe(false);
  });
  it('retour sans passage préalable en arrière-plan : ne verrouillez pas', async () => {
    const t = await armed({ S: { lockDelay: 0 } });
    hide(t, false);
    expect(t.isLocked()).toBe(false);
  });
});
