// Petites célébrations : confettis, paliers du patrimoine net, clin d'œil caché sur la version.
// Dépend, À L APPEL seulement, de S, wealthNow, fmtCur, toast, haptic et saveSettings.

// ── Confettis ──
interface ConfettiPiece { x: number; dx: number; fall: number; rot: number; delay: number; dur: number; size: number; color: string }
const CONFETTI_COLORS = ['var(--accent)', 'var(--gain)', '#F59E0B', '#EC4899', '#60A5FA'];
const CONFETTI_CLEANUP_MS = 3000; // délai max + durée max d'une pièce (250 + 2 400 ms) avec un peu de marge

// Pièces d'une rafale. Le tirage est injecté pour obtenir un résultat reproductible en test.
function confettiPieces(n: number, rand: () => number = Math.random): ConfettiPiece[] {
  return Array.from({ length: n }, (_, i) => ({
    x: 10 + rand() * 80,           // départ, en % de la largeur
    dx: (rand() - 0.5) * 240,      // dérive horizontale, en px
    fall: 0.6 + rand() * 0.4,      // part de la hauteur de l'écran parcourue
    rot: (rand() - 0.5) * 1080,    // rotation totale, en degrés
    delay: rand() * 250,
    dur: 1400 + rand() * 1000,
    size: 6 + rand() * 6,
    color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
  }));
}

// Lance une rafale sur tout l'écran, sans bloquer les touches. Renvoie false si l'utilisateur
// a demandé moins d'animations (rien n'est affiché).
function confettiBurst(count = 80, rand: () => number = Math.random): boolean {
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return false;
  document.getElementById('confetti')?.remove();
  const box = document.createElement('div');
  box.id = 'confetti';
  box.setAttribute('aria-hidden', 'true');
  box.style.cssText = 'position:fixed;inset:0;overflow:hidden;pointer-events:none;z-index:9000';
  const height = window.innerHeight || 800;
  for (const p of confettiPieces(count, rand)) {
    const bit = document.createElement('i');
    bit.style.cssText = `position:absolute;top:-14px;left:${p.x}%;width:${p.size}px;height:${p.size * 0.45}px;background:${p.color};border-radius:1px`;
    bit.animate?.([
      { transform: 'translate(0,0) rotate(0deg)', opacity: 1 },
      { transform: `translate(${p.dx}px,${p.fall * height}px) rotate(${p.rot}deg)`, opacity: 0 },
    ], { duration: p.dur, delay: p.delay, easing: 'cubic-bezier(.2,.6,.4,1)', fill: 'forwards' });
    box.appendChild(bit);
  }
  document.body.appendChild(box);
  setTimeout(() => box.remove(), CONFETTI_CLEANUP_MS);
  return true;
}

// ── Paliers du patrimoine net ──
// Palier rond immédiatement inférieur ou égal à v : le pas vaut la moitié de la puissance de 10 de v
// (137 000 → pas 50 000 → 100 000 ; 62 000 → pas 5 000 → 60 000). Aucun palier sous 1 000.
function milestoneFloor(v: number): number {
  if (!Number.isFinite(v) || v < 1000) return 0;
  let power = 1000;
  while (power * 10 <= v) power *= 10;
  const step = power / 2;
  return Math.floor(v / step) * step;
}

// Décision pure. `value` est le palier le plus haut atteint (il ne baisse jamais : un repli puis
// un rebond ne refait pas la fête). Le premier passage, ou un changement de devise, mémorise
// le palier actuel sans le fêter : il ne s'agit pas d'une progression.
function milestoneCheck(prev: number | undefined, prevCcy: string | undefined, ccy: string, net: number): { value: number; celebrate: boolean } {
  const floor = milestoneFloor(net);
  if (prev === undefined || prevCcy !== ccy) return { value: floor, celebrate: false };
  if (floor > prev) return { value: floor, celebrate: true };
  return { value: prev, celebrate: false };
}

// Appelée à chaque rendu de l'accueil. Rien en mode démo (ses chiffres ne sont pas ceux de l'utilisateur).
function checkMilestone() {
  if (S.isDemo) return;
  const r = milestoneCheck(S.milestone, S.milestoneCcy, S.currency, wealthNow().net);
  if (r.value === S.milestone && S.milestoneCcy === S.currency) return;
  S.milestone = r.value;
  S.milestoneCcy = S.currency;
  saveSettings();
  if (!r.celebrate) return;
  confettiBurst();
  haptic(30);
  toast(S.privacy ? 'Nouveau palier de patrimoine franchi 🎉' : `Palier franchi : ${fmtCur(r.value)} 🎉`);
}

// ── Clin d'œil : 7 appuis rapprochés sur la ligne « Version » de Réglages ──
function versionEggMessage(now: Date): string {
  const day = now.getDay(), hour = now.getHours();
  if (day === 5 && hour >= 12) return "Vendredi après-midi : on ne déploie pas, on admire 🍹";
  if (day === 5) return "C'est vendredi ! Plus que quelques heures 💪";
  if (day === 0 || day === 6) return "Même le week-end, tu regardes ton patrimoine 😄";
  return "Œuf de Pâques trouvé 🥚 Bon courage pour la semaine !";
}

const VERSION_EGG_TAPS = 7;
const VERSION_EGG_CREDITS = 'Construit avec ❤️ par JMU · ABO · PWA';
const VERSION_EGG_CREDITS_DELAY_MS = 3500; // laisse le temps de lire le message du jour avant les crédits
let _eggTaps = 0;
let _eggTimer: number | undefined;
let _eggCreditsTimer: number | undefined;
// Un appui sur la ligne Version. Renvoie true à l'appui qui déclenche la surprise.
function versionEggTap(now: Date = new Date()): boolean {
  clearTimeout(_eggTimer);
  _eggTaps++;
  if (_eggTaps >= VERSION_EGG_TAPS) {
    _eggTaps = 0;
    confettiBurst();
    haptic(30);
    toast(versionEggMessage(now));
    clearTimeout(_eggCreditsTimer);
    _eggCreditsTimer = setTimeout(() => toast(VERSION_EGG_CREDITS), VERSION_EGG_CREDITS_DELAY_MS);
    return true;
  }
  _eggTimer = setTimeout(() => { _eggTaps = 0; }, 2000);
  if (_eggTaps >= 4) toast(`Encore ${VERSION_EGG_TAPS - _eggTaps}…`);
  return false;
}
