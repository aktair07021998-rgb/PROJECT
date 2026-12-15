import { test, expect, type Page } from '@playwright/test'
import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate'
import { readFile } from 'node:fs/promises'
import { reconstructPdfPage, type Fragment } from '../src/pdf-structure'
import { screenInk, contrast } from '../src/ink'

async function save(page: Page, format: string) {
  await page.evaluate(() => Object.defineProperty(window, 'showSaveFilePicker', { value: undefined, configurable: true }))
  await page.click('#save')
  await page.check('[name=saveFormat][value=' + format + ']')
  await page.click('#saveConfirm')
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#saveDownload')])
  const data = await readFile((await download.path())!)
  await page.click('#saveCancel')
  return data
}

test('Телефон: читання, світлий папір, фокус і повернення без змін у документі', async ({page}) => {
  await page.setViewportSize({width:375, height:667})
  await page.goto('/')
  const editor = page.locator('.tiptap')
  await editor.fill('Łódź · Їжак')
  await expect(page.locator('#draftSummary')).toHaveAttribute('data-state','saved')
  const original = await editor.innerHTML()
  const top = (await page.locator('#editor').boundingBox())!.y
  expect(top).toBeLessThan(260)
  await page.click('#paperTheme')
  await expect(page.locator('#editor')).toHaveCSS('background-color', 'rgb(255, 254, 250)')
  await page.click('#focusMode')
  await expect(page.locator('header')).toBeHidden()
  expect((await page.locator('#editor').boundingBox())!.y).toBeLessThan(80)
  await page.keyboard.press('Escape')
  await expect(page.locator('header')).toBeVisible()
  expect(await editor.innerHTML()).toBe(original)
  await page.selectOption('#uiLanguage', 'uk')
  await expect(page.locator('#paperTheme')).toHaveAttribute('aria-label','Світлий аркуш')
  await page.click('#toolToggle')
  await page.click('#undo')
  await expect(editor).toHaveText('')
  await page.click('#redo')
  await expect(editor).toHaveText('Łódź · Їжак')
  await expect(page.locator('#draftSummary')).toHaveAttribute('data-state','saved')
  page.on('dialog',d=>d.accept())
  await page.reload()
  await expect(page.locator('#paperTheme')).toHaveAttribute('aria-pressed','true')
  await expect(editor).toHaveText('Łódź · Їжак')
})

test('Оформлення: екранний контраст, власний колір для DOCX і друку', async ({page}) => {
  await page.goto('/')
  const w = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
  const xml = `<w:document xmlns:w="${w}"><w:body><w:p>
    <w:r><w:rPr><w:color w:val="000000"/></w:rPr><w:t>Чорний</w:t></w:r>
    <w:r><w:rPr><w:color w:val="FFFFFF"/></w:rPr><w:t>Biały</w:t></w:r>
  </w:p></w:body></w:document>`
  await page.setInputFiles('#file', { name:'Kolory.docx',mimeType:'application/octet-stream',
    buffer:Buffer.from(zipSync({'word/document.xml':strToU8(xml)})) })
  const a = page.locator('.tiptap span').filter({ hasText: 'Чорний' })
  const b = page.locator('.tiptap span').filter({ hasText: 'Biały' })
  await expect(a).toHaveCSS('color','rgb(0, 0, 0)')
  await expect(a).toHaveCSS('-webkit-text-fill-color','rgb(255, 255, 255)')
  await page.click('#paperTheme')
  await expect(a).toHaveCSS('-webkit-text-fill-color','rgb(0, 0, 0)')
  await expect(b).toHaveCSS('-webkit-text-fill-color','rgb(0, 0, 0)')
  await page.emulateMedia({media:'print'})
  await expect(b).toHaveCSS('-webkit-text-fill-color','rgb(255, 255, 255)')
  await page.emulateMedia({media:'screen'})
  const doc = strFromU8(unzipSync(await save(page,'docx'))['word/document.xml'])
  expect(doc).toContain('w:color w:val="000000"')
  expect(doc).toContain('w:color w:val="FFFFFF"')
  expect(doc).not.toContain('--ink')
})

test('Кольорові літери залишаються читабельними на різних фонах', () => {
  for (const bg of ['#111316','#fffefa','#1855ba','#fff19c','#808080','#767676'])
    for (const fg of ['#121212','#f2f4f7','#1855ba','#dddddd','#777777','#ffffff']) {
      const shown = screenInk(fg, bg)
      expect(contrast(shown,bg)).toBeGreaterThanOrEqual(4.5)
      if (contrast(fg,bg)>=4.5) expect(shown).toBe(fg)
    }
})

for (const [encoding, hex, phrase, extension] of [
  ['windows-1250','5a61bff3b3e62067ea9c6cb9206a619ff1','Zażółć gęślą jaźń','txt'],
  ['windows-1251','afe6e0ea20b4e0edeeea20bae4edb3f1f2fc','Їжак ґанок єдність','md'],
  ['utf-16le', Buffer.from('Копія Łódź','utf16le').toString('hex'),'Копія Łódź','txt'],
]) {
  test('Кодування, скасування і відкриття копії ' + encoding, async ({page}) => {
    await page.goto('/')
    const editor = page.locator('.tiptap')
    const source = Buffer.from(hex,'hex')
    const file = { name:'Proba.'+extension, mimeType:'text/plain',
      buffer: extension === 'md' ? Buffer.concat([Buffer.from('**'),source,Buffer.from('**')]) : source }
    await editor.fill('Стара чернетка')
    await page.setInputFiles('#file',file)
    await expect(page.locator('#encodingDialog')).toBeVisible()
    await page.click('#encodingCancel')
    await expect(editor).toHaveText('Стара чернетка')
    await page.setInputFiles('#file',file)
    await page.selectOption('#encodingChoice', encoding)
    await expect(page.locator('#encodingSample')).toContainText(phrase)
    await page.click('#encodingOpen')
    await expect(page.locator('#replaceDialog')).toBeVisible()
    await page.click('#replaceDiscard')
    await expect(editor).toHaveText(phrase)
    if (extension==='md') await expect(editor.locator('strong')).toHaveText(phrase)
    expect((await save(page,'txt')).toString('utf8')).toBe(phrase)
    await page.click('#recoveryOpen')
    await expect(page.locator('#recoveryList button:enabled').first()).toBeVisible()
    await page.locator('#recoveryList button:enabled').first().click()
    await expect(editor).toHaveText('Стара чернетка')
  })
}

test('Повільне читання не перезаписує інший вибраний файл', async ({page}) => {
  await page.goto('/')
  await page.evaluate(() => {
    const read = File.prototype.arrayBuffer
    File.prototype.arrayBuffer = async function () {
      const data = await read.call(this)
      if (this.name === 'slow.txt') {
        await new Promise<void>(resolve => window.addEventListener('slow-ready',()=>resolve(),{once:true}))
        document.body.dataset.finished = 'true'
      }
      return data
    }
  })
  const load = (name:string) => page.setInputFiles('#file',{name:name+'.txt',mimeType:'text/plain',buffer:Buffer.from(name)})
  await load('slow')
  await load('current')
  await expect(page.locator('.tiptap')).toHaveText('current')
  await page.evaluate(() => window.dispatchEvent(new Event('slow-ready')))
  await expect(page.locator('body')).toHaveAttribute('data-finished','true')
  await expect(page.locator('#draftSummary')).toHaveAttribute('data-state','saved')
  await expect(page.locator('.tiptap')).toHaveText('current')
  await expect(page.locator('#name')).toHaveValue('current')
})

test('Помилка створення нового редактора залишає оригінал і його undo', async ({page}) => {
  await page.goto('/')
  const editor = page.locator('.tiptap')
  await editor.fill('Робочий документ')
  await page.evaluate(() => {
    const original = document.createElement.bind(document)
    document.createElement = function (tag: string, options?: ElementCreationOptions) {
      if (tag === 'p') {
        document.createElement = original
        throw new Error('test render failure')
      }
      return original(tag,options)
    } as typeof document.createElement
  })
  await page.click('#new')
  await page.click('#replaceDiscard')
  await expect(page.locator('#status')).toBeVisible()
  await expect(editor).toHaveText('Робочий документ')
  await page.click('#undo')
  await expect(editor).toHaveText('')
})

test('DOCX: список зі стилю та початковий номер конкретного списку', async ({page}) => {
  const part = (tag:string,body:string) => strToU8(`<w:${tag} xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">${body}</w:${tag}>`)
  const data = zipSync({
    'word/document.xml':part('document','<w:body><w:p><w:pPr><w:pStyle w:val="Step"/></w:pPr><w:r><w:t>Крок</w:t></w:r></w:p></w:body>'),
    'word/styles.xml':part('styles','<w:style w:type="paragraph" w:styleId="Step"><w:pPr><w:numPr><w:numId w:val="8"/></w:numPr></w:pPr></w:style>'),
    'word/numbering.xml':part('numbering','<w:abstractNum w:abstractNumId="2"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/></w:lvl></w:abstractNum><w:num w:numId="8"><w:abstractNumId w:val="2"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="7"/></w:lvlOverride></w:num>'),
  })
  await page.goto('/')
  await page.setInputFiles('#file',{ name:'Kroki.docx',mimeType:'application/octet-stream',buffer:Buffer.from(data) })
  await expect(page.locator('.tiptap ol')).toHaveAttribute('start','7')
  await expect(page.locator('.tiptap li')).toHaveText('Крок')
})

test('PDF: розрізняє рядки, абзаци, діакритику та пунктуацію', () => {
  const part = (str:string,y:number,x=20): Fragment =>
    ({str, width:28, height:14, transform:[14,0,0,14,x,y], hasEOL:false, dir:'ltr'})
  const r = reconstructPdfPage([part('Żółć',720),part(',',720,51),part('А',695.4),part('\u0301',695.4,51),part('Київ',664.8),part('Ранок',634.2)])
  expect(r.paragraphs).toEqual(['Żółć,\nА\u0301','Київ','Ранок'])
  expect(r.uncertain).toBe(false)
})

test('PDF на телефоні: збільшення, повернення, імпорт окремих абзаців PL/UA', async ({page}) => {
  await page.setViewportSize({width:375, height:667})
  await page.goto('/')
  const paragraphs = ['Próba ąęłż', 'Світанок № 2 — Літургія.', 'Їжак · ґанок § †']
  await page.setInputFiles('#file',{name:'Proba.txt',mimeType:'text/plain',buffer:Buffer.from(paragraphs.join('\n'))})
  await expect(page.locator('.tiptap p')).toHaveText(paragraphs)
  const pdf = await save(page,'pdf')
  await page.setInputFiles('#file',{name:'Proba.pdf',mimeType:'application/pdf',buffer:pdf})
  const canvas = page.locator('#pdfImportCanvas')
  await expect(canvas).toBeVisible()
  const original = (await canvas.boundingBox())!.width
  for (let i=0; i<4; i++) await page.click('#pdfPlus')
  await expect(page.locator('#pdfFit')).toHaveText('300%')
  await expect(page.locator('#pdfImportText')).toBeEnabled()
  expect((await canvas.boundingBox())!.width).toBeCloseTo(original*3,0)
  expect(await page.locator('#pdfViewport').evaluate(el => [el.scrollLeft, el.scrollTop])).toEqual([0,0])
  expect(await canvas.evaluate((el:HTMLCanvasElement)=>el.width*el.height)).toBeLessThan(6100000)
  expect(await page.locator('#pdfImportDialog').evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1)
  await page.click('#pdfFit')
  await expect(page.locator('#pdfImportText')).toBeEnabled()
  expect((await canvas.boundingBox())!.width).toBeCloseTo(original,0)
  page.once('dialog',d=>d.accept())
  await page.click('#pdfImportText')
  await expect(page.locator('#pdfImportDialog')).toBeHidden()
  await expect(page.locator('#name')).toHaveValue('Proba')
  await expect(page.locator('.tiptap p')).toHaveText(paragraphs)
})

test('Збільшення тексту на телефоні залишає оригінальний розмір у DOCX', async ({page}) => {
  await page.setViewportSize({width:375, height:667})
  await page.goto('/')
  const source = '## Оголошення\n\nZapraszamy na spotkanie w sobotę.'
  await page.setInputFiles('#file',{name:'Test.md',mimeType:'text/markdown',buffer:Buffer.from(source)})
  const heading = page.locator('.tiptap p span').first()
  await expect(heading).toContainText('Оголошення')
  const size = () => heading.evaluate(el=>parseFloat(getComputedStyle(el).fontSize))
  const original = await size()
  for (let i=0;i<5;i++) await page.click('#pagePlus')
  expect(await size()).toBeCloseTo(1.5 * original, 2)
  await expect(page.locator('#pageText')).toHaveAttribute('aria-pressed','true')
  await expect(page.locator('#pageScale')).toHaveText('150%')
  const xml = strFromU8(unzipSync(await save(page,'docx'))['word/document.xml'])
  expect(xml).toContain('w:sz w:val="40"')
  await page.click('#pageText')
  expect(await size()).toBeCloseTo(original, 2)
})

test('Після перезавантаження перекладається лише автоматична назва', async ({page}) => {
  await page.goto('/')
  page.on('dialog', d=>d.accept())
  await page.locator('.tiptap').fill('Próba')
  await expect(page.locator('#draftSummary')).toHaveAttribute('data-state','saved')
  await page.reload()
  await page.selectOption('#uiLanguage','uk')
  await expect(page.locator('#name')).toHaveValue('Новий документ')
  await page.fill('#name','Новий документ')
  await expect(page.locator('#draftSummary')).toHaveAttribute('data-state','saved')
  await page.reload()
  await page.selectOption('#uiLanguage','pl')
  await expect(page.locator('#name')).toHaveValue('Новий документ')
})

test('Друге відкриття PDF одразу після закриття не губиться через відкладену подію close', async ({page}) => {
  await page.goto('/')
  await page.locator('.tiptap').fill('Документ № 2')
  const pdf = await save(page,'pdf')
  await page.setInputFiles('#file',{name:'first.pdf',mimeType:'application/pdf',buffer:pdf})
  await expect(page.locator('#pdfImportCanvas')).toBeVisible()
  await page.click('#pdfPlus')
  await expect(page.locator('#pdfImportText')).toBeEnabled()
  await page.evaluate(async () => {
    const link = document.querySelector<HTMLAnchorElement>('#pdfImportDownload')!
    const data = await (await fetch(link.href)).blob()
    const files = new DataTransfer()
    files.items.add(new File([data],'second.pdf',{type:'application/pdf'}))
    const input = document.querySelector<HTMLInputElement>('#file')!
    document.querySelector<HTMLButtonElement>('#pdfImportClose')!.click()
    input.files = files.files
    input.dispatchEvent(new Event('change', {bubbles:true}))
  })
  await expect(page.locator('#pdfImportFilename')).toHaveText('second.pdf')
  await expect(page.locator('#pdfImportDialog')).toBeVisible()
  await expect(page.locator('#pdfImportCanvas')).toBeVisible()
  await expect(page.locator('#pdfFit')).toHaveText('100%')
  await expect(page.locator('#pdfImportDownload')).toHaveAttribute('download','second.pdf')
  await page.click('#pdfImportClose')
  await expect(page.locator('.tiptap')).toHaveText('Документ № 2')
})

test('Після імпорту курсор не повертається з назви до тексту на наступному кадрі', async ({page}) => {
  await page.goto('/')
  const editor = page.locator('.tiptap')
  await expect(editor).toBeVisible()
  // Вибираємо поле одразу після монтування нового документа, до наступного кадру.
  await page.evaluate(() => {
    const host = document.querySelector('#editor')!
    const name = document.querySelector<HTMLInputElement>('#name')!
    const inserted = new MutationObserver(() => {
      inserted.disconnect()
      name.focus()
      name.select()
      requestAnimationFrame(() => requestAnimationFrame(() => { name.dataset.checked = 'true' }))
    })
    inserted.observe(host,{childList:true})
  })
  const phrase = 'Zażółć gęślą jaźń та Їжак ґанок єдність І'
  await page.setInputFiles('#file',{name:'Proba.md', mimeType:'text/markdown',buffer:Buffer.from(phrase)})
  await expect(page.locator('#name')).toHaveAttribute('data-checked','true')
  await page.keyboard.insertText('Dokument roboczy')
  await expect(editor).toHaveText(phrase)
  await expect(page.locator('#name')).toHaveValue('Dokument roboczy')
  await expect(page.locator('#name')).toBeFocused()
  expect((await save(page,'txt')).toString('utf8')).toBe(phrase)
})
