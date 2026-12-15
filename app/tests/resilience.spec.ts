import { test, expect } from '@playwright/test'

test('Дві вкладки перед закриттям зберігають різні версії окремо', async ({ page, context }) => {
  await page.goto('/')
  const stale = await context.newPage()
  await stale.goto('/')
  await stale.locator('.tiptap').waitFor()
  await page.locator('.tiptap').fill('Najnowszy dokument')
  await expect(page.locator('#draftSummary')).toHaveAttribute('data-state', 'saved')
  await stale.locator('.tiptap').fill('Druga wersja')
  await stale.evaluate(() => window.dispatchEvent(new Event('pagehide')))
  await stale.close()
  page.on('dialog', (d) => d.accept())
  await page.reload()
  await expect(page.locator('.tiptap')).toHaveText('Najnowszy dokument')
  await expect(page.locator('#status')).toContainText('innej karty')
  await page.locator('#recoveryOpen').click()
  await page.locator('#recoveryList button').filter({ hasText: 'Inna karta' }).click()
  await page.locator('#replaceDiscard').click()
  await expect(page.locator('.tiptap')).toHaveText('Druga wersja')
  await expect(page.locator('#draftSummary')).toHaveAttribute('data-state', 'saved')
  await page.locator('#recoveryOpen').click()
  await expect(page.locator('#recoveryList button')).toHaveCount(2)
})

test('Помилка квоти обох сховищ не дозволяє замінити документ', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto('/')
  await page.locator('.tiptap').fill('Zapisana wersja')
  await expect(page.locator('#draftSummary')).toHaveAttribute('data-state', 'saved')
  await page.evaluate(() => {
    const fail = () => {
      throw new DOMException('No space', 'QuotaExceededError')
    }
    Storage.prototype.setItem = fail
    IDBObjectStore.prototype.put = fail
    Object.defineProperty(window, 'showSaveFilePicker', { value: undefined })
  })
  await page.locator('.tiptap').fill('Edycja po błędzie')
  await expect(page.locator('#draftSummary')).toHaveAttribute('data-state', 'problem')
  await expect(page.locator('#draftStatus')).toBeVisible()
  await page.click('#new')
  await page.click('#replaceDiscard')
  await expect(page.locator('#status')).toContainText('Nie można')
  await expect(page.locator('.tiptap')).toHaveText('Edycja po błędzie')
  await page.click('#save')
  await page.check('[name=saveFormat][value=txt]')
  await page.click('#saveConfirm')
  await expect(page.locator('#saveDownload')).toBeVisible()
  expect(
    await page
      .locator('#saveDownload')
      .evaluate(async (a: HTMLAnchorElement) => (await fetch(a.href)).text()),
  ).toBe('Edycja po błędzie')
  await page.click('#saveCancel')
  page.on('dialog', (d) => d.accept())
  await page.reload()
  await expect(page.locator('.tiptap')).toHaveText('Zapisana wersja')
})

test('Невдалий локальний запис після імпорту також блокує заміну', async ({ page }) => {
  await page.goto('/')
  await page.locator('.tiptap').waitFor()
  await page.evaluate(() => {
    IDBObjectStore.prototype.put = () => {
      throw new DOMException('Full', 'QuotaExceededError')
    }
  })
  await page.setInputFiles('#file', {
    name: 'import.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('Dokument z pliku'),
  })
  await expect(page.locator('#draftSummary')).toHaveAttribute('data-state', 'problem')
  await page.click('#new')
  await expect(page.locator('#status')).toContainText('Nie można')
  await expect(page.locator('.tiptap')).toHaveText('Dokument z pliku')
})

test('Помилковий власний формат не псує стандартний, маленьке поле відхиляється', async ({ page }) => {
  await page.goto('/')
  await page.selectOption('#quickPageSize', 'CUSTOM')
  await expect(page.locator('#pageCustomFields')).toBeVisible()
  await page.fill('#pageCustomWidth', '70')
  await page.fill('#page-left', '37')
  await page.fill('#page-right', '33')
  await page.click('#pageApply')
  await expect(page.locator('#pageError')).toBeVisible()
  await page.fill('#pageCustomWidth', '')
  await page.selectOption('#pageSize', 'A4')
  await page.click('#pageApply')
  await expect(page.locator('#pageDialog')).toBeHidden()
  await expect(page.locator('#quickPageSize')).toHaveValue('A4')
})

test('A6, нумерація, напрям і форматування після перезапуску', async ({ page }) => {
  await page.goto('/')
  const e = page.locator('.tiptap')
  await e.fill('Tekst dokumentu')
  await e.press('Control+a')
  await page.click('#italic')
  await page.click('#pageOpen')
  await page.selectOption('#pageSize', 'A6')
  await page.selectOption('#pageOrientation', 'landscape')
  await page.check('#pageNumbers')
  await page.uncheck('#pageGuides')
  await page.click('#pageApply')
  await expect(page.locator('#draftSummary')).toHaveAttribute('data-state', 'saved')
  page.on('dialog', (d) => d.accept())
  await page.reload()
  await expect(e.locator('em')).toHaveText('Tekst dokumentu')
  await expect(page.locator('.plc-number')).toHaveText('1')
  await expect(page.locator('.plc-guide')).toHaveCount(0)
  expect((await page.locator('.plc-sheet').boundingBox())!.width).toBeCloseTo((148 * 96) / 25.4, 0)
})

for (const lang of ['pl', 'uk']) {
  test('Інтерфейс ' + lang + ' на телефоні й ПК без перекриття', async ({ page }) => {
    for (const [width, height] of [
      [320, 620],
      [390, 844],
      [600, 860],
      [760, 920],
      [1280, 720],
      [1920, 1080],
    ]) {
      await page.setViewportSize({ width, height })
      await page.goto('/')
      await page.selectOption('#uiLanguage', lang)
      await expect(page.locator('html')).toHaveAttribute('lang', lang)
      const checkWidth = async () =>
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
      await checkWidth()
      if (width <= 600) {
        await expect(page.locator('#pageText')).toHaveAttribute('aria-pressed', 'true')
        expect(
          (await page.locator('#infoBar').boundingBox())!.y -
            (await page.locator('#editor').boundingBox())!.y,
        ).toBeGreaterThan(170)
        await page.click('#toolToggle')
        await expect(page.locator('#fontPicker')).toBeVisible()
        await checkWidth()
        await page.click('#toolToggle')
      }
      if (width >= 1280) {
        const row = await page.locator('.toolbar').boundingBox()
        expect(row!.height).toBeLessThan(80)
      }
      await page.click('#infoToggle')
      await expect(page.locator('#wordCount')).toBeVisible()
      await page.click('#infoToggle')
      if (width <= 760) await expect(page.locator('#wordCount')).toBeHidden()
      await page.click('#helpOpen')
      await expect(page.locator('#helpDialog')).toBeVisible()
      await page.click('#helpClose')
    }
  })
}

test('Друк і PDF доступні без пошуку внизу діалогу на телефоні', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 620 })
  await page.goto('/')
  await page.selectOption('#uiLanguage', 'uk')
  await page.click('#pageOpen')
  await page.selectOption('#pageSize', 'CUSTOM')
  for (const id of ['pagePrint', 'pagePreview', 'pageCancel', 'pageApply']) {
    await expect(page.locator('#' + id)).toBeInViewport({ ratio: 1 })
  }
  await page.click('#pageCancel')
  await expect(page.locator('#quickPageSize')).toHaveValue('A4')
})

test('Увімкнення контрасту не змінює вміст чи кольори в редакторі', async ({ page }) => {
  await page.goto('/')
  const e = page.locator('.tiptap')
  await e.fill('Jasny tekst')
  await e.press('Control+a')
  await page.click('#color')
  await page.click('#color-palette [data-choice="#ffffff"]')
  const original = await e.innerHTML()
  await page.click('#pageOpen')
  await expect(page.locator('#pageInk')).toBeVisible()
  await page.check('#pageContrast')
  await page.click('#pageApply')
  await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')))
  await page.emulateMedia({ media: 'print' })
  await expect(e.locator('span')).toHaveCSS('color', 'rgb(32, 33, 36)')
  await page.emulateMedia({ media: 'screen' })
  expect(await e.innerHTML()).toBe(original)
  await expect(e.locator('span')).toHaveCSS('color', 'rgb(255, 255, 255)')
  await page.click('#save')
  await page.check('[name=saveFormat][value=pdf]')
  await expect(page.locator('#saveContrast')).toBeChecked()
  await page.check('[name=saveFormat][value=docx]')
  await expect(page.locator('#saveInk')).toBeHidden()
})

test('Скасування вікна друку або перегляду не зачіпає текст, стиль та undo', async ({ page }) => {
  await page.goto('/')
  const e = page.locator('.tiptap')
  await e.fill('Zapisz')
  await e.press('Control+a')
  await page.click('#bold')
  await page.fill('#name', 'Nowy dokument')
  await page.selectOption('#uiLanguage', 'uk')
  await expect(page.locator('#name')).toHaveValue('Nowy dokument')
  await expect(e.locator('strong')).toHaveText('Zapisz')
  await page.click('#pageOpen')
  await page.click('#pagePreview')
  await page.click('#previewClose')
  await page.click('#pageOpen')
  await page.click('#pageCancel')
  await expect(e.locator('strong')).toHaveText('Zapisz')
  await page.click('#undo')
  await expect(e.locator('strong')).toHaveCount(0)
  await expect(e).toHaveText('Zapisz')
})
