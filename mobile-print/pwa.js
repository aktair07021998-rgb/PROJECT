(() => {
  'use strict';
  let installPrompt;
  const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const uk = () => document.documentElement.lang.toLowerCase().startsWith('uk');
  const msg = (pl, ua) => uk() ? ua : pl;
  const texts = () => ({
    title: msg('Zainstaluj aplikację', 'Встановити програму'),
    iphone: msg('iPhone / iPad: w Safari wybierz Udostępnij → Dodaj do ekranu początkowego → Dodaj.', 'iPhone / iPad: у Safari натисніть «Поділитися» → «На початковий екран» → «Додати».'),
    android: msg('Android: w Chrome otwórz menu ⋮ → Zainstaluj aplikację lub Dodaj do ekranu głównego.', 'Android: у Chrome відкрийте меню ⋮ → «Встановити додаток» або «Додати на головний екран».'),
    desktop: msg('Komputer: w Chrome lub Edge wybierz instalację aplikacji w menu przeglądarki, jeśli jest dostępna.', 'ПК: у Chrome або Edge оберіть встановлення програми в меню браузера, якщо воно доступне.'),
    close: msg('Zamknij', 'Закрити'),
    installed: msg('Aplikacja jest już otwarta w trybie samodzielnym.', 'Програму вже відкрито в установленому режимі.'),
    print: msg('Drukowanie: otwórz ustawienia strony i wybierz Drukuj.', 'Друк: відкрийте налаштування сторінки та оберіть «Друк».')
  });
  const showInstructions = () => {
    const t = texts();
    let d = document.getElementById('pwaInstructions');
    if (!d) { d = document.createElement('dialog'); d.id = 'pwaInstructions'; document.body.append(d); }
    d.replaceChildren();
    const h = document.createElement('h2'); h.id = 'pwaInstructionsTitle'; h.textContent = t.title; d.setAttribute('aria-labelledby',h.id); d.append(h);
    for(const line of standalone() ? [t.installed,t.print] : [t.iphone,t.android,t.desktop,t.print]){
      const p=document.createElement('p'); p.textContent=line; d.append(p);
    }
    const actions = document.createElement('div'); actions.className='pwa-actions';
    if(installPrompt && !standalone()){
      const install = document.createElement('button'); install.type='button'; install.textContent=t.title;
      install.addEventListener('click',async()=>{const p=installPrompt;installPrompt=null;d.close();if(p){try{await p.prompt();await p.userChoice;}catch(_){} }update();});actions.append(install);
    }
    const close=document.createElement('button');close.type='button';close.textContent=t.close;close.addEventListener('click',()=>d.close());actions.append(close);d.append(actions);
    if(typeof d.showModal==='function'){if(!d.open)d.showModal();}else alert([t.iphone,t.android,t.desktop,t.print].join('\n\n'));
  };
  const update = () => {
    const group=document.querySelector('.version-tools');
    const settings=document.getElementById('systemOpen');
    if(!group || !settings)return;
    let b=document.getElementById('pwaInstall');
    if(!b){
      b=document.createElement('button');b.type='button';b.id='pwaInstall';
      b.innerHTML='<svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/></svg>';
      settings.before(b);
    }
    b.title=texts().title;b.setAttribute('aria-label',b.title);b.setAttribute('aria-haspopup','dialog');
    b.hidden=false;
    if(b.nextElementSibling!==settings)settings.before(b);
  };
  const css=document.createElement('style');css.textContent='#pwaInstall{display:inline-flex;align-items:center;justify-content:center;width:34px;height:36px;min-height:36px;min-width:34px;padding:2px!important}#pwaInstall[hidden]{display:none!important}#pwaInstructions{box-sizing:border-box;width:min(420px,calc(100% - 24px));max-height:85vh;overflow:auto;background:#202328;color:#eef0f3;border:1px solid #525964;border-radius:12px;padding:16px}#pwaInstructions::backdrop{background:#0009}#pwaInstructions h2{font-size:19px;margin:0 0 12px}#pwaInstructions p{font-size:14px;line-height:1.45;margin:10px 0}.pwa-actions{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:8px;margin-top:12px}@media(max-width:600px){#pwaInstall{width:34px;min-width:34px}.version-tools{gap:3px}}@media print{#pwaInstall,#pwaInstructions{display:none!important}}';document.head.append(css);
  // Permanent help action: not coupled to the browser's one-use install event.
  document.addEventListener('click',e=>{if(e.target instanceof Element && e.target.closest('#pwaInstall')){e.preventDefault();showInstructions();}});
  window.addEventListener('pageshow',update);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)update();});
  window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e;update();});
  window.addEventListener('appinstalled',()=>{installPrompt=null;update();});
  matchMedia('(display-mode: standalone)').addEventListener?.('change',update);
  new MutationObserver(update).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
  const ready=()=>{update();const app=document.getElementById('app');if(app)new MutationObserver(()=>{if(!document.getElementById('pwaInstall'))update();}).observe(app,{childList:true,subtree:true});};
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',ready,{once:true});else ready();
  window.addEventListener('load',update);
  if('serviceWorker' in navigator&&window.isSecureContext&&/^https?:$/.test(location.protocol)){
    navigator.serviceWorker.register('./sw.js',{scope:'./',updateViaCache:'none'}).then(reg=>reg.update().catch(()=>{})).catch(error=>console.warn('Offline cache unavailable',error));
  }
})();