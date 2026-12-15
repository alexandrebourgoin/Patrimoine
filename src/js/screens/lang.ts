// Réglages › Langue : ligne ajoutée à l'écran Réglages (js/screens/settings.ts) sans le modifier, en enveloppant son binding.
// Chargé APRÈS js/screens/settings.ts. Langue et traduction : js/core/i18n.ts.

function langSettingsHTML() {
  return `<div class="s-section" data-i18n-skip>Langue · Language</div>
  <div class="s-group" id="js-lang-group">
    <div class="s-item" style="gap:8px">
      ${APP_LANGS.map(([k, l]) => `<div class="cur-opt tap ${APP_LANG === k ? 'on' : ''}" data-lang="${k}" data-i18n-skip style="flex:1;text-align:center">${l}</div>`).join('')}
    </div>
  </div>`;
}
function langSet(lang: string) {
  if (lang === APP_LANG) return;
  try { localStorage.setItem(APP_LANG_KEY, lang === 'en' ? 'en' : 'fr'); } catch (e) {}
  location.reload();
}
{
  const _bindSettings = SCREEN_BIND.settings;
  SCREEN_BIND.settings = function (el: HTMLElement, id: string) {
    if (_bindSettings) _bindSettings.call(this, el, id);
    if (el.querySelector('#js-lang-group')) return;
    const anchor = Array.from(el.querySelectorAll<HTMLElement>('.s-section')).find(s => /Données|Data/.test(s.textContent || ''));
    const box = document.createElement('div');
    box.innerHTML = langSettingsHTML();
    const nodes = Array.from(box.children);
    if (anchor) nodes.forEach(n => anchor.parentNode!.insertBefore(n, anchor)); else nodes.forEach(n => el.appendChild(n));
    el.querySelectorAll<HTMLElement>('[data-lang]').forEach(b => b.addEventListener('click', () => langSet(b.dataset.lang!)));
  };
}
