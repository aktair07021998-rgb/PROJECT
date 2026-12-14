(() => {
  'use strict';
  let installPrompt;
  const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const uk = () => document.documentElement.lang.toLowerCase().startsWith('uk');
  const msg = (pl, ua) => uk() ? ua : pl;
  const update = () => {
    const group = document.querySelector('.version-tools');
    if (!group) return;
    let b = document.getElementById('pwaInstall');
    if (!b) {
      b = document.createElement('button'); b.type = 'button'; b.id = 'pwaInstall'; b.textContent = '↓';
      b.addEventListener('click', async () => {
        if (installPrompt) {
          const prompt = installPrompt; installPrompt = null;
          try { await prompt.prompt(); await prompt.userChoice; } catch (_) {} update(); return;
        }
        alert(msg('iPhone/iPad: otwórz w Safari, wybierz Udostępnij → Dodaj do ekranu początkowego. Android: otwórz w Chrome, wybierz ⋮ → Zainstaluj aplikację lub Dodaj do ekranu głównego.', 'iPhone/iPad: відкрийте у Safari, натисніть «Поділитися» → «На початковий екран». Android: відкрийте у Chrome, натисніть ⋮ → «Встановити додаток» або «Додати на головний екран».'));
      });
      group.append(b);
    }
    b.title = msg('Zainstaluj aplikację', 'Встановити програму'); b.setAttribute('aria-label', b.title);
    b.hidden = standalone() || !window.isSecureContext;
  };
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installPrompt = e; update(); });
  window.addEventListener('appinstalled', () => { installPrompt = null; update(); });
  matchMedia('(display-mode: standalone)').addEventListener?.('change', update);
  new MutationObserver(update).observe(document.documentElement, {attributes:true,attributeFilter:['lang']});
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', update); else update();
  window.addEventListener('load', update);
  if ('serviceWorker' in navigator && window.isSecureContext && /^https?:$/.test(location.protocol)) {
    navigator.serviceWorker.register('./sw.js', {scope:'./'}).catch(error => console.warn('Offline cache unavailable', error));
  }
})();
