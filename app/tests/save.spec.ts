import { zipSync, strToU8 } from 'fflate'
import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'

test('Єдине вікно збереження: DOCX з форматуванням, реальний ZIP OOXML', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() =>
    Object.defineProperty(window, 'showSaveFilePicker', { value: undefined, configurable: true }),
  )
  const editor = page.locator('.tiptap')
  await editor.fill('Zażółć gęślą jaźń.')
  await editor.press('Control+a')
  await page.locator('#bold').click()
  await page.locator('#fontPicker').click()
  await page.locator('.font-preview-choice[data-font="Georgia"]').click()
  await page.locator('#size').selectOption('18')
  await page.locator('#align').selectOption('center')
  await page.locator('#save').click()
  await expect(page.locator('#saveDialog')).toBeVisible()
  await page.locator('#saveName').fill('Modlitwa')
  await page.locator('#saveConfirm').click()
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('#saveDownload').click(),
  ])
  expect(download.suggestedFilename()).toBe('Modlitwa.docx')
  const path = (await download.path())!
  expect((await readFile(path)).subarray(0, 2).toString()).toBe('PK')
  const xml = execFileSync('unzip', ['-p', path, 'word/document.xml'], { encoding: 'utf8' })
  expect(xml).toContain('Zażółć gęślą jaźń.')
  expect(xml).toContain('w:ascii="Georgia"')
  expect(xml).toContain('w:sz w:val="36"')
  expect(xml).toContain('<w:b')
  expect(xml).toContain('w:val="center"')
})

test('Вибір системного шляху та запис TXT через picker', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => {
    const w = window as any
    w.showSaveFilePicker = async (options: any) => {
      w.picked = options.suggestedName
      return {
        createWritable: async () => ({
          write: async (blob: Blob) => {
            w.written = await blob.text()
          },
          close: async () => {
            w.writerClosed = true
          },
          abort: async () => {},
        }),
      }
    }
  })
  await page.locator('.tiptap').fill('Tekst')
  await page.locator('#save').click()
  await page.locator('#saveName').fill('Próba')
  await page.locator('input[name=saveFormat][value=txt]').check()
  await page.locator('#saveConfirm').click()
  await expect(page.locator('#status')).toHaveText('Plik zapisany.')
  expect(
    await page.evaluate(() => [
      (window as any).picked,
      (window as any).written,
      (window as any).writerClosed,
    ]),
  ).toEqual(['Próba.txt', 'Tekst', true])
})

test('PDF — реальний файл; скасування не запускає експорт', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() =>
    Object.defineProperty(window, 'showSaveFilePicker', { value: undefined, configurable: true }),
  )
  await page.locator('.tiptap').fill('Zażółć gęślą jaźń.')
  await page.locator('#save').click()
  await page.locator('input[name=saveFormat][value=pdf]').check()
  await page.locator('#saveCancel').click()
  await expect(page.locator('#saveDialog')).toBeHidden()
  await page.locator('#save').click()
  await page.locator('#saveName').fill('Ogłoszenie')
  await page.locator('#saveConfirm').click()
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('#saveDownload').click(),
  ])
  expect(download.suggestedFilename()).toBe('Ogłoszenie.pdf')
  expect((await readFile((await download.path())!)).subarray(0, 5).toString()).toBe('%PDF-')
})

test('Заблокований picker залишає явне завантаження і документ', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => {
    ;(window as any).showSaveFilePicker = async () => {
      throw new DOMException('Blocked', 'SecurityError')
    }
  })
  await page.locator('.tiptap').fill('Tekst')
  await page.locator('#save').click()
  await page.locator('input[name=saveFormat][value=txt]').check()
  await page.locator('#saveConfirm').click()
  await expect(page.locator('#saveDialog')).toBeVisible()
  await expect(page.locator('#saveNotice')).toContainText('Nie można otworzyć')
  await expect(page.locator('#saveDownload')).toBeVisible()
  const [file] = await Promise.all([page.waitForEvent('download'), page.locator('#saveDownload').click()])
  expect(await readFile((await file.path())!, 'utf8')).toBe('Tekst')
  await page.locator('#saveCancel').click()
  await expect(page.locator('.tiptap')).toHaveText('Tekst')
})
test('Скасування системного діалогу не оголошує файл збереженим', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => {
    ;(window as any).showSaveFilePicker = async () => {
      throw new DOMException('Canceled', 'AbortError')
    }
  })
  await page.locator('#save').click()
  await page.locator('#saveConfirm').click()
  await expect(page.locator('#saveNotice')).toContainText('Anulowano')
  await expect(page.locator('#saveDownload')).toBeHidden()
  await expect(page.locator('#status')).not.toHaveText('Plik zapisany.')
})

// Наскрізний файловий цикл.
test('DOCX round-trip: текст і основні стилі', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() =>
    Object.defineProperty(window, 'showSaveFilePicker', { value: undefined, configurable: true }),
  )
  const editor = page.locator('.tiptap')
  await editor.fill('Zażółć gęślą jaźń.')
  await editor.press('Control+a')
  await page.locator('#bold').click()
  await page.locator('#fontPicker').click()
  await page.locator('.font-preview-choice[data-font="Georgia"]').click()
  await page.locator('#size').selectOption('18')
  await page.locator('#align').selectOption('center')
  await page.locator('#save').click()
  await page.locator('#saveConfirm').click()
  const [d] = await Promise.all([page.waitForEvent('download'), page.locator('#saveDownload').click()])
  const buffer = await readFile((await d.path())!)
  await page.locator('#saveCancel').click()
  await page
    .locator('#file')
    .setInputFiles({
      name: 'proba.docx',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      buffer,
    })
  await page.locator('#replaceDiscard').click()
  await expect(editor).toHaveText('Zażółć gęślą jaźń.')
  await expect(editor.locator('strong')).toBeVisible()
  await expect(editor.locator('span')).toHaveCSS('font-size', '24px')
  await expect(editor.locator('p')).toHaveCSS('text-align', 'center')
})
test('Автозапис і відновлення після reload', async ({ page }) => {
  await page.goto('/')
  await page.locator('#name').fill('Modlitwa')
  await page.locator('.tiptap').fill('Tekst roboczy')
  await page.locator('.tiptap').press('Control+a')
  await page.locator('#bold').click()
  await expect(page.locator('#draftStatus')).toContainText('Kopia robocza zapisana')
  page.on('dialog', (d) => d.accept())
  await page.reload()
  await expect(page.locator('#name')).toHaveValue('Modlitwa')
  await expect(page.locator('.tiptap strong')).toHaveText('Tekst roboczy')
  await expect(page.locator('#status')).toContainText('Odzyskano')
})
test('Зберегти перед новим: тільки підтверджений DOCX дозволяє заміну', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => {
    ;(window as any).showSaveFilePicker = async () => ({
      createWritable: async () => ({ write: async () => {}, close: async () => {}, abort: async () => {} }),
    })
  })
  await page.locator('.tiptap').fill('Stary')
  await page.locator('#new').click()
  await page.locator('#replaceSave').click()
  await page.locator('#saveConfirm').click()
  await expect(page.locator('.tiptap')).toHaveText('')
  await expect(page.locator('#replaceDialog')).toBeHidden()
})
test('Пошкоджений DOCX залишає активний текст', async ({ page }) => {
  await page.goto('/')
  await page.locator('.tiptap').fill('Nie usuwać')
  await page
    .locator('#file')
    .setInputFiles({
      name: 'broken.docx',
      mimeType: 'application/octet-stream',
      buffer: Buffer.from('bad'),
    })
  await expect(page.locator('#status')).toContainText('Nie udało')
  await expect(page.locator('.tiptap')).toHaveText('Nie usuwać')
})

test('Скасування збереження перед новим зберігає документ', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => {
    ;(window as any).showSaveFilePicker = async () => {
      throw new DOMException('Cancel', 'AbortError')
    }
  })
  await page.locator('.tiptap').fill('Nie usuwać')
  await page.locator('#new').click()
  await page.locator('#replaceSave').click()
  await page.locator('#saveConfirm').click()
  await expect(page.locator('#saveNotice')).toContainText('Anulowano')
  await page.locator('#saveCancel').click()
  await expect(page.locator('.tiptap')).toHaveText('Nie usuwać')
  await page.locator('#new').click()
  await expect(page.locator('#replaceDialog')).toBeVisible()
})
test('Підтверджений TXT не очищає стан незбереженого Word', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => {
    ;(window as any).showSaveFilePicker = async () => ({
      createWritable: async () => ({ write: async () => {}, close: async () => {}, abort: async () => {} }),
    })
  })
  await page.locator('.tiptap').fill('Tekst')
  await page.locator('#save').click()
  await page.locator('input[name=saveFormat][value=txt]').check()
  await page.locator('#saveConfirm').click()
  await expect(page.locator('#saveDialog')).toBeHidden()
  await page.locator('#new').click()
  await expect(page.locator('#replaceDialog')).toBeVisible()
})
test('Небезпечний або непідтримуваний DOCX не замінює документ', async ({ page }) => {
  await page.goto('/')
  const w = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
  const cases = [
    {
      xml: '<w:document xmlns:w="' + w + '"><w:body><w:tbl/></w:body></w:document>',
      expected: 'nieobsługiwane',
    },
    {
      xml:
        '<w:wrong xmlns:w="' +
        w +
        '"><w:body><w:p><w:r><w:t>Nieprawidłowy</w:t></w:r></w:p></w:body></w:wrong>',
      expected: 'Nie udało',
    },
    {
      xml:
        '<!DOCTYPE w:document [<!ENTITY x "x">]><w:document xmlns:w="' +
        w +
        '"><w:body><w:p/></w:body></w:document>',
      expected: 'Nie udało',
    },
  ]
  for (const [i, item] of cases.entries()) {
    const original = 'Nie usuwać ' + i
    await page.locator('.tiptap').fill(original)
    const buffer = Buffer.from(zipSync({ 'word/document.xml': strToU8(item.xml) }))
    await page
      .locator('#file')
      .setInputFiles({
        name: 'invalid.docx',
        mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        buffer,
      })
    await expect(page.locator('#status')).toContainText(item.expected)
    await expect(page.locator('.tiptap')).toHaveText(original)
    await expect(page.locator('#replaceDialog')).toBeHidden()
  }
})

test('Формат сторінки, поля, PDF-підгляд та DOCX round-trip', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() =>
    Object.defineProperty(window, 'showSaveFilePicker', { value: undefined, configurable: true }),
  )
  const e = page.locator('.tiptap')
  await e.fill('Dokument A5')
  await page.locator('#pageOpen').click()
  await expect(page.locator('#pageSize')).toHaveValue('A4')
  await page.locator('#pageSize').selectOption('A5')
  await page.locator('#page-top').fill('15')
  await page.locator('#page-right').fill('10')
  await page.locator('#page-bottom').fill('25')
  await page.locator('#page-left').fill('12,5')
  await page.locator('#pagePreview').click()
  await expect(page.locator('#previewLink')).toBeVisible({ timeout: 30000 })
  const pdf = await page.locator('#previewLink').getAttribute('href')
  const result = await page.evaluate(async (url) => {
    const blob = await (await fetch(url!)).blob()
    const data = new TextDecoder('latin1').decode(await blob.arrayBuffer())
    return { type: blob.type, header: data.slice(0, 5), box: data.match(/\/MediaBox\s*\[([^\]]+)\]/)?.[1] }
  }, pdf)
  expect(result.header).toBe('%PDF-')
  const box = result.box!.trim().split(/\s+/).map(Number)
  expect(box[2]).toBeCloseTo(419.5276, 1)
  expect(box[3]).toBeCloseTo(595.2756, 1)
  await page.locator('#previewClose').click()
  await expect(page.locator('#fileState')).toContainText('niezapisane')
  await page.locator('#save').click()
  await page.locator('#saveConfirm').click()
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('#saveDownload').click(),
  ])
  const path = (await download.path())!
  const xml = execFileSync('unzip', ['-p', path, 'word/document.xml'], { encoding: 'utf8' })
  expect(xml).toContain('w:w="8391"')
  expect(xml).toContain('w:h="11906"')
  for (const [key, value] of [
    ['top', '850'],
    ['right', '567'],
    ['bottom', '1417'],
    ['left', '709'],
  ])
    expect(xml).toContain('w:' + key + '="' + value + '"')
  await page.locator('#saveCancel').click()
  await page
    .locator('#file')
    .setInputFiles(
      path.endsWith('.docx')
        ? path
        : {
            name: 'roundtrip.docx',
            mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            buffer: await readFile(path),
          },
    )
  await page.locator('#replaceDiscard').click()
  await expect(e).toHaveText('Dokument A5')
  await page.locator('#pageOpen').click()
  await expect(page.locator('#pageSize')).toHaveValue('A5')
  await expect(page.locator('#page-left')).toHaveValue('12,5')
  await page.locator('#pageCancel').click()
})
test('Невалідні поля, скасування і виклик друку з геометрією', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => {
    window.print = () => {
      ;(window as any).printCalls = ((window as any).printCalls || 0) + 1
      window.dispatchEvent(new Event('beforeprint'))
    }
  })
  await page.locator('#pageOpen').click()
  await page.locator('#page-top').fill('99')
  await page.locator('#pageApply').click()
  await expect(page.locator('#pageError')).toBeVisible()
  await page.locator('#pageCancel').click()
  await page.locator('#pageOpen').click()
  await expect(page.locator('#page-top')).toHaveValue('10')
  await page.locator('#pageSize').selectOption('LETTER')
  await page.locator('#page-top').fill('15')
  await page.locator('#pagePrint').click()
  expect(await page.evaluate(() => (window as any).printCalls)).toBe(1)
  expect(await page.locator('#printPageRules').textContent()).toContain(
    '@page{size:215.9mm 279.4mm;margin:15mm 10mm 10mm 10mm;',
  )
  await expect(page.locator('#pageDialog')).toBeHidden()
  await expect(page.locator('#fileState')).toContainText('niezapisane')
  await page.emulateMedia({ media: 'print' })
  await expect(page.locator('header')).toBeHidden()
  await expect(page.locator('#infoBar')).toBeHidden()
  await expect(page.locator('.tiptap')).toBeVisible()
})
