import {test,expect} from '@playwright/test'
import {readFile} from 'node:fs/promises'
import {readFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'

test('Адаптація до 320, 390, 768, 1024 і 1920 px без горизонтального прокручування', async ({ page }) => {
  for (const width of [320,390,768,1024,1920]) {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/')
    await expect(page.locator('.tiptap')).toBeVisible()
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    const paper = await page.locator('.paper').boundingBox()
    expect(paper!.x).toBeGreaterThanOrEqual(0)
    expect(paper!.x + paper!.width).toBeLessThanOrEqual(width)
    await expect(page.locator('#save')).toBeVisible()
    await expect(page.locator('#size')).toBeVisible()
  }
})
test('Повна і стандартна ширина, повзунок, перетягування краю без зміни тексту', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 })
  await page.goto('/')
  const editor = page.locator('.tiptap')
  await editor.fill('Próba szerokości')
  await expect(page.locator('#paperShell')).toHaveCSS('width','794px')
  await page.locator('#paperFull').click()
  expect((await page.locator('#paperShell').boundingBox())!.width).toBeGreaterThan(1400)
  await page.locator('#paperWidth').fill('900')
  await expect(page.locator('#paperShell')).toHaveCSS('width','900px')
  const grip = await page.locator('.paper-grip.right').boundingBox()
  await page.mouse.move(grip!.x + 5, grip!.y + 60)
  await page.mouse.down()
  await page.mouse.move(grip!.x + 105, grip!.y + 60,{steps:5})
  await page.mouse.up()
  await expect(page.locator('#paperShell')).toHaveCSS('width','1100px')
  await page.locator('#paperDefault').click()
  await expect(page.locator('#paperShell')).toHaveCSS('width','794px')
  await expect(editor).toHaveText('Próba szerokości')
  await page.locator('#paperFull').click()
  await page.setViewportSize({width:390,height:844})
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  await expect(editor).toHaveText('Próba szerokości')
})

test('Компактна панель ширини зберігає всі інструменти на ПК та телефоні', async ({page}) => {
  for (const width of [320, 390, 1280, 1920]) {
    await page.setViewportSize({width,height:900})
    await page.goto('/')
    const tools = page.locator('.workspace-tools')
    await expect(tools).toBeVisible()
    const bounds = await tools.boundingBox()
    expect(bounds!.height).toBeLessThanOrEqual(36)
    expect(bounds!.width).toBeLessThanOrEqual(300)
    await expect(page.getByRole('button',{name:'Standardowa',exact:true})).toBeVisible()
    await expect(page.getByRole('button',{name:'Pełna szerokość',exact:true})).toBeVisible()
    await expect(page.locator('#paperWidth')).toBeVisible()
    await page.locator('#paperFull').click()
    await expect(page.locator('#paperFull')).toHaveAttribute('aria-pressed','true')
    await page.locator('#paperDefault').click()
    await expect(page.locator('#paperDefault')).toHaveAttribute('aria-pressed','true')
  }
})

// Шрифти та форматування інтерфейсу.
test('16 стриманих шрифтів у двох групах, доступність на вузькому екрані', async ({page}) => {
  await page.setViewportSize({width:320,height:900})
  await page.goto('/')
  const font = page.locator('#font')
  await expect(font.locator('optgroup')).toHaveCount(2)
  await expect(font.locator('option')).toHaveCount(17)
  await expect(font.locator('option[value="Cambria"]')).toHaveCount(1)
  await expect(font.locator('option[value="Aptos"]')).toHaveCount(1)
  await expect(font.locator('option[value="Consolas"]')).toHaveCount(0)
  await expect(font.locator('option[value="Bookman Old Style"]')).toHaveCount(1)
  await expect(font.locator('option[value="Baskerville"]')).toHaveCount(1)
  await expect(font.locator('option[value="Liberation Serif"]')).toHaveCount(1)
  await expect(font.locator('option').first()).toHaveAttribute('value','')
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
})

test('Нові шрифти застосовуються, не змінюючи попередній текст і форматування', async ({page}) => {
  await page.goto('/')
  const editor = page.locator('.tiptap')
  await editor.click()
  await page.locator('#font').selectOption('Cambria')
  await expect(editor).toBeFocused()
  await page.keyboard.type('Pierwszy')
  await page.locator('#size').selectOption('24')
  await page.locator('#font').selectOption('Bookman Old Style')
  await expect(editor).toBeFocused()
  await page.keyboard.type(' Drugi')
  await expect(editor.locator('span').filter({hasText:'Pierwszy'})).toHaveCSS('font-family','Cambria')
  const second = editor.locator('span').filter({hasText:'Drugi'})
  await expect(second).toHaveCSS('font-family', /Bookman Old Style/)
  await expect(second).toHaveCSS('font-size','32px')
  await editor.click()
  await page.keyboard.press('End')
  await page.keyboard.type(' Trzeci')
  await expect(editor.locator('span').filter({hasText:'Trzeci'})).toHaveCSS('font-family', /Bookman Old Style/)
  await editor.press('Control+a')
  await page.locator('#font').selectOption('Palatino Linotype')
  await expect(editor.locator('span').first()).toHaveCSS('font-family', /Palatino Linotype/)
  await page.locator('#font').selectOption('')
  await expect(editor.locator('span[style*="font-family"]')).toHaveCount(0)
})

test('Власний розмір: виділення, півпункти, повернення фокусу, DOCX',async({page})=>{
 await page.goto('/')
 const editor=page.locator('.tiptap')
 await editor.fill('Próba')
 await editor.press('Control+a')
 await page.locator('#size').selectOption('custom')
 await page.locator('#customSize').fill('13,5')
 await page.locator('#customSize').press('Enter')
 await expect(editor).toBeFocused()
 await expect(editor.locator('span')).toHaveCSS('font-size','18px')
 await expect(page.locator('#size')).toHaveValue('13.5')
 await editor.press('End')
 await page.keyboard.type(' dalszy')
 await expect(editor.locator('span')).toHaveText('Próba dalszy')
 await page.evaluate(()=>Object.defineProperty(window,'showSaveFilePicker',{value:undefined,configurable:true}))
 await page.locator('#save').click()
 await page.locator('#saveConfirm').click()
 const [d]=await Promise.all([page.waitForEvent('download'),page.locator('#saveDownload').click()])
 const path=(await d.path())!
 expect((await readFile(path)).subarray(0,2).toString()).toBe('PK')
 expect(execFileSync('unzip',['-p',path,'word/document.xml'],{encoding:'utf8'})).toContain('w:sz w:val="27"')
})
test('Невірний розмір і скасування не змінюють формат',async({page})=>{
 await page.goto('/')
 const editor=page.locator('.tiptap')
 await editor.fill('Tekst')
 await editor.press('Control+a')
 await page.locator('#size').selectOption('18')
 await page.locator('#size').selectOption('custom')
 for(const v of ['0','97','13.2','abc']){
   await page.locator('#customSize').fill(v)
   await page.locator('#customSize').press('Enter')
   await expect(page.locator('#sizeError')).toBeVisible()
 }
 await page.locator('#sizeCancel').click()
 await expect(editor.locator('span')).toHaveCSS('font-size','24px')
 await expect(page.locator('#size')).toHaveValue('18')
 await page.locator('#size').selectOption('custom')
 await page.locator('#customSize').fill('25')
 await page.locator('#customSize').press('Enter')
 await page.locator('#size').selectOption('')
 await expect(editor.locator('span[style*="font-size"]')).toHaveCount(0)
})
test('Підказки та довідка на вузькому екрані',async({page})=>{
 await page.setViewportSize({width:320,height:800})
 await page.goto('/')
 for(const id of ['name','new','open','save','recoveryOpen','font','size','bold','italic','underline','color','highlight','clearHighlight','align','bullet','ordered','undo','redo','paperWidth','paperDefault','paperFull']){
  await expect(page.locator('#'+id)).toHaveAttribute('title',/.+/)
 }
 await page.locator('#helpOpen').click()
 await expect(page.locator('#helpDialog')).toBeVisible()
 await expect(page.locator('#helpList dt')).toHaveCount(25)
 await page.locator('#helpClose').click()
 await expect(page.locator('#helpDialog')).toBeHidden()
})
test('Єдина панель статусів не перекриває кінець документа',async({page})=>{
 await page.setViewportSize({width:320,height:800})
 await page.goto('/')
 await page.locator('.tiptap').fill('Próba')
 await expect(page.locator('#draftStatus')).toContainText('Kopia robocza zapisana')
 await expect(page.locator('#infoBar #fileState')).toContainText('niezapisane')
 await expect(page.locator('#infoBar #status')).toContainText('Zmiany')
 await expect.poll(()=>page.evaluate(()=>parseFloat(getComputedStyle(document.querySelector('main')!).paddingBottom))).toBeGreaterThanOrEqual((await page.locator('#infoBar').boundingBox())!.height)
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
})
test('Вимір запуску, збереження великого тексту і JS heap',async({browser})=>{
 test.setTimeout(90000)
 const {version}=JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8'))
 const target=resolve('dist','Editor-Prototype-'+version+'.html')
 const baseline=process.env.PROJECT_BASELINE_HTML
 const text=('Zażółć gęślą jaźń. Modlitwa i dokument. '.repeat(20)+'\n').repeat(50).trim()
 async function measure(path:string){
  const values:{ready:number;editSave:number;heapStart:number;heapAfter:number}[]=[]
  for(let i=0;i<3;i++){
   const context=await browser.newContext({viewport:{width:1024,height:768},offline:true})
   try{
    const page=await context.newPage()
    page.on('dialog',d=>d.accept())
    const session=await context.newCDPSession(page)
    await session.send('Performance.enable')
    const t=performance.now()
    await page.goto(pathToFileURL(path).href)
    const editor=page.locator('.tiptap')
    await editor.waitFor()
    const ready=performance.now()-t
    async function heap(){
     await session.send('HeapProfiler.collectGarbage')
     const r=await session.send('Performance.getMetrics')
     return (r.metrics.find(m=>m.name==='JSHeapUsedSize')?.value??0)/1048576
    }
    const heapStart=await heap(),editStart=performance.now()
    await editor.fill(text)
    await expect(page.locator('#draftStatus')).toContainText('Kopia robocza zapisana',{timeout:15000})
    const editSave=performance.now()-editStart,heapAfter=await heap()
    await page.reload()
    await expect(editor).toContainText('Zażółć gęślą jaźń.')
    const actual=await editor.innerText()
    expect(actual.replace(/\s+/g,' ').trim()).toBe(text.replace(/\s+/g,' ').trim())
    values.push({ready,editSave,heapStart,heapAfter})
   }finally{await context.close()}
  }
  const median=(key:keyof typeof values[number])=>Math.round(values.map(v=>v[key]).sort((a,b)=>a-b)[1]*100)/100
  return {ready:median('ready'),editSave:median('editSave'),heapStart:median('heapStart'),heapAfter:median('heapAfter')}
 }
 const before=baseline?await measure(baseline):undefined
 const after=await measure(target)
 console.log('PROJECT_BENCHMARK='+JSON.stringify({documentChars:text.length,samples:3,baseline:before??null,candidate:after,units:{ready:'ms',editSave:'ms including 650ms debounce',heapStart:'MiB JS heap',heapAfter:'MiB JS heap'}}))
 // Wide regression gates; these are synthetic measurements, not OS-level memory limits.
 if(before){
  expect(after.ready).toBeLessThan(before.ready*1.8+300)
  expect(after.editSave).toBeLessThan(before.editSave*1.5+500)
  expect(after.heapStart).toBeLessThan(before.heapStart*1.25+1)
  expect(after.heapAfter).toBeLessThan(before.heapAfter*1.25+1)
 }
})

test('Компактні інструменти пошуку та сторінки на 320 px',async({page})=>{
 await page.setViewportSize({width:320,height:640})
 await page.goto('/')
 await page.locator('#findOpen').click()
 await expect(page.locator('#findDialog')).toBeVisible()
 expect((await page.locator('#findDialog').boundingBox())!.width).toBeLessThanOrEqual(320)
 await page.locator('#findClose').click()
 await page.locator('#pageOpen').click()
 await expect(page.locator('#pageDialog')).toBeVisible()
 expect((await page.locator('#pageDialog').boundingBox())!.width).toBeLessThanOrEqual(320)
 await expect(page.locator('#pageSize')).toBeVisible()
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
})

test('Системний центр: компактність, ручна перевірка без запису, відкладені показники',async({page})=>{
 await page.setViewportSize({width:320,height:640})
 await page.addInitScript(()=>{
  const original=IDBDatabase.prototype.transaction
  ;(window as any).probes=0
  IDBDatabase.prototype.transaction=function(...args:Parameters<typeof original>){
   if(args[0]==='meta'&&args[1]==='readonly')(window as any).probes++
   return original.apply(this,args)
  }
 })
 await page.goto('/')
 await expect(page.locator('#systemOpen')).toBeVisible()
 await expect(page.locator('#systemDialog')).toBeHidden()
 expect(await page.evaluate(()=>(window as any).probes)).toBe(0)
 await page.locator('.tiptap').fill('Prywatny dokument')
 await expect(page.locator('#draftStatus')).toContainText('Kopia robocza zapisana')
 await page.locator('#systemOpen').click()
 await expect(page.locator('#systemModules')).toContainText('Management Core')
 await expect(page.locator('#systemModules')).toContainText('Jeszcze nie wdrożony')
 await expect(page.locator('#systemMetrics')).toContainText(/\d+ ms/)
 expect(await page.evaluate(()=>(window as any).probes)).toBe(0)
 await page.locator('#systemRun').click()
 await expect(page.locator('#systemCheck')).toContainText('zakończona pomyślnie')
 expect(await page.evaluate(()=>(window as any).probes)).toBe(1)
 await page.locator('#systemRefresh').click()
 expect(await page.evaluate(()=>(window as any).probes)).toBe(1)
 await expect(page.locator('#systemDialog')).not.toContainText('Prywatny dokument')
 expect((await page.locator('#systemDialog').boundingBox())!.width).toBeLessThanOrEqual(320)
 await page.locator('#systemClose').click()
 await expect(page.locator('.tiptap')).toHaveText('Prywatny dokument')
 await expect(page.locator('#draftStatus')).toContainText('Kopia robocza zapisana')
})
test('Журнал: тільки коди, обмеження 32, об’єднання повторів, очищення',async({page})=>{
 await page.goto('/')
 await page.evaluate(()=>{
  for(let i=0;i<40;i++)window.dispatchEvent(i%2?new ErrorEvent('error',{message:'TAJNA TREŚĆ'}):new Event('unhandledrejection'))
  window.dispatchEvent(new ErrorEvent('error',{message:'TAJNA TREŚĆ'}))
 })
 await page.locator('#systemOpen').click()
 await page.locator('#systemDialog summary').click()
 await expect(page.locator('#systemEvents li')).toHaveCount(32)
 await expect(page.locator('#systemEvents li').first()).toContainText('×2')
 await expect(page.locator('#systemEvents')).not.toContainText('TAJNA')
 await page.locator('#systemClear').click()
 await expect(page.locator('#systemEvents')).toContainText('Brak zarejestrowanych')
})
