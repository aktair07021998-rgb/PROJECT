import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { readFileSync } from 'node:fs'
import { collectPdf, registerFonts } from '../src/pdf-output'
import { EventEmitter } from 'node:events'

const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
const types = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  md: 'text/markdown',
  txt: 'text/plain',
}
const title = 'Łódź Їжак'
const polish = 'Zażółć gęślą jaźń'
const ukrainian = 'Їжак ґанок єдність І'
const symbols = '„Львів” — § † № 7 € & ą!'
const source = '**' + polish + '** та *' + ukrainian + '*\n\n' + symbols +
  '\n\n- Róża\n- Світло\n\n3. Trzeci\n4. Четвертий\n\nKoniec.'

async function openOffline(page: Page) {
  // setOffline у WebKit блокує і сам file://. Відсікаємо HTTP(S) до навігації.
  const requests: string[] = []
  await page.context().route(/^https?:/, route => {
    requests.push(route.request().url())
    return route.abort('internetdisconnected')
  })
  await page.goto(pathToFileURL(resolve('dist', 'Editor-Prototype-' + version + '.html')).href)
  await page.evaluate(() => Object.defineProperty(window, 'showSaveFilePicker', { value: undefined, configurable: true }))
  return requests
}

for (const format of Object.keys(types) as (keyof typeof types)[]) {
  test('Автономний HTML: назва PL/UA, експорт, завантаження й імпорт ' + format, async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', e => errors.push(e.message))
    page.on('dialog', d => d.accept())
    const requests = await openOffline(page)
    const file = page.locator('#file')
    const editor = page.locator('.tiptap')
    await file.setInputFiles({ name: 'source.md', mimeType: types.md, buffer: Buffer.from(source) })
    await expect(editor.locator('li')).toHaveCount(4)
    await expect(editor.locator('strong')).toHaveText(polish)
    await expect(editor.locator('em')).toHaveText(ukrainian)
    await page.locator('#name').fill('Dokument roboczy')
    await page.locator('#save').click()
    await page.locator('input[name=saveFormat][value=' + format + ']').check()
    // Без проміжного blur, Enter чи штучної відправки форми.
    await page.locator('#saveName').fill(title)
    await page.locator('#saveConfirm').click()
    const link = page.locator('#saveDownload')
    await expect(link).toBeVisible()
    const href = await link.getAttribute('href')
    expect(href).toMatch(/^blob:/)
    if (format === 'pdf') {
      await expect(page.locator('#saveOpenPdf')).toHaveAttribute('href', href!)
      await expect(page.locator('#saveOpenPdf')).toHaveAttribute('target', '_blank')
    } else await expect(page.locator('#saveOpenPdf')).toBeHidden()
    const [download] = await Promise.all([page.waitForEvent('download'), link.click()])
    await page.locator('#saveCancel').click()
    const name = title + '.' + format
    expect(download.suggestedFilename()).toBe(name)
    const buffer = await readFile((await download.path())!)
    if (format === 'pdf') expect(buffer.subarray(0, 5).toString()).toBe('%PDF-')
    if (format === 'docx') expect(buffer.subarray(0, 2).toString()).toBe('PK')
    const lines = [polish + ' та ' + ukrainian, symbols, '• Róża', '• Світло', '3. Trzeci', '4. Четвертий', 'Koniec.']
    if (format === 'txt') expect(buffer.toString('utf8')).toBe(lines.join('\n'))
    if (format === 'md') expect(buffer.toString('utf8')).toContain('3. Trzeci\n4. Четвертий')
    await page.locator('#new').click()
    await expect(page.locator('#replaceDialog')).toBeVisible()
    await page.locator('#replaceDiscard').click()
    await expect(editor).toHaveText('')
    await file.setInputFiles({ name, mimeType: types[format], buffer })
    if (format === 'pdf') {
      await expect(page.locator('#pdfImportCanvas')).toBeVisible()
      await page.locator('#pdfImportText').click()
      await expect(page.locator('#pdfImportDialog')).toBeHidden()
    }
    await expect(page.locator('#name')).toHaveValue(title)
    if (format === 'docx' || format === 'md') {
      await expect(editor.locator('strong')).toHaveText(polish)
      await expect(editor.locator('em')).toHaveText(ukrainian)
      await expect(editor.locator(':scope > p')).toHaveText([lines[0], symbols, 'Koniec.'])
      await expect(editor.locator('ul > li')).toHaveText(['Róża', 'Світло'])
      await expect(editor.locator('ol')).toHaveAttribute('start', '3')
      await expect(editor.locator('ol > li')).toHaveText(['Trzeci', 'Четвертий'])
    } else if (format === 'txt') {
      await expect(editor.locator('p')).toHaveText(lines)
    } else {
      const text = (await editor.innerText()).split(/\n+/).map(s => s.trim()).filter(Boolean)
      // Маркери pdfmake у PDF є графічними колами, текстовий шар їх не містить.
      expect(text).toEqual([lines[0], symbols, 'Róża', 'Світло', '3. Trzeci', '4. Четвертий', 'Koniec.'])
    }
    expect(errors).toEqual([])
    expect(requests).toEqual([])
  })
}

test('PDF: відсутня гарнітура, помилка верстки, помилка потоку і неповний Blob', async () => {
  expect(() => registerFonts({}, () => {})).toThrow('PDF-FONT')
  await expect(collectPdf(() => { throw Error('layout') })).rejects.toThrow('PDF-LAYOUT')
  const broken = new EventEmitter()
  await expect(collectPdf(() => Object.assign(broken, {
    end: () => queueMicrotask(() => {
      broken.emit('error', Error('stream'))
      broken.emit('end')
    }),
  }))).rejects.toThrow('PDF-STREAM')
  const partial = new EventEmitter()
  await expect(collectPdf(() => Object.assign(partial, {
    end: () => {
      partial.emit('data', Buffer.from('%PDF-1.3'))
      partial.emit('end')
    },
  }))).rejects.toThrow('PDF-BLOB')
})

test('PDF: тайм-аут звільняє потік, пізній результат не заважає повторній спробі', async () => {
  let destroyed = 0
  const stream = Object.assign(new EventEmitter(), { end() {}, destroy() { destroyed++ } })
  await expect(collectPdf(() => stream, 10)).rejects.toThrow('PDF-TIMEOUT')
  stream.emit('data', Buffer.from('old'))
  stream.emit('end')
  expect(destroyed).toBe(1)
  const retry = new EventEmitter()
  const blob = await collectPdf(() => Object.assign(retry, {
    end: () => {
      retry.emit('data', Buffer.from('%PD'))
      retry.emit('data', Buffer.from('F-1.3\n%%EOF\n'))
      retry.emit('end')
    },
  }))
  expect(blob.type).toBe('application/pdf')
  expect(await blob.text()).toBe('%PDF-1.3\n%%EOF\n')
})

test('Збій запису DOCX не замінює документ, чернетка відновлюється', async ({ page }) => {
  await page.goto('/')
  const editor = page.locator('.tiptap')
  await editor.fill(polish + ' ' + ukrainian)
  await expect(page.locator('#draftSummary')).toHaveAttribute('data-state', 'saved')
  await page.evaluate(() => {
    Object.defineProperty(window, 'showSaveFilePicker', { configurable: true, value: async () => ({
      createWritable: async () => ({
        write: async () => { throw new DOMException('write failed', 'AbortError') },
        close: async () => {},
        abort: async () => { document.body.dataset.aborted = 'yes' },
      }),
    }) })
  })
  await page.locator('#new').click()
  await page.locator('#replaceSave').click()
  await page.locator('#saveConfirm').click()
  await expect(page.locator('body')).toHaveAttribute('data-aborted', 'yes')
  await expect(page.locator('#saveNotice')).toContainText('Nie udało się')
  await expect(page.locator('#saveDownload')).toBeHidden()
  await expect(page.locator('#saveConfirm')).toBeEnabled()
  await page.locator('#saveCancel').click()
  await expect(editor).toHaveText(polish + ' ' + ukrainian)
  await page.reload()
  await expect(editor).toHaveText(polish + ' ' + ukrainian)
})

test('PDF: збій створення Blob URL не закриває діалог, повторна спроба працює', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => {
    Object.defineProperty(window, 'showSaveFilePicker', { configurable: true, value: undefined })
    const create = URL.createObjectURL
    URL.createObjectURL = (blob) => {
      if (blob instanceof Blob && blob.type === 'application/pdf') {
        URL.createObjectURL = create
        throw new Error('test')
      }
      return create.call(URL, blob)
    }
  })
  await page.locator('.tiptap').fill(ukrainian)
  await page.locator('#save').click()
  await page.locator('[name=saveFormat][value=pdf]').check()
  await page.locator('#saveName').fill(title)
  await page.locator('#saveConfirm').click()
  await expect(page.locator('#saveNotice')).toContainText('Nie udało się')
  await expect(page.locator('#saveDownload')).toBeHidden()
  await expect(page.locator('#saveOpenPdf')).toBeHidden()
  await page.locator('#saveConfirm').click()
  await expect(page.locator('#saveDownload')).toHaveAttribute('download', title + '.pdf')
  await page.locator('#saveName').fill('Drugi')
  await expect(page.locator('#saveDownload')).not.toHaveAttribute('href', /^blob:/)
  await expect(page.locator('#saveOpenPdf')).toBeHidden()
  await page.locator('[name=saveFormat][value=txt]').check()
  await page.locator('#saveConfirm').click()
  await expect(page.locator('#saveDownload')).toHaveAttribute('download', 'Drugi.txt')
  await expect(page.locator('#saveOpenPdf')).toBeHidden()
  await page.locator('#saveCancel').click()
  await expect(page.locator('.tiptap')).toHaveText(ukrainian)
})

test.describe('Сенсорний екран', () => {
  test.use({ hasTouch: true, viewport: { width: 375, height: 667 }, isMobile: true })
  test('PDF: одне натискання після зміни імені, завантаження та закриття', async ({ page }) => {
    await page.goto('/')
    await page.evaluate(() => {
      Object.defineProperty(window, 'showSaveFilePicker', { configurable: true, value: undefined })
      const revoke = URL.revokeObjectURL
      URL.revokeObjectURL = url => {
        document.body.dataset.revoked = url
        revoke.call(URL, url)
      }
    })
    await page.locator('#uiLanguage').selectOption('uk')
    await page.locator('.tiptap').fill(symbols)
    await page.locator('#save').tap()
    await page.locator('input[name=saveFormat][value=pdf]').check()
    await page.locator('#saveName').fill(title)
    await page.locator('#saveConfirm').tap()
    const link = page.locator('#saveDownload')
    await expect(link).toBeVisible()
    await expect(page.locator('#saveOpenPdf')).toHaveText('Відкрити PDF')
    await expect(page.locator('#saveNotice')).toContainText('Зберегти у Файли')
    for (const selector of ['#saveDownload', '#saveOpenPdf', '#saveCancel']) {
      await expect(page.locator(selector)).toBeInViewport({ ratio: 0.99 })
    }
    expect(await page.locator('#saveDialog').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
    const url = await link.getAttribute('href')
    const [download] = await Promise.all([page.waitForEvent('download'), link.tap()])
    await page.locator('#saveCancel').tap()
    await expect(link).not.toHaveAttribute('href', /^blob:/)
    expect(await page.locator('body').getAttribute('data-revoked')).not.toBe(url)
    expect(await download.failure()).toBeNull()
    expect(download.suggestedFilename()).toBe(title + '.pdf')
    await expect(page.locator('.tiptap')).toHaveText(symbols)
  })
})

test('PDF: кілька сторінок і повторний запуск обробника з автономного HTML', async ({ page }) => {
  const requests = await openOffline(page)
  page.on('dialog', d => d.accept())
  const rows = Array.from({ length: 60 }, (_, i) => 'M' + (100 + i) + ' Łąka Їжак')
  await page.locator('#file').setInputFiles({
    name: 'Strony.txt', mimeType: 'text/plain', buffer: Buffer.from(rows.join('\n')),
  })
  await expect(page.locator('.tiptap p')).toHaveCount(rows.length)
  await page.locator('#save').click()
  await page.locator('input[name=saveFormat][value=pdf]').check()
  await page.locator('#saveName').fill('Strony')
  await page.locator('#saveConfirm').click()
  const link = page.locator('#saveDownload')
  await expect(link).toBeVisible()
  const [download] = await Promise.all([page.waitForEvent('download'), link.click()])
  const buffer = await readFile((await download.path())!)
  await page.locator('#saveCancel').click()
  await page.locator('.tiptap').fill('Zachowaj przed importem')
  for (let i = 0; i < 2; i++) {
    await page.locator('#file').setInputFiles({ name: 'Strony.pdf', mimeType: types.pdf, buffer })
    await expect(page.locator('#pdfImportCanvas')).toBeVisible()
    await page.locator('#pdfImportNext').click()
    await expect(page.locator('#pdfImportPage')).toHaveText(/^2 \/ [2-9]/)
    if (!i) {
      await page.locator('#pdfImportClose').click()
      await expect(page.locator('.tiptap')).toHaveText('Zachowaj przed importem')
    }
  }
  await page.locator('#pdfImportText').click()
  await expect(page.locator('#replaceDialog')).toBeVisible()
  await expect(page.locator('.tiptap')).toHaveText('Zachowaj przed importem')
  await page.locator('#replaceDiscard').click()
  await expect(page.locator('.tiptap')).toContainText(rows.at(-1)!)
  const text = await page.locator('.tiptap').innerText()
  expect(text.match(/M\d{3} Łąka Їжак/g)).toEqual(rows)
  expect(requests).toEqual([])
})
