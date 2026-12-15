import { pageOptions } from './workspace'
import { hasFaintText, printInkRules } from './ink'
import { safeName, exportText, defaultPage, parsePage, pageEdges, pageDimensions, type PageSettings } from './document'
import { wordBlob } from './word'
import { exportMarkdown } from './markdown'
import { pdfBlob, makePdf } from './pdf'
import { PdfError } from './pdf-output'
import type { Snapshot } from './revision'
import { pl } from './locale'

import { saveFile, fileLink, type Format } from './file-save'
export type { Format } from './file-save'

export function saveMarkup() {
  return `<dialog id="saveDialog" aria-labelledby="saveTitle"><form id="saveForm">
    <h2 id="saveTitle">${pl.saveTitle}</h2>
    <label class="save-field">${pl.name}<input id="saveName" maxlength="100" required></label>
    <fieldset><legend>${pl.saveFormat}</legend>
      <label class="format-choice"><input type="radio" name="saveFormat" value="docx" checked><span><strong>Word (.docx)</strong><small>${pl.wordDescription}</small></span></label>
      <label class="format-choice"><input type="radio" name="saveFormat" value="pdf"><span><strong>PDF (.pdf)</strong><small>${pl.pdfDescription}</small></span></label>
      <label class="format-choice"><input type="radio" name="saveFormat" value="md"><span><strong>Markdown (.md)</strong><small>${pl.markdownDescription}</small></span></label>
      <label class="format-choice"><input type="radio" name="saveFormat" value="txt"><span><strong>${pl.txtLabel}</strong><small>${pl.txtDescription}</small></span></label>
    </fieldset>
    <div id="saveInk" class="ink-choice" hidden><label><input id="saveContrast" type="checkbox"> ${pl.paperContrast}</label><p>${pl.contrastNote}</p></div>
    <div id="saveFallback" hidden><p id="saveNotice" role="status"></p>
      <a id="saveDownload" class="save-download" hidden>${pl.downloadReady}</a>
      <a id="saveOpenPdf" class="save-download" target="_blank" rel="noopener noreferrer" hidden>${pl.pageOpenPDF}</a>
    </div>
    <div class="save-actions"><button type="button" id="saveCancel">${pl.cancel}</button><button type="submit" class="primary" id="saveConfirm">${pl.save}</button></div>
  </form></dialog>`
}

export function bindSave(
  title: () => string,
  report: (message: string) => void,
  snapshot: () => Snapshot,
  confirmed: (s: Snapshot, format: Format) => void,
  onClose: () => void,
  failure: (code: 'file') => void = () => {},
) {
  const dialog = document.getElementById('saveDialog') as HTMLDialogElement
  const form = document.getElementById('saveForm') as HTMLFormElement
  const name = document.getElementById('saveName') as HTMLInputElement
  const button = document.getElementById('save') as HTMLButtonElement
  const confirm = document.getElementById('saveConfirm') as HTMLButtonElement
  const fallback = document.getElementById('saveFallback')!
  const notice = document.getElementById('saveNotice')!
  const download = document.getElementById('saveDownload') as HTMLAnchorElement
  const cancel = document.getElementById('saveCancel') as HTMLButtonElement
  const openPdf = document.getElementById('saveOpenPdf') as HTMLAnchorElement
  const file = fileLink(download, openPdf)
  let busy = false
  const ink = document.getElementById('saveInk')!
  const contrast = document.getElementById('saveContrast') as HTMLInputElement
  function updateFormat() {
    const pdf = new FormData(form).get('saveFormat') === 'pdf'
    const label = pdf ? pl.printPDF : pl.save
    if (confirm.textContent !== label) confirm.textContent = label
    ink.hidden = !pdf || !hasFaintText(snapshot().content)
  }
  function resetFallback() {
    file.clear()
    fallback.hidden = true
    notice.textContent = ''
  }
  function offer(blob: Blob, filename: string) {
    const url = file.create(blob)
    download.href = url
    download.download = filename
    download.hidden = false
    fallback.hidden = false
    if (blob.type === 'application/pdf') {
      openPdf.href = url
      openPdf.hidden = false
      notice.textContent = pl.pdfReady
    } else notice.textContent = pl.pickerUnavailable
    download.focus()
    // У невисокому вікні показуємо обидві дії PDF та закриття разом.
    if (dialog.scrollHeight - fallback.offsetTop <= dialog.clientHeight)
      dialog.scrollTop = dialog.scrollHeight
  }
  download.onclick = () => {
    notice.textContent = pl.downloadCheck
    report(pl.downloadedFile)
  }
  dialog.addEventListener('cancel', (event) => {
    if (busy) event.preventDefault()
  })
  dialog.addEventListener('close', () => {
    resetFallback()
    onClose()
  })
  name.addEventListener('input', resetFallback)
  button.onclick = () => {
    if (busy) return
    resetFallback()
    name.value = title().trim() || pl.fallbackName
    contrast.checked = snapshot().page?.paperContrast ?? false
    updateFormat()
    dialog.showModal()
  }
  cancel.onclick = () => {
    if (!busy) dialog.close()
  }
  contrast.addEventListener('change', resetFallback)
  form.addEventListener('change', (event) => {
    // У WebKit change назви спливає між pointerdown і pointerup. Заміна
    // текстового вузла кнопки в цей момент скасовує click і submit.
    if (!(event.target instanceof HTMLInputElement) || event.target.name !== 'saveFormat') return
    resetFallback()
    updateFormat()
  })
  form.onsubmit = async (event) => {
    event.preventDefault()
    if (busy) return
    const format = new FormData(form).get('saveFormat') as Format
    const filename = safeName(name.value, format, pl.fallbackName)
    const paperContrast = contrast.checked
    const saved = snapshot()
    const content = saved.content
    resetFallback()
    busy = true
    button.disabled = true
    confirm.disabled = true
    cancel.disabled = true
    name.disabled = true
    contrast.disabled = true
    for (const input of form.querySelectorAll<HTMLInputElement>('input[type=radio]')) input.disabled = true
    try {
      const result = await saveFile(
        filename,
        format,
        () =>
          format === 'docx'
            ? wordBlob(content, saved.page)
            : format === 'pdf'
              ? pdfBlob(content, filename.replace(/\.pdf$/i, ''), {
                  ...(saved.page ?? defaultPage()),
                  paperContrast,
                })
              : format === 'md' ? Promise.resolve(new Blob([exportMarkdown(content)], { type: 'text/markdown;charset=utf-8' }))
              : Promise.resolve(new Blob([exportText(content)], { type: 'text/plain;charset=utf-8' })),
        offer,
      )
      if (result === 'saved') {
        report(pl.savedFile)
        confirmed(saved, format)
        dialog.close()
      }
      if (result === 'canceled') {
        fallback.hidden = false
        notice.textContent = pl.saveCanceled
      }
    } catch (e) {
      fallback.hidden = false
      notice.textContent = e instanceof PdfError ? pl.saveError + ' (' + e.message + ')' : pl.saveError
      report(pl.saveError)
      failure('file')
    } finally {
      busy = false
      button.disabled = false
      confirm.disabled = false
      cancel.disabled = false
      name.disabled = false
      contrast.disabled = false
      for (const input of form.querySelectorAll<HTMLInputElement>('input[type=radio]'))
        input.disabled = false
    }
  }
}

export function pageMarkup() {
  return `<dialog id="pageDialog" aria-labelledby="pageTitle"><form id="pageForm"><h2 id="pageTitle">${pl.pageTitle}</h2><div class="page-scroll"><p class="paragraph-note">${pl.pageHint}</p><div class="paper-settings"><label class="save-field">${pl.pageSize}<select id="pageSize">${pageOptions()}</select></label><label class="save-field">${pl.pageOrientation}<select id="pageOrientation"><option value="portrait">${pl.pagePortrait}</option><option value="landscape">${pl.pageLandscape}</option></select></label></div><div id="pageCustomFields" class="page-margins" hidden><label class="save-field">${pl.pageWidth}<input id="pageCustomWidth" inputmode="decimal" maxlength="6"></label><label class="save-field">${pl.pageHeight}<input id="pageCustomHeight" inputmode="decimal" maxlength="6"></label></div><div class="paper-options"><label class="check-line"><input id="pageNumbers" type="checkbox">${pl.pageNumbers}</label><label class="check-line"><input id="pageGuides" type="checkbox">${pl.pageGuides}</label></div><div id="pageInk" class="ink-choice" hidden><label><input type="checkbox" id="pageContrast"> ${pl.paperContrast}</label><p>${pl.contrastNote}</p></div><fieldset><legend>${pl.pageMargins}</legend><div class="page-margins">${pageEdges.map((t) => `<label class="save-field">${pl.pageEdge[t]}<input id="page-${t}" inputmode="decimal" maxlength="5"></label>`).join('')}</div></fieldset></div><p id="pageError" role="alert" hidden>${pl.pageError}</p><div class="save-actions page-actions"><button type="button" id="pageReset">${pl.paragraphReset}</button><button type="button" id="pageCancel">${pl.cancel}</button><button type="submit" id="pageApply">${pl.applyColor}</button><button type="button" id="pagePreview">${pl.pagePreview}</button><button type="button" class="primary" id="pagePrint">${pl.pagePrint}</button></div></form></dialog><dialog id="previewDialog" aria-labelledby="previewTitle"><h2 id="previewTitle">${pl.pagePreview}</h2><p class="paragraph-note">${pl.pagePreviewNote}</p><p id="previewStatus" role="status"></p><iframe id="previewFrame" title="${pl.pagePreview}" hidden></iframe><div class="save-actions"><a id="previewLink" class="save-download" target="_blank" rel="noopener noreferrer" hidden>${pl.pageOpenPDF}</a><a id="previewDownload" class="save-download" hidden>${pl.pagePreviewDownload}</a><button type="button" id="previewClose">${pl.close}</button></div></dialog>`
}
export function bindPageTools(
  current: () => PageSettings,
  apply: (page: PageSettings) => void,
  snapshot: () => Snapshot,
  report: (s: string) => void,
  failure: (code: 'preview' | 'print') => void = () => {},
) {
  const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
  const d = el<HTMLDialogElement>('pageDialog'),
    form = el<HTMLFormElement>('pageForm'),
    preview = el<HTMLDialogElement>('previewDialog'),
    size = el<HTMLSelectElement>('pageSize'),
    error = el('pageError')
  const fields = Object.fromEntries(pageEdges.map((k) => [k, el<HTMLInputElement>('page-' + k)])) as Record<
    (typeof pageEdges)[number],
    HTMLInputElement
  >
  const frame = el<HTMLIFrameElement>('previewFrame'),
    link = el<HTMLAnchorElement>('previewLink'),
    status = el('previewStatus')
  let serial = 0
  const custom = el('pageCustomFields'),
    width = el<HTMLInputElement>('pageCustomWidth'),
    height = el<HTMLInputElement>('pageCustomHeight')
  const orientation = el<HTMLSelectElement>('pageOrientation'),
    numbers = el<HTMLInputElement>('pageNumbers'),
    guides = el<HTMLInputElement>('pageGuides')
  const contrast = el<HTMLInputElement>('pageContrast'),
    download = el<HTMLAnchorElement>('previewDownload')
  const file = fileLink(download, link)
  const decimal = (n: number) => String(n).replace('.', ',')
  const number = (field: HTMLInputElement) => {
    const raw = field.value.trim().replace(',', '.')
    return /^\d{1,3}(\.\d)?$/.test(raw) ? Number(raw) : NaN
  }
  size.onchange = () => {
    custom.hidden = size.value !== 'CUSTOM'
    error.hidden = true
  }
  function populate(page: PageSettings) {
    size.value = page.size
    custom.hidden = page.size !== 'CUSTOM'
    width.value = decimal(page.customWidth)
    height.value = decimal(page.customHeight)
    orientation.value = page.orientation
    numbers.checked = page.numbers
    guides.checked = page.guides
    contrast.checked = page.paperContrast
    el('pageInk').hidden = !hasFaintText(snapshot().content)
    for (const k of pageEdges) fields[k].value = decimal(page[k])
    error.hidden = true
  }
  function read(): PageSettings | null {
    try {
      const values = Object.fromEntries(pageEdges.map((k) => [k, number(fields[k])]))
      const page = parsePage({
        size: size.value,
        ...values,
        orientation: orientation.value,
        customWidth: custom.hidden ? current().customWidth : number(width),
        customHeight: custom.hidden ? current().customHeight : number(height),
        numbers: numbers.checked,
        guides: guides.checked,
        paperContrast: contrast.checked,
      })
      error.hidden = true
      return page
    } catch {
      error.hidden = false
      return null
    }
  }
  function commit() {
    const page = read()
    if (page) {
      apply(page)
      d.close()
    }
    return page
  }
  el('pageOpen').onclick = () => {
    populate(current())
    d.showModal()
    d.querySelector('.page-scroll')?.scrollTo(0, 0)
  }
  el('pageReset').onclick = () => populate(defaultPage())
  el('pageCancel').onclick = () => d.close()
  form.onsubmit = (e) => {
    e.preventDefault()
    commit()
  }
  function clearPreview() {
    serial++
    frame.removeAttribute('src')
    frame.hidden = true
    file.clear()
  }
  el('previewClose').onclick = () => preview.close()
  preview.addEventListener('close', clearPreview)
  el('pagePreview').onclick = async () => {
    if (!commit()) return
    clearPreview()
    const ticket = serial,
      s = snapshot()
    status.textContent = pl.pagePreviewWait
    preview.showModal()
    try {
      const { blob, pages } = await makePdf(s.content, s.title, s.page)
      if (ticket !== serial || !preview.open) return
      const url = file.create(blob)
      frame.src = url
      frame.hidden = false
      link.href = url
      link.hidden = false
      download.href = url
      download.download = safeName(s.title, 'pdf', pl.fallbackName)
      download.hidden = false
      status.textContent = pl.pdfPages + ' ' + pages
    } catch (e) {
      failure('preview')
      if (ticket === serial) status.textContent = pl.pagePreviewError + (e instanceof PdfError ? ' (' + e.message + ')' : '')
    }
  }
  const style = document.createElement('style')
  style.id = 'printPageRules'
  document.head.append(style)
  function preparePrint(page: PageSettings) {
    const [w, h] = pageDimensions(page)
    const number = page.numbers
      ? '@bottom-center{content:counter(page);font:9pt sans-serif;color:#333;}'
      : ''
    const margins = pageEdges.map((k) => page[k] + 'mm').join(' ')
    style.textContent =
      '@page{size:' +
      w +
      'mm ' +
      h +
      'mm;margin:' +
      margins +
      ';' +
      number +
      '}' +
      printInkRules(page.paperContrast)
  }
  el('pagePrint').onclick = () => {
    const page = commit()
    if (!page) return
    try {
      preparePrint(page)
      window.print()
      report(pl.pagePrintOpened)
    } catch {
      report(pl.pagePrintError)
      failure('print')
    }
  }
  window.addEventListener('beforeprint', () => preparePrint(current()))
}
