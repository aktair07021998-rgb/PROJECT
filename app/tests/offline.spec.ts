import { readFileSync } from 'node:fs'
import { test, expect } from '@playwright/test'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
const offlineUrl = pathToFileURL(resolve('dist', `Editor-Prototype-${version}.html`)).href

test('Самодостатній HTML офлайн: форматування без повторного кліку', async ({ page, context }) => {
  await context.setOffline(true)
  await page.goto(offlineUrl)
  await expect(page.locator('.version')).toContainText(version)
  const editor = page.getByRole('textbox', { name: 'Treść dokumentu' })
  await editor.click()
  await page.keyboard.type('Start')
  await page.locator('#fontPicker').click()
  await page.locator('.font-preview-choice[data-font="Georgia"]').click()
  await expect(editor).toBeFocused()
  await page.keyboard.type(' FONT')
  await page.locator('#size').selectOption('24')
  await expect(editor).toBeFocused()
  await page.keyboard.type(' SIZE')
  await editor.click({ position: { x: 90, y: 70 } })
  await page.keyboard.press('End')
  await page.keyboard.type(' END')
  await expect(editor.locator('span').filter({ hasText: 'END' })).toHaveCSS('font-size', '32px')
  await expect(editor.locator('span').filter({ hasText: 'END' })).toHaveCSS('font-family', 'Georgia')
})

test('Офлайн HTML: палітра і клік після вибору кольору', async ({ page, context }) => {
  await context.setOffline(true)
  await page.goto(offlineUrl)
  const editor = page.getByRole('textbox', { name: 'Treść dokumentu' })
  await page.locator('#color').click()
  await page.locator('#color-palette [data-choice="#1855ba"]').click()
  await editor.click({ position: { x: 100, y: 130 } })
  await page.keyboard.type('Test')
  await expect(editor.locator('span').filter({ hasText: 'Test' })).toHaveCSS('color', 'rgb(24, 85, 186)')
})

test('Офлайн HTML: ширина аркуша змінюється без втрати тексту', async ({ page, context }) => {
  await context.setOffline(true)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(offlineUrl)
  await page.locator('.tiptap').fill('Dokument')
  await page.locator('#pageText').click()
  expect((await page.locator('#paperShell').boundingBox())!.width).toBeGreaterThan(1200)
  await page.locator('#pageFit').click()
  expect((await page.locator('#paperShell').boundingBox())!.width).toBeCloseTo(794, 0)
  await expect(page.locator('.tiptap')).toHaveText('Dokument')
})

test('Офлайн HTML: розширена бібліотека системних шрифтів', async ({ page, context }) => {
  await context.setOffline(true)
  await page.goto(offlineUrl)
  await page.locator('#fontPicker').click()
  await page.locator('.font-preview-choice[data-font="Liberation Serif"]').click()
  await page.keyboard.type('Zażółć gęślą jaźń.')
  await expect(page.locator('.tiptap span')).toHaveCSS('font-family', /Liberation Serif/)
  await expect(page.locator('.tiptap')).toHaveText('Zażółć gęślą jaźń.')
})

test('Офлайн HTML: збереження DOCX без інтернету', async ({ page, context }) => {
  await context.setOffline(true)
  await page.goto(offlineUrl)
  await page.evaluate(() =>
    Object.defineProperty(window, 'showSaveFilePicker', { value: undefined, configurable: true }),
  )
  await page.locator('.tiptap').fill('Modlitwa')
  await page.locator('#save').click()
  await page.locator('#saveConfirm').click()
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('#saveDownload').click(),
  ])
  expect(download.suggestedFilename()).toMatch(/\.docx$/)
})

test('Офлайн HTML: PDF з польськими символами', async ({ page, context }) => {
  await context.setOffline(true)
  await page.goto(offlineUrl)
  await page.evaluate(() =>
    Object.defineProperty(window, 'showSaveFilePicker', { value: undefined, configurable: true }),
  )
  await page.locator('.tiptap').fill('Zażółć gęślą jaźń.')
  await page.locator('#save').click()
  await page.locator('input[name=saveFormat][value=pdf]').check()
  await page.locator('#saveConfirm').click()
  const [file] = await Promise.all([page.waitForEvent('download'), page.locator('#saveDownload').click()])
  expect(file.suggestedFilename()).toMatch(/\.pdf$/)
})

test('Офлайн HTML: база і відновлення після перезавантаження', async ({ page, context }) => {
  await context.setOffline(true)
  await page.goto(offlineUrl)
  await page.locator('.tiptap').fill('Kopia offline')
  await expect(page.locator('#draftStatus')).toContainText('Kopia robocza zapisana')
  page.on('dialog', (d) => d.accept())
  await page.reload()
  await expect(page.locator('.tiptap')).toHaveText('Kopia offline')
})

test('Офлайн: власний розмір відновлюється з локальної копії', async ({ page, context }) => {
  await context.setOffline(true)
  await page.goto(offlineUrl)
  await page.locator('.tiptap').fill('Modlitwa')
  await page.locator('.tiptap').press('Control+a')
  await page.locator('#size').selectOption('custom')
  await page.locator('#customSize').fill('21')
  await page.locator('#customSize').press('Enter')
  await expect(page.locator('.tiptap span')).toHaveCSS('font-size', '28px')
  await expect(page.locator('#draftStatus')).toContainText('Kopia robocza zapisana')
  page.on('dialog', (d) => d.accept())
  await page.reload()
  await expect(page.locator('.tiptap span')).toHaveCSS('font-size', '28px')
})

test('Офлайн: параметри абзацу після перезавантаження', async ({ page, context }) => {
  await context.setOffline(true)
  await page.goto(offlineUrl)
  await page.locator('.tiptap').fill('Modlitwa')
  await page.locator('#paragraphOpen').click()
  await page.locator('#paragraphAdvanced summary').click()
  await page.locator('#para-lineHeight').fill('1,75')
  await page.locator('#para-indentFirst').fill('12')
  await page.locator('#paragraphApply').click()
  await expect(page.locator('#draftStatus')).toContainText('Kopia robocza zapisana')
  page.on('dialog', (d) => d.accept())
  await page.reload()
  await expect(page.locator('.tiptap p')).toHaveAttribute('data-line-height', '1.75')
  await expect(page.locator('.tiptap p')).toHaveCSS('text-indent', '16px')
})

test('Офлайн: параметри сторінки зберігаються та відновлюються, новий документ має A4', async ({
  page,
  context,
}) => {
  await context.setOffline(true)
  await page.goto(offlineUrl)
  await page.locator('.tiptap').fill('Offline A5')
  await page.locator('#pageOpen').click()
  await page.locator('#pageSize').selectOption('A5')
  await page.locator('#page-left').fill('12,5')
  await page.locator('#pageApply').click()
  await expect(page.locator('#draftStatus')).toContainText('Kopia robocza zapisana')
  page.on('dialog', (d) => d.accept())
  await page.reload()
  await expect(page.locator('.tiptap')).toHaveText('Offline A5')
  await page.locator('#pageOpen').click()
  await expect(page.locator('#pageSize')).toHaveValue('A5')
  await expect(page.locator('#page-left')).toHaveValue('12,5')
  await page.locator('#pageCancel').click()
  await page.locator('#new').click()
  await page.locator('#replaceDiscard').click()
  await expect(page.locator('.tiptap')).toHaveText('')
  await page.locator('#pageOpen').click()
  await expect(page.locator('#pageSize')).toHaveValue('A4')
  await expect(page.locator('#page-left')).toHaveValue('10')
})

test('Autonomiczny System Center offline: без мережі, Unicode count', async ({ page, context }) => {
  await context.setOffline(true)
  await page.goto(offlineUrl)
  await page.locator('.tiptap').fill('Kot 🐈')
  await expect(page.locator('#wordCount')).toHaveText('Słowa: 1 · Znaki: 5')
  await page.locator('#systemOpen').click()
  await expect(page.locator('#systemDialog')).toBeVisible()
  await expect(page.locator('#systemMetrics')).toContainText('Uruchomienie')
  await page.locator('#systemClose').click()
  await expect(page.locator('.tiptap')).toHaveText('Kot 🐈')
})

test('Офлайн UA: збережений вибір, діалоги, новий документ', async ({ page, context }) => {
  await context.setOffline(true)
  await page.addInitScript(() => {
    localStorage.setItem('project-editor.language.v1', 'uk')
  })
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto(offlineUrl)
  await expect(page.locator('html')).toHaveAttribute('lang', 'uk')
  await expect(page.locator('#name')).toHaveValue('Новий документ')
  await expect(page.locator('#save')).toHaveText('Зберегти')
  await page.locator('.tiptap').fill('Українська мова')
  await expect(page.locator('#draftStatus')).toContainText('Робочу копію збережено')
  await page.locator('#toolToggle').click()
  await page.locator('#paragraphOpen').click()
  await expect(page.locator('#paragraphTitle')).toHaveText('Абзац')
  await page.locator('#paragraphCancel').click()
  await page.locator('#save').click()
  await expect(page.locator('#saveTitle')).toHaveText('Зберегти документ')
  await expect(page.locator('#saveDialog')).toContainText('Текст (.txt)')
  await page.locator('#saveCancel').click()
  await page.locator('#systemOpen').click()
  await expect(page.locator('#uiLanguage')).toHaveValue('uk')
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(320)
  await page.locator('#systemClose').click()
  await expect(page.locator('.tiptap')).toHaveText('Українська мова')
})
