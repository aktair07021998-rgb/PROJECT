import { test, expect } from '@playwright/test'

test('Журнал версій відкривається, містить повний журнал та не змінює документ', async ({ page }) => {
  await page.goto('/')
  const editor = page.getByRole('textbox', { name: 'Treść dokumentu' })
  await editor.fill('Próba')
  await page.locator('#historyOpen').click()
  await expect(page.locator('#historyDialog')).toBeVisible()
  await expect(page.locator('#historyContent')).toContainText('0.1.31')
  await expect(page.locator('#historyContent')).toContainText('0.1.33')
  await page.locator('#historyClose').click()
  await expect(editor).toHaveText('Próba')
  await page.locator('#uiLanguage').selectOption('uk')
  await page.locator('#historyOpen').click()
  await expect(page.locator('#historyTitle')).toHaveText('Журнал оновлень')
})
