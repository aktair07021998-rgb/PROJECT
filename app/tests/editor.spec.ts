import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('textbox', { name: 'Treść dokumentu' })).toBeVisible()
})

test('Запуск, польський інтерфейс і введення тексту', async ({ page }) => {
  await expect(page.getByText('Edytor tekstu', { exact: true })).toBeVisible()
  const editor = page.getByRole('textbox', { name: 'Treść dokumentu' })
  await editor.fill('Zażółć gęślą jaźń. Український текст.')
  await expect(editor).toHaveText('Zażółć gęślą jaźń. Український текст.')
  await expect(page.getByRole('status')).toContainText('Zmiany nie są zapisywane')
})

test('Форматування виділеного тексту та undo/redo', async ({ page }) => {
  const editor = page.getByRole('textbox', { name: 'Treść dokumentu' })
  await editor.fill('Próba')
  await editor.press('Control+a')
  await page.locator('#bold').click()
  await expect(editor.locator('strong')).toHaveText('Próba')
  await page.locator('#undo').click()
  await expect(editor.locator('strong')).toHaveCount(0)
  await page.locator('#redo').click()
  await expect(editor.locator('strong')).toHaveText('Próba')
  await editor.press('Control+a')
  await page.locator('#italic').click()
  await expect(editor.locator('em')).toHaveText('Próba')
  await page.locator('#underline').click()
  await expect(editor.locator('u')).toHaveText('Próba')
})

test('Шрифт, розмір, кольори та вирівнювання', async ({ page }) => {
  const editor = page.getByRole('textbox', { name: 'Treść dokumentu' })
  await editor.fill('Kolory')
  await editor.press('Control+a')
  await page.locator('#font').selectOption('Arial')
  await page.locator('#size').selectOption('18')
  await expect(editor.locator('span').first()).toHaveCSS('font-family', 'Arial')
  await expect(editor.locator('span').first()).toHaveCSS('font-size', '24px')
  for (const [id, value] of [['color', '#ff0000'], ['highlight', '#ffff00']]) {
    await page.locator('#' + id).evaluate((node, color) => {
      const input = node as HTMLInputElement
      input.value = color
      input.dispatchEvent(new Event('change', { bubbles: true }))
    }, value)
  }
  await expect(editor.locator('span').first()).toHaveCSS('color', 'rgb(255, 0, 0)')
  await expect(editor.locator('span').first()).toHaveCSS('background-color', 'rgb(255, 255, 0)')
  await page.locator('#align').selectOption('center')
  await expect(editor.locator('p')).toHaveCSS('text-align', 'center')
})

test('Списки, новий документ та відмова від заміни', async ({ page }) => {
  const editor = page.getByRole('textbox', { name: 'Treść dokumentu' })
  await editor.fill('Pierwszy')
  await page.locator('#bullet').click()
  await expect(editor.locator('ul li')).toHaveText('Pierwszy')
  await page.locator('#ordered').click()
  await expect(editor.locator('ol li')).toHaveText('Pierwszy')
  page.once('dialog', dialog => dialog.dismiss())
  await page.locator('#new').click()
  await expect(editor).toHaveText('Pierwszy')
  page.once('dialog', dialog => dialog.accept())
  await page.locator('#new').click()
  await expect(editor).toHaveText('')
  await expect(page.locator('#undo')).toBeDisabled()
})

test('Імпорт і експорт TXT', async ({ page }) => {
  const editor = page.getByRole('textbox', { name: 'Treść dokumentu' })
  await page.locator('#file').setInputFiles({ name: 'proba.txt', mimeType: 'text/plain', buffer: Buffer.from('Zażółć gęślą jaźń.') })
  await expect(editor).toHaveText('Zażółć gęślą jaźń.')
  await expect(page.locator('#name')).toHaveValue('proba')
  page.once('dialog', dialog => dialog.accept())
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#save').click()])
  expect(download.suggestedFilename()).toBe('proba.txt')
  const path = await download.path()
  expect(await readFile(path!, 'utf8')).toBe('Zażółć gęślą jaźń.')
})

test('Темний аркуш і світлий текст за замовчуванням', async ({ page }) => {
  await expect(page.locator('.paper')).toHaveCSS('background-color', 'rgb(17, 19, 22)')
  await expect(page.getByRole('textbox', { name: 'Treść dokumentu' })).toHaveCSS('color', 'rgb(242, 244, 247)')
})

test('Розмір і кольори залишаються після кліку та продовження введення', async ({ page }) => {
  const editor = page.getByRole('textbox', { name: 'Treść dokumentu' })
  await editor.fill('Stary tekst')
  await editor.press('End')
  await page.locator('#size').selectOption('24')
  await page.locator('#font').selectOption('Arial')
  for (const [id, value] of [['color', '#ff0000'], ['highlight', '#ffff00']]) {
    await page.locator('#' + id).evaluate((node, color) => {
      const input = node as HTMLInputElement
      input.value = color
      input.dispatchEvent(new Event('change', { bubbles: true }))
    }, value)
  }
  await editor.click({ position: { x: 140, y: 70 } })
  await editor.press('End')
  await editor.press('Enter')
  await editor.pressSequentially('Nowy tekst')
  const span = editor.locator('span').filter({ hasText: 'Nowy tekst' })
  await expect(span).toHaveCSS('font-size', '32px')
  await expect(span).toHaveCSS('font-family', 'Arial')
  await expect(span).toHaveCSS('color', 'rgb(255, 0, 0)')
  await expect(span).toHaveCSS('background-color', 'rgb(255, 255, 0)')
  await expect(page.locator('#size')).toHaveValue('24')
  await page.locator('#clearHighlight').click()
  await editor.pressSequentially(' Bez tła')
  await expect(editor.locator('span').filter({ hasText: 'Bez tła' })).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
})

test('Після вибору шрифту або розміру можна відразу друкувати з клавіатури', async ({ page }) => {
  const editor = page.getByRole('textbox', { name: 'Treść dokumentu' })
  await editor.click()
  await page.keyboard.type('Stary')
  await page.locator('#font').selectOption('Verdana')
  await expect(editor).toBeFocused()
  await page.keyboard.type(' FONT')
  await page.locator('#size').selectOption('36')
  await expect(editor).toBeFocused()
  await page.keyboard.type(' SIZE')
  const span = editor.locator('span').filter({ hasText: 'SIZE' })
  await expect(span).toHaveCSS('font-family', 'Verdana')
  await expect(span).toHaveCSS('font-size', '48px')
  await expect(editor.locator('p')).toHaveText('Stary FONT SIZE')
  await expect(editor.locator('span').filter({ hasText: 'Stary' })).toHaveCount(0)
})

test('Стиль витримує кліки в різних абзацах, поза аркушем і повторне введення', async ({ page }) => {
  const editor = page.getByRole('textbox', { name: 'Treść dokumentu' })
  await editor.click()
  await page.keyboard.type('Pierwszy')
  await page.keyboard.press('Enter')
  await page.keyboard.type('Drugi')
  await page.locator('#size').selectOption('24')
  await page.locator('#font').selectOption('Arial')
  await page.locator('#bold').click()
  await editor.locator('p').first().click()
  await page.keyboard.press('Home')
  await page.keyboard.type('ABC')
  await page.locator('#name').click()
  await page.waitForTimeout(100)
  await expect(page.locator('#name')).toBeFocused()
  await editor.locator('p').nth(1).click()
  await page.keyboard.press('End')
  await page.keyboard.type('XYZ')
  for (const word of ['ABC', 'XYZ']) {
    const span = editor.locator('span').filter({ hasText: word })
    await expect(span).toHaveCSS('font-size', '32px')
    await expect(span).toHaveCSS('font-family', 'Arial')
    await expect(editor.locator('strong').filter({ hasText: word })).toHaveCount(1)
  }
  await expect(page.locator('#size')).toHaveValue('24')
  await expect(page.locator('#font')).toHaveValue('Arial')
})
