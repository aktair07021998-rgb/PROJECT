import { test, expect } from '@playwright/test'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

test('Самодостатній HTML офлайн: форматування без повторного кліку', async ({ page, context }) => {
  await context.setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/Editor-Prototype-0.1.2.html')).href)
  const editor = page.getByRole('textbox', { name: 'Treść dokumentu' })
  await editor.click()
  await page.keyboard.type('Start')
  await page.locator('#font').selectOption('Georgia')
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
