// Petites célébrations : confettis, paliers du patrimoine net, clin d'œil caché sur la version.
// Dépend, À L APPEL seulement, de S, wealthNow, fmtCur, toast, haptic et saveSettings.

// ── Confettis ──
interface ConfettiPiece { x: number; dx: number; fall: number; rot: number; delay: number; dur: number; size: number; color: string }
const CONFETTI_COLORS = ['var(--accent)', 'var(--gain)', '#F59E0B', '#EC4899', '#60A5FA'];
const CONFETTI_MAX_DURATION_MS = 2400;   // durée maximale de chute d'une pièce
const CONFETTI_CLEANUP_MARGIN_MS = 350;
const CONFETTI_DEFAULT_SPAN_MS = 250;    // les pièces d'une rafale courte partent presque ensemble

// Pièces d'une rafale. Elles partent chacune après un délai tiré dans [0, spanMs] : une rafale courte
// (250 ms) ou une pluie qui dure (plusieurs secondes). Le tirage est injecté pour obtenir un résultat
// reproductible en test.
function confettiPieces(n: number, rand: () => number = Math.random, spanMs = CONFETTI_DEFAULT_SPAN_MS): ConfettiPiece[] {
  return Array.from({ length: n }, (_, i) => ({
    x: 10 + rand() * 80,           // départ, en % de la largeur
    dx: (rand() - 0.5) * 240,      // dérive horizontale, en px
    fall: 0.6 + rand() * 0.4,      // part de la hauteur de l'écran parcourue
    rot: (rand() - 0.5) * 1080,    // rotation totale, en degrés
    delay: rand() * spanMs,
    dur: 1400 + rand() * (CONFETTI_MAX_DURATION_MS - 1400),
    size: 6 + rand() * 6,
    color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
  }));
}

function prefersReducedMotion(): boolean {
  return !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

// Lance une rafale (ou une pluie, si spanMs est grand) sur tout l'écran, sans bloquer les touches.
// Renvoie false si l'utilisateur a demandé moins d'animations (rien n'est affiché).
function confettiBurst(count = 80, rand: () => number = Math.random, spanMs = CONFETTI_DEFAULT_SPAN_MS): boolean {
  if (prefersReducedMotion()) return false;
  document.getElementById('confetti')?.remove();
  const box = document.createElement('div');
  box.id = 'confetti';
  box.setAttribute('aria-hidden', 'true');
  box.style.cssText = 'position:fixed;inset:0;overflow:hidden;pointer-events:none;z-index:9000';
  const height = window.innerHeight || 800;
  for (const p of confettiPieces(count, rand, spanMs)) {
    const bit = document.createElement('i');
    bit.style.cssText = `position:absolute;top:-14px;left:${p.x}%;width:${p.size}px;height:${p.size * 0.45}px;background:${p.color};border-radius:1px`;
    bit.animate?.([
      { transform: 'translate(0,0) rotate(0deg)', opacity: 1 },
      { transform: `translate(${p.dx}px,${p.fall * height}px) rotate(${p.rot}deg)`, opacity: 0 },
    ], { duration: p.dur, delay: p.delay, easing: 'cubic-bezier(.2,.6,.4,1)', fill: 'forwards' });
    box.appendChild(bit);
  }
  document.body.appendChild(box);
  setTimeout(() => box.remove(), spanMs + CONFETTI_MAX_DURATION_MS + CONFETTI_CLEANUP_MARGIN_MS);
  return true;
}

// ── Paliers du patrimoine net ──
// Palier immédiatement inférieur ou égal à v : une tranche de 50 000 (137 000 → 100 000).
// Aucun palier sous 50 000.
const MILESTONE_STEP = 50000;
function milestoneFloor(v: number): number {
  if (!Number.isFinite(v) || v < MILESTONE_STEP) return 0;
  return Math.floor(v / MILESTONE_STEP) * MILESTONE_STEP;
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
  if (day === 0 || day === 6) return "Même le week-end, vous regardez votre patrimoine 😄";
  return "Œuf de Pâques trouvé 🥚 Bon courage pour la semaine !";
}

const VERSION_EGG_TAPS = 7;
const VERSION_EGG_CREDITS = 'Construit avec ❤️ par JMU · ABO · PWA';
const VERSION_EGG_CREDITS_DELAY_MS = 3500; // repli sans animation : laisse lire le message du jour avant les crédits
const VERSION_EGG_SCROLL_MS = 8000;        // durée du défilement, des confettis et de l'assombrissement
const VERSION_EGG_CONFETTI = 220;
// La pluie démarre sur les 5,6 premières secondes : la dernière pièce finit de tomber avec le défilement.
const VERSION_EGG_CONFETTI_SPAN_MS = VERSION_EGG_SCROLL_MS - CONFETTI_MAX_DURATION_MS;
let _eggTaps = 0;
let _eggTimer: number | undefined;
let _eggCreditsTimer: number | undefined;

interface ScrollLine { text: string; size: number; color?: string }

// Texte centré qui monte lentement sur un fond assombri, façon générique de film. Sans effet sur les
// touches, retiré tout seul. Renvoie false (rien d'affiché) si l'utilisateur demande moins d'animations.
function versionEggScroll(lines: ScrollLine[], ms = VERSION_EGG_SCROLL_MS): boolean {
  if (prefersReducedMotion()) return false;
  document.getElementById('egg-scroll')?.remove();
  const box = document.createElement('div');
  box.id = 'egg-scroll';
  box.setAttribute('aria-hidden', 'true');
  box.style.cssText = 'position:fixed;inset:0;overflow:hidden;pointer-events:none;z-index:9100;background:rgba(8,12,24,.8)';
  const col = document.createElement('div');
  col.style.cssText = 'position:absolute;left:0;right:0;top:0;padding:0 24px;text-align:center;color:#fff;font-weight:800;line-height:1.25;text-shadow:0 2px 12px rgba(0,0,0,.6)';
  for (const line of lines) {
    const row = document.createElement('div');
    row.textContent = line.text;
    row.style.cssText = `font-size:${line.size}px;margin-bottom:${Math.round(line.size * 0.6)}px${line.color ? ';color:' + line.color : ''}`;
    col.appendChild(row);
  }
  box.appendChild(col);
  document.body.appendChild(box);
  if (typeof col.animate !== 'function') { box.remove(); return false; }
  const height = window.innerHeight || 800;
  const colHeight = col.offsetHeight || 300;
  // Le bloc traverse tout l'écran, du bas vers le haut, à vitesse constante.
  col.animate([{ transform: `translateY(${height}px)` }, { transform: `translateY(${-colHeight}px)` }],
    { duration: ms, easing: 'linear', fill: 'forwards' });
  box.animate([{ opacity: 0 }, { opacity: 1, offset: 0.08 }, { opacity: 1, offset: 0.92 }, { opacity: 0 }],
    { duration: ms, fill: 'forwards' });
  setTimeout(() => box.remove(), ms + 300);
  return true;
}
// Un appui sur la ligne Version. Renvoie true à l'appui qui déclenche la surprise.
function versionEggTap(now: Date = new Date()): boolean {
  clearTimeout(_eggTimer);
  _eggTaps++;
  if (_eggTaps >= VERSION_EGG_TAPS) {
    _eggTaps = 0;
    const message = versionEggMessage(now);
    confettiBurst(VERSION_EGG_CONFETTI, Math.random, VERSION_EGG_CONFETTI_SPAN_MS);
    haptic(30);
    const scrolled = versionEggScroll([
      { text: message, size: 30 },
      { text: 'Construit avec ❤️ par', size: 22 },
      { text: 'JMU · ABO · PWA', size: 42, color: 'var(--accent)' },
    ]);
    clearTimeout(_eggCreditsTimer);
    if (!scrolled) {   // mouvement réduit : les mêmes messages, sans animation
      toast(message);
      _eggCreditsTimer = setTimeout(() => toast(VERSION_EGG_CREDITS), VERSION_EGG_CREDITS_DELAY_MS);
    }
    return true;
  }
  _eggTimer = setTimeout(() => { _eggTaps = 0; }, 2000);
  if (_eggTaps >= 4) toast(`Encore ${VERSION_EGG_TAPS - _eggTaps}…`);
  return false;
}
