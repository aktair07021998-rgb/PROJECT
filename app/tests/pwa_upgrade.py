"""Перевірка двох справжніх комплектів PWA за однією локальною адресою."""
import argparse
import os
import threading
import json
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from pathlib import Path
from playwright.sync_api import sync_playwright,expect

APP=Path(__file__).resolve().parents[1]
NEXT=APP.parent/'mobile-print'
VERSION=json.loads((APP/'package.json').read_text())['version']


class Static(SimpleHTTPRequestHandler):
    def __init__(self,*args,**kwargs):
        super().__init__(*args,directory=str(self.root),**kwargs)
    def log_message(self,*args):
        pass
    def end_headers(self):
        self.send_header('Cache-Control','no-store')
        super().end_headers()
    def do_GET(self):
        broken_script = self.broken and self.path=='/pwa-0130.js'
        broken_icon = self.root==NEXT and self.path in ('/icon-192-0130.png','/icon-512-0130.png')
        if broken_script or broken_icon:
            self.send_response(200)
            self.send_header('Content-type','text/javascript' if broken_script else 'image/png')
            self.end_headers()
            self.wfile.write(b'incomplete')
            return
        return super().do_GET()


def switch(page,root,broken=False):
    Static.root=root
    Static.broken=broken
    return page.evaluate('''async () => {
      const reg=await navigator.serviceWorker.ready
      const result=new Promise(resolve=>{
        const timeout=setTimeout(()=>resolve('timeout'),12000)
        reg.addEventListener('updatefound',()=>{
          const worker=reg.installing
          worker.addEventListener('statechange',()=>{
            if(['installed','redundant'].includes(worker.state)){
              clearTimeout(timeout);resolve(worker.state)
            }
          })
        },{once:true})
      })
      await reg.update()
      return result
    }''')


def exercise(browser,old,url,old_version):
    context=browser.new_context(viewport={'width':390,'height':844})
    errors=[]
    context.on('page',lambda p:p.on('pageerror',lambda e:errors.append(str(e))))
    def open_editor(version):
        p=context.new_page()
        p.set_default_timeout(10000)
        p.on('dialog',lambda dialog:dialog.accept())
        p.goto(url)
        expect(p.locator('.version')).to_contain_text(version)
        p.wait_for_function('!!navigator.serviceWorker.controller')
        return p
    def check(p):
        expect(p.locator('.tiptap strong')).to_have_text('Zachowaj Їжак łąka')
        expect(p.locator('#name')).to_have_value('Test aktualizacji')
        expect(p.locator('#quickPageSize')).to_have_value('A5')
        expect(p.locator('html')).to_have_attribute('lang','uk')
    page=open_editor(old_version)
    page.locator('#name').fill('Test aktualizacji')
    if not page.locator('#bold').is_visible():
        page.click('#toolToggle')
    page.locator('.tiptap').fill('Zachowaj Їжак łąka')
    page.locator('.tiptap').press('Control+a')
    page.click('#bold')
    page.select_option('#quickPageSize','A5')
    page.select_option('#uiLanguage','uk')
    expect(page.locator('#draftSummary')).to_have_attribute('data-state','saved')
    assert switch(page,NEXT,True)=='redundant'
    oldkeys=page.evaluate('caches.keys()')
    assert len(oldkeys)==1 and old_version in oldkeys[0]
    context.set_offline(True)
    page.reload()
    check(page)
    context.set_offline(False)
    print(f'PASS Incomplete package rejected and {old_version} still works offline')
    assert switch(page,NEXT)=='installed'
    expect(page.locator('.version')).to_contain_text(old_version)
    check(page)
    page.evaluate('caches.open("unrelated-test-cache")')
    page.close()
    context.set_offline(True)
    page=open_editor(VERSION)
    check(page)
    keys=page.evaluate('caches.keys()')
    assert 'unrelated-test-cache' in keys and not set(keys).intersection(oldkeys)
    print('PASS Complete release waits for close. Offline upgrade retains content, name, PL/UA, A5 and bold')
    assert page.evaluate('''async () => {
      for (const size of [192, 512]) {
        const icon = new Image()
        icon.src = './icon-' + size + '-0130.png'
        await icon.decode()
        if (icon.naturalWidth !== size || icon.naturalHeight !== size) return false
      }
      return true
    }''')
    print('PASS Both offline icons decode even if the CDN changes the files')
    expect(page.locator('#pwaInstall')).to_be_visible()
    page.evaluate('''()=>{
      const evt=new Event('beforeinstallprompt',{cancelable:true})
      evt.prompt=async()=>{window.didPrompt=true}
      evt.userChoice=Promise.resolve({outcome:'dismissed'})
      dispatchEvent(evt)
    }''')
    page.click('#pwaInstall')
    page.click('#pwaInstructions .pwa-actions button:first-child')
    assert page.evaluate('!!window.didPrompt')
    page.click('#pwaInstall')
    expect(page.locator('#pwaInstructions')).to_be_visible()
    page.click('#pwaInstructions .pwa-actions button:last-child')
    print('PASS Install help remains available after simulated dismissal')
    page.locator('.tiptap').fill('Нова версія без мережі')
    expect(page.locator('#draftSummary')).to_have_attribute('data-state','saved')
    page.goto(url+'index.html?offline=1')
    expect(page.locator('.tiptap')).to_have_text('Нова версія без мережі')
    page.click('#pageOpen')
    page.click('#pagePreview')
    expect(page.locator('#previewDownload')).to_be_visible()
    page.click('#previewClose')
    print('PASS Offline editing, reopening and PDF preview')
    context.set_offline(False)
    assert switch(page,old)=='installed'
    page.close()
    context.set_offline(True)
    page=open_editor(old_version)
    expect(page.locator('.tiptap')).to_have_text('Нова версія без мережі')
    expect(page.locator('#quickPageSize')).to_have_value('A5')
    print('PASS Rollback preserves new content in old editor')
    assert not errors,errors
    context.close()


if __name__=='__main__':
    args=argparse.ArgumentParser()
    args.add_argument('old',type=Path,help='Шлях до попереднього комплекту mobile-print')
    args.add_argument('--old-version',default='0.1.32',help='Очікувана версія попередньої збірки')
    options=args.parse_args()
    old=options.old.resolve()
    assert (old/'index.html').is_file()
    Static.root=old
    Static.broken=False
    with ThreadingHTTPServer(('127.0.0.1',0),Static) as server,sync_playwright() as pw:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'))
        try:
            exercise(browser,old,'http://127.0.0.1:'+str(server.server_port)+'/',options.old_version)
        finally:
            browser.close()
            server.shutdown()
