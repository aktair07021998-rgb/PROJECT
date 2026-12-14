import {test, expect} from '@playwright/test'
import {readFile} from 'node:fs/promises'
import {execFileSync} from 'node:child_process'

test('Єдине вікно збереження: DOCX з форматуванням, реальний ZIP OOXML', async ({page}) => {
  await page.goto('/')
  await page.evaluate(() => Object.defineProperty(window,'showSaveFilePicker',{value:undefined,configurable:true}))
  const editor = page.locator('.tiptap')
  await editor.fill('Zażółć gęślą jaźń.')
  await editor.press('Control+a')
  await page.locator('#bold').click()
  await page.locator('#font').selectOption('Georgia')
  await page.locator('#size').selectOption('18')
  await page.locator('#align').selectOption('center')
  await page.locator('#save').click()
  await expect(page.locator('#saveDialog')).toBeVisible()
  await page.locator('#saveName').fill('Modlitwa')
  await page.locator('#saveConfirm').click()
  const [download] = await Promise.all([page.waitForEvent('download'),page.locator('#saveDownload').click()])
  expect(download.suggestedFilename()).toBe('Modlitwa.docx')
  const path = (await download.path())!
  expect((await readFile(path)).subarray(0,2).toString()).toBe('PK')
  const xml = execFileSync('unzip',['-p',path,'word/document.xml'],{encoding:'utf8'})
  expect(xml).toContain('Zażółć gęślą jaźń.')
  expect(xml).toContain('w:ascii="Georgia"')
  expect(xml).toContain('w:sz w:val="36"')
  expect(xml).toContain('<w:b')
  expect(xml).toContain('w:val="center"')
})

test('Вибір системного шляху та запис TXT через picker', async ({page}) => {
  await page.goto('/')
  await page.evaluate(() => {
    const w=window as any
    w.showSaveFilePicker=async (options:any) => {
      w.picked=options.suggestedName
      return {createWritable:async()=>({write:async (blob:Blob)=>{w.written=await blob.text()},close:async()=>{w.writerClosed=true},abort:async()=>{}})}
    }
  })
  await page.locator('.tiptap').fill('Tekst')
  await page.locator('#save').click()
  await page.locator('#saveName').fill('Próba')
  await page.locator('input[name=saveFormat][value=txt]').check()
  await page.locator('#saveConfirm').click()
  await expect(page.locator('#status')).toHaveText('Plik zapisany.')
  expect(await page.evaluate(()=>[(window as any).picked,(window as any).written,(window as any).writerClosed])).toEqual(['Próba.txt','Tekst',true])
})

test('PDF — реальний файл; скасування не запускає експорт', async ({page}) => {
  await page.goto('/')
  await page.evaluate(()=>Object.defineProperty(window,'showSaveFilePicker',{value:undefined,configurable:true}))
  await page.locator('.tiptap').fill('Zażółć gęślą jaźń.')
  await page.locator('#save').click()
  await page.locator('input[name=saveFormat][value=pdf]').check()
  await page.locator('#saveCancel').click()
  await expect(page.locator('#saveDialog')).toBeHidden()
  await page.locator('#save').click()
  await page.locator('#saveName').fill('Ogłoszenie')
  await page.locator('#saveConfirm').click()
  const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#saveDownload').click()])
  expect(download.suggestedFilename()).toBe('Ogłoszenie.pdf')
  expect((await readFile((await download.path())!)).subarray(0,5).toString()).toBe('%PDF-')
})

test('Заблокований picker залишає явне завантаження і документ', async ({page}) => {
  await page.goto('/')
  await page.evaluate(() => { (window as any).showSaveFilePicker = async () => { throw new DOMException('Blocked','SecurityError') } })
  await page.locator('.tiptap').fill('Tekst')
  await page.locator('#save').click()
  await page.locator('input[name=saveFormat][value=txt]').check()
  await page.locator('#saveConfirm').click()
  await expect(page.locator('#saveDialog')).toBeVisible()
  await expect(page.locator('#saveNotice')).toContainText('Nie można otworzyć')
  await expect(page.locator('#saveDownload')).toBeVisible()
  const [file] = await Promise.all([page.waitForEvent('download'),page.locator('#saveDownload').click()])
  expect(await readFile((await file.path())!,'utf8')).toBe('Tekst')
  await page.locator('#saveCancel').click()
  await expect(page.locator('.tiptap')).toHaveText('Tekst')
})
test('Скасування системного діалогу не оголошує файл збереженим', async ({page}) => {
  await page.goto('/')
  await page.evaluate(() => { (window as any).showSaveFilePicker = async () => { throw new DOMException('Canceled','AbortError') } })
  await page.locator('#save').click()
  await page.locator('#saveConfirm').click()
  await expect(page.locator('#saveNotice')).toContainText('Anulowano')
  await expect(page.locator('#saveDownload')).toBeHidden()
  await expect(page.locator('#status')).not.toHaveText('Plik zapisany.')
})
