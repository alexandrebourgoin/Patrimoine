// Ce script classique est injecté dans le <head> avant la création de l'interface.
(() => {
  type Settings = Partial<Pick<AppState, 'theme' | 'lockEnabled' | 'lockHash' | 'bgPrivacy'>>;
  let settings: Settings | null = null;
  try {
    settings = JSON.parse(localStorage.getItem('patrimoine-settings') || '{}');
  } catch { /* Le démarrage principal signalera les données illisibles. */ }

  const root = document.documentElement;
  try {
    if (settings) {
      const theme = settings.theme;
      if (theme === 'sable' || theme === 'emeraude' || theme === 'graphite') {
        root.setAttribute('data-theme', theme);
      } else if (theme === 'dark' || (theme !== 'light' && window.matchMedia?.('(prefers-color-scheme: dark)').matches)) {
        root.setAttribute('data-theme', 'dark');
      }
      if (settings.lockEnabled && settings.lockHash) root.classList.add('locked');
    }
  } catch { /* Le voile doit s’armer même si le thème ne peut pas être appliqué. */ }

  // Le voile est déjà peint. Le changement de couche peut ainsi apparaître dans
  // la miniature du sélecteur d’applications Android dès le passage en arrière-plan.
  window.__bgPrivacy = settings?.bgPrivacy !== false;
  window.__bgShield = (on: boolean) => {
    if (on && !window.__bgPrivacy) return;
    root.classList.toggle('bgshield', on);
  };

  // Les réglages permettent de lire et de vider ce journal après le retour au premier plan.
  window.__bgLog = [];
  try {
    const saved: unknown = JSON.parse(localStorage.getItem('patrimoine-bglog') || '[]');
    if (Array.isArray(saved) && saved.every(entry => typeof entry === 'string')) window.__bgLog = saved;
  } catch { /* Le journal peut être indisponible. */ }

  function record(event: string, shield: boolean) {
    window.__bgShield?.(shield);
    const log = window.__bgLog;
    if (!log) return;
    const date = new Date();
    const time = [date.getHours(), date.getMinutes(), date.getSeconds()].map(part => String(part).padStart(2, '0')).join(':')
      + '.' + String(date.getMilliseconds()).padStart(3, '0');
    log.push(time + '  ' + event + '  hidden=' + document.hidden + '  voile=' + root.classList.contains('bgshield'));
    if (log.length > 24) log.shift();
    try { localStorage.setItem('patrimoine-bglog', JSON.stringify(log)); } catch { /* Stockage indisponible. */ }
  }
  // Sans capture, quitter un champ du formulaire ne voile pas la fenêtre.
  window.addEventListener('blur', () => record('blur', true));
  window.addEventListener('focus', () => record('focus', false));
  window.addEventListener('pagehide', () => record('pagehide', true));
  document.addEventListener('visibilitychange', () => record('visibilitychange', document.hidden));
})();
