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
  const [download] = await Promise.all([page.waitForEvent('download'),page.locator('#saveConfirm').click()])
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
      return {createWritable:async()=>({write:async (blob:Blob)=>{w.written=await blob.text()},close:async()=>{w.closed=true},abort:async()=>{}})}
    }
  })
  await page.locator('.tiptap').fill('Tekst')
  await page.locator('#save').click()
  await page.locator('#saveName').fill('Próba')
  await page.locator('input[name=saveFormat][value=txt]').check()
  await page.locator('#saveConfirm').click()
  await expect(page.locator('#status')).toHaveText('Plik zapisany.')
  expect(await page.evaluate(()=>[(window as any).picked,(window as any).written,(window as any).closed])).toEqual(['Próba.txt','Tekst',true])
})

test('PDF відкриває друк; відміна вікна не запускає експорт', async ({page}) => {
  await page.goto('/')
  await page.evaluate(() => {window.print=()=>{(window as any).printed=document.title}})
  await page.locator('#save').click()
  await page.locator('input[name=saveFormat][value=pdf]').check()
  await page.locator('#saveCancel').click()
  expect(await page.evaluate(()=> (window as any).printed)).toBeUndefined()
  await page.locator('#save').click()
  await page.locator('#saveName').fill('Ogłoszenie')
  await page.locator('#saveConfirm').click()
  expect(await page.evaluate(()=> (window as any).printed)).toBe('Ogłoszenie')
  await expect(page.locator('#status')).toContainText('Zapisz jako PDF')
})
