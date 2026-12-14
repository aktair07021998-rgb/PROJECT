import { test, expect } from '@playwright/test'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

test('Самодостатній HTML офлайн: форматування без повторного кліку', async ({ page, context }) => {
  await context.setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/Editor-Prototype-0.1.13.html')).href)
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

test('Офлайн HTML: палітра і клік після вибору кольору', async ({ page, context }) => {
  await context.setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/Editor-Prototype-0.1.13.html')).href)
  const editor = page.getByRole('textbox', { name: 'Treść dokumentu' })
  await page.locator('#color').click()
  await page.locator('#color-palette [data-choice="#1855ba"]').click()
  await editor.click({ position: { x: 100, y: 130 } })
  await page.keyboard.type('Test')
  await expect(editor.locator('span').filter({ hasText: 'Test' })).toHaveCSS('color', 'rgb(24, 85, 186)')
})

test('Офлайн HTML: ширина аркуша змінюється без втрати тексту', async ({ page, context }) => {
  await context.setOffline(true)
  await page.setViewportSize({width:1440,height:900})
  await page.goto(pathToFileURL(resolve('dist/Editor-Prototype-0.1.13.html')).href)
  await page.locator('.tiptap').fill('Dokument')
  await page.locator('#paperFull').click()
  expect((await page.locator('#paperShell').boundingBox())!.width).toBeGreaterThan(1200)
  await page.locator('#paperDefault').click()
  await expect(page.locator('#paperShell')).toHaveCSS('width','794px')
  await expect(page.locator('.tiptap')).toHaveText('Dokument')
})

test('Офлайн HTML: розширена бібліотека системних шрифтів', async ({page,context}) => {
  await context.setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/Editor-Prototype-0.1.13.html')).href)
  await page.locator('#font').selectOption('Liberation Serif')
  await page.keyboard.type('Zażółć gęślą jaźń.')
  await expect(page.locator('.tiptap span')).toHaveCSS('font-family', /Liberation Serif/)
  await expect(page.locator('.tiptap')).toHaveText('Zażółć gęślą jaźń.')
})

test('Офлайн HTML: збереження DOCX без інтернету', async ({page,context}) => {
  await context.setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/Editor-Prototype-0.1.13.html')).href)
  await page.evaluate(()=>Object.defineProperty(window,'showSaveFilePicker',{value:undefined,configurable:true}))
  await page.locator('.tiptap').fill('Modlitwa')
  await page.locator('#save').click()
  await page.locator('#saveConfirm').click()
  const [download] = await Promise.all([page.waitForEvent('download'),page.locator('#saveDownload').click()])
  expect(download.suggestedFilename()).toMatch(/\.docx$/)
})

test('Офлайн HTML: PDF з польськими символами', async ({page,context}) => {
  await context.setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/Editor-Prototype-0.1.13.html')).href)
  await page.evaluate(()=>Object.defineProperty(window,'showSaveFilePicker',{value:undefined,configurable:true}))
  await page.locator('.tiptap').fill('Zażółć gęślą jaźń.')
  await page.locator('#save').click()
  await page.locator('input[name=saveFormat][value=pdf]').check()
  await page.locator('#saveConfirm').click()
  const [file]=await Promise.all([page.waitForEvent('download'),page.locator('#saveDownload').click()])
  expect(file.suggestedFilename()).toMatch(/\.pdf$/)
})

test('Офлайн HTML: база і відновлення після перезавантаження',async({page,context})=>{
 await context.setOffline(true)
 await page.goto(pathToFileURL(resolve('dist/Editor-Prototype-0.1.13.html')).href)
 await page.locator('.tiptap').fill('Kopia offline')
 await expect(page.locator('#draftStatus')).toContainText('Kopia robocza zapisana')
 page.on('dialog',d=>d.accept())
 await page.reload()
 await expect(page.locator('.tiptap')).toHaveText('Kopia offline')
})
