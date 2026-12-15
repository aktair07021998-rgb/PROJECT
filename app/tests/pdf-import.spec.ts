import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'

function pdfFixture() {
  const stream = 'BT /F1 14 Tf 50 750 Td (PDF import test) Tj ET'
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Length ' + stream.length + ' >>\nstream\n' + stream + '\nendstream',
  ]
  let pdf = '%PDF-1.4\n'
  const offsets = [0]
  for (let i = 0; i < objects.length; i++) {
    offsets.push(pdf.length)
    pdf += (i + 1) + ' 0 obj\n' + objects[i] + '\nendobj\n'
  }
  const xref = pdf.length
  pdf += 'xref\n0 6\n0000000000 65535 f \n' + offsets.slice(1).map(o => String(o).padStart(10,'0') + ' 00000 n \n').join('') + 'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n'
  return Buffer.from(pdf)
}

test('PDF: перегляд та явний імпорт тексту', async ({ page }) => {
  await page.goto('/')
  const file = page.locator('#file')
  await expect(file).toHaveAttribute('accept', /application\/pdf/)
  await file.setInputFiles({ name: 'test.pdf', mimeType: 'application/pdf', buffer: pdfFixture() })
  await expect(page.locator('#pdfImportDialog')).toBeVisible()
  await expect(page.locator('#pdfImportPage')).toHaveText('1 / 1')
  await expect(page.locator('#pdfImportCanvas')).toBeVisible()
  await expect(page.locator('#pdfImportDownload')).toHaveAttribute('download', 'test.pdf')
  page.once('dialog', d => d.accept())
  await page.locator('#pdfImportText').click()
  await expect(page.getByRole('textbox', { name: 'Treść dokumentu' })).toContainText('PDF import test')
  const imported = page.locator('.tiptap span').filter({hasText:'PDF import test'})
  await expect(imported).toHaveCount(1)
  // 14 pt = 14 × 96 / 72 px; CSSOM серіалізує дробові значення по-різному.
  await expect.poll(() => imported.evaluate(el => parseFloat(getComputedStyle(el).fontSize))).toBeCloseTo(14 * 96 / 72, 2)
})

test('PDF: пошкоджений файл не замінює активний документ', async ({ page }) => {
  await page.goto('/')
  const editor = page.getByRole('textbox', { name: 'Treść dokumentu' })
  await editor.fill('Zachowaj tekst')
  await page.locator('#file').setInputFiles({ name: 'broken.pdf', mimeType: 'application/pdf', buffer: Buffer.from('not a pdf') })
  await expect(page.locator('#pdfImportStatus')).toContainText('Nie udało się')
  await page.locator('#pdfImportClose').click()
  await expect(editor).toHaveText('Zachowaj tekst')
})

test('PDF: повторне відкриття власного PDF з PL/UA', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => Object.defineProperty(window, 'showSaveFilePicker', { value: undefined, configurable: true }))
  const editor = page.locator('.tiptap')
  await editor.fill('Zażółć gęślą jaźń. Український текст.')
  await page.locator('#save').click()
  await page.locator('input[name=saveFormat][value=pdf]').check()
  await page.locator('#saveName').fill('Roundtrip')
  await page.locator('#saveConfirm').click()
  await expect(page.locator('#saveDownload')).toBeVisible()
  await expect(page.locator('#saveDownload')).toHaveAttribute('href', /^blob:/)
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#saveDownload').click()])
  expect(download.suggestedFilename()).toBe('Roundtrip.pdf')
  const buffer = await readFile((await download.path())!)
  expect(buffer.subarray(0, 5).toString()).toBe('%PDF-')
  await page.locator('#saveCancel').click()
  await page.locator('#new').click()
  await expect(page.locator('#replaceDialog')).toBeVisible()
  await page.locator('#replaceDiscard').click()
  await expect(editor).toHaveText('')
  await page.locator('#file').setInputFiles({ name: 'roundtrip.pdf', mimeType: 'application/pdf', buffer })
  await expect(page.locator('#pdfImportCanvas')).toBeVisible()
  await expect(page.locator('#pdfImportNative')).toBeVisible()
  page.once('dialog', d => d.accept())
  await page.locator('#pdfImportText').click()
  await expect(page.locator('#pdfImportDialog')).toBeHidden()
  await expect(editor).toContainText('Zażółć gęślą jaźń. Український текст.')
})
