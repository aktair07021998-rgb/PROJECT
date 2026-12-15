import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist/legacy/build/pdf.mjs'
import workerSource from 'pdfjs-dist/legacy/build/pdf.worker.mjs?raw'
import { element } from './element'
import { pl } from './locale'
import { reconstructPdfPage, pdfPageBlocks } from './pdf-structure'
import type { JSONContent } from '@tiptap/core'

const maxBytes = 20 * 1024 * 1024
const maxPages = 100
const maxText = 250000

export function isPdf(file: File) {
  return /\.pdf$/i.test(file.name) || file.type.toLowerCase() === 'application/pdf'
}

export function pdfImportMarkup() {
  return `<dialog id="pdfImportDialog" aria-labelledby="pdfImportTitle"><h2 id="pdfImportTitle">${pl.pdfImportTitle}</h2><p id="pdfImportFilename"></p><p id="pdfImportStatus" role="status"></p><div class="pdf-import-nav"><button id="pdfImportPrev" type="button" disabled>${pl.pdfImportPrevious}</button><span id="pdfImportPage"></span><button id="pdfImportNext" type="button" disabled>${pl.pdfImportNext}</button></div><canvas id="pdfImportCanvas" hidden></canvas><div class="save-actions"><a id="pdfImportDownload" hidden>${pl.pdfImportDownload}</a><a id="pdfImportNative" target="_blank" rel="noopener noreferrer" hidden>${pl.pdfImportNative}</a><button id="pdfImportText" type="button" disabled>${pl.pdfImportText}</button><button id="pdfImportClose" type="button">${pl.close}</button></div><p>${pl.pdfImportPrintHint}</p></dialog>`
}

let busy = false
let localWorkerLoaded = false
export async function openPdf(file: File, onImport: (content: JSONContent) => void) {
  if (busy) return
  busy = true
  const dialog = element<HTMLDialogElement>('pdfImportDialog')
  const canvas = element<HTMLCanvasElement>('pdfImportCanvas')
  const message = element('pdfImportStatus')
  const pageLabel = element('pdfImportPage')
  const previous = element<HTMLButtonElement>('pdfImportPrev')
  const next = element<HTMLButtonElement>('pdfImportNext')
  const importButton = element<HTMLButtonElement>('pdfImportText')
  const download = element<HTMLAnchorElement>('pdfImportDownload')
  const close = element<HTMLButtonElement>('pdfImportClose')
  const native = element<HTMLAnchorElement>('pdfImportNative')
  let phase = 'PDF-READ'
  const fail = (error: unknown, stage: string) => {
    if (closed) return
    const name = error instanceof Error ? error.name : ''
    const code = name === 'PasswordException' ? 'PDF-PASSWORD' : name === 'InvalidPDFException' ? 'PDF-INVALID' : stage
    message.textContent = (code === 'PDF-PASSWORD' ? pl.pdfImportPassword : code === 'PDF-INVALID' || code === 'PDF-SIGNATURE' ? pl.pdfImportError : pl.pdfImportEngineError) + ' (' + code + ')'
  }
  let closed = false, rendering = false, pageNumber = 1
  let task: ReturnType<typeof getDocument> | undefined
  let renderTask: { cancel(): void } | undefined
  let workerUrl: string | undefined, originalUrl: string | undefined
  let destroyPromise: Promise<void> | undefined
  const dispose = () => {
    if (destroyPromise) return destroyPromise
    closed = true
    renderTask?.cancel()
    destroyPromise = (async () => {
      try { await task?.destroy() } catch {}
      if (workerUrl) URL.revokeObjectURL(workerUrl)
      // Затримка дає системному завантаженню прочитати оригінал.
      if (originalUrl) { const url = originalUrl; window.setTimeout(() => URL.revokeObjectURL(url), 60000) }
      download.removeAttribute('href')
      download.hidden = true
      native.removeAttribute('href')
      native.hidden = true
      canvas.width = canvas.height = 0
      busy = false
    })()
    return destroyPromise
  }
  dialog.addEventListener('close', () => void dispose(), { once: true })
  close.onclick = () => dialog.close()
  previous.disabled = next.disabled = importButton.disabled = true
  download.hidden = native.hidden = canvas.hidden = true
  pageLabel.textContent = ''
  element('pdfImportFilename').textContent = file.name
  message.textContent = pl.pdfImportLoading
  dialog.showModal()
  try {
    if (file.size > maxBytes) { message.textContent = pl.pdfImportLimit; return }
    const bytes = new Uint8Array(await file.arrayBuffer())
    if (closed || !dialog.open) return
    const signature = new TextDecoder().decode(bytes.subarray(0, 1024))
    phase = 'PDF-SIGNATURE'
    if (!signature.includes('%PDF-')) throw Error('signature')
    originalUrl = URL.createObjectURL(new Blob([file], { type: 'application/pdf' }))
    download.href = native.href = originalUrl
    download.download = file.name
    download.hidden = native.hidden = false
    phase = 'PDF-WORKER'
    // У file:// PDF.js створює ще одну Blob-обгортку з вкладеним import().
    // WebKit блокує її для непрозорого походження. Для автономного файла
    // завантажуємо вбудований обробник прямо в сторінку (режим PDF.js без Worker).
    if (!localWorkerLoaded) {
      workerUrl = URL.createObjectURL(new Blob([workerSource], { type: 'text/javascript' }))
      if (location.protocol === 'file:') {
        await import(/* @vite-ignore */ workerUrl)
        localWorkerLoaded = true
        if (closed || !dialog.open) return
      } else {
        GlobalWorkerOptions.workerSrc = workerUrl
      }
    }
    task = getDocument({ data: bytes, isEvalSupported: false, enableXfa: false, useWorkerFetch: false, isOffscreenCanvasSupported: false, isImageDecoderSupported: false, maxImageSize: 16000000, stopAtErrors: false })
    phase = 'PDF-LOAD'
    const pdf = await task.promise
    if (closed || !dialog.open) return
    if (pdf.numPages > maxPages) { message.textContent = pl.pdfImportLimit; return }
    const updateNavigation = () => {
      previous.disabled = rendering || closed || pageNumber <= 1
      next.disabled = rendering || closed || pageNumber >= pdf.numPages
      pageLabel.textContent = pageNumber + ' / ' + pdf.numPages
    }
    const show = async () => {
      if (rendering || closed) return
      rendering = true
      importButton.disabled = true
      updateNavigation()
      try {
        const page = await pdf.getPage(pageNumber)
        if (closed || !dialog.open) return
        const base = page.getViewport({ scale: 1 })
        const scale = Math.min(1.7, 1400 / Math.max(base.width, base.height))
        const viewport = page.getViewport({ scale })
        canvas.width = Math.ceil(viewport.width)
        canvas.height = Math.ceil(viewport.height)
        const canvasContext = canvas.getContext('2d')
        if (!canvasContext) throw Error('canvas')
        const job = page.render({ canvasContext, viewport })
        renderTask = job
        await job.promise
        if (!closed && dialog.open) { canvas.hidden = false; message.textContent = '' }
        page.cleanup()
      } catch (error) {
        fail(error, 'PDF-RENDER')
      } finally {
        renderTask = undefined
        rendering = false
        if (!closed) { updateNavigation(); importButton.disabled = false }
      }
    }
    previous.onclick = () => { if (!rendering && pageNumber > 1) { pageNumber--; void show() } }
    next.onclick = () => { if (!rendering && pageNumber < pdf.numPages) { pageNumber++; void show() } }
    importButton.onclick = async () => {
      if (rendering || closed || !window.confirm(pl.pdfImportConfirm)) return
      rendering = true
      importButton.disabled = true
      updateNavigation()
      message.textContent = pl.pdfImportExtracting
      try {
        const blocks: JSONContent[] = []
        let length = 0, uncertain = false, emptyPages = 0
        for (let n = 1; n <= pdf.numPages; n++) {
          const p = await pdf.getPage(n)
          const tc = await p.getTextContent({ disableNormalization: true })
          if (closed || !dialog.open) return
          const rebuilt = reconstructPdfPage(tc.items.filter(item => 'str' in item))
          uncertain ||= rebuilt.uncertain
          if (!rebuilt.paragraphs.some(s => s.trim())) emptyPages++
          length += rebuilt.paragraphs.reduce((sum,s) => sum + s.length + 1, 0)
          if (length > maxText) { message.textContent = pl.pdfImportLimit; return }
          blocks.push(...pdfPageBlocks(rebuilt))
          p.cleanup()
          message.textContent = pl.pdfImportExtracting + ' ' + n + ' / ' + pdf.numPages
          await new Promise<void>(resolve => setTimeout(resolve, 0))
          if (closed || !dialog.open) return
        }
        if (!blocks.some(b => b.content?.some(n => n.text?.trim()))) { message.textContent = pl.pdfImportEmpty; return }
        if ((uncertain || emptyPages > 0) && !window.confirm(pl.pdfImportUncertain + (emptyPages ? ' (' + pl.pdfImportBlankPages + ': ' + emptyPages + ')' : ''))) { message.textContent = pl.pdfImportUncertain; return }
        // Закриваємо модальний перегляд до існуючого підтвердження заміни.
        dialog.close()
        await dispose()
        onImport({type:'doc',content:blocks})
      } catch (error) {
        fail(error, 'PDF-TEXT')
      } finally {
        rendering = false
        if (!closed) { updateNavigation(); importButton.disabled = false }
      }
    }
    await show()
  } catch (error) {
    fail(error, phase)
  }
}
