import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist/legacy/build/pdf.mjs'
import workerSource from 'pdfjs-dist/legacy/build/pdf.worker.mjs?raw'
import { element } from './element'
import { pl } from './locale'

const maxBytes = 20 * 1024 * 1024
const maxPages = 100
const maxText = 250000

export function isPdf(file: File) {
  return /\.pdf$/i.test(file.name) || file.type.toLowerCase() === 'application/pdf'
}

export function pdfImportMarkup() {
  return `<dialog id="pdfImportDialog" aria-labelledby="pdfImportTitle"><h2 id="pdfImportTitle">${pl.pdfImportTitle}</h2><p id="pdfImportFilename"></p><p id="pdfImportStatus" role="status"></p><div class="pdf-import-nav"><button id="pdfImportPrev" type="button" disabled>${pl.pdfImportPrevious}</button><span id="pdfImportPage"></span><button id="pdfImportNext" type="button" disabled>${pl.pdfImportNext}</button></div><canvas id="pdfImportCanvas" hidden></canvas><div class="save-actions"><a id="pdfImportDownload" hidden>${pl.pdfImportDownload}</a><button id="pdfImportText" type="button" disabled>${pl.pdfImportText}</button><button id="pdfImportClose" type="button">${pl.close}</button></div><p>${pl.pdfImportPrintHint}</p></dialog>`
}

let busy = false
export async function openPdf(file: File, onImport: (text: string) => void) {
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
      canvas.width = canvas.height = 0
      busy = false
    })()
    return destroyPromise
  }
  dialog.addEventListener('close', () => void dispose(), { once: true })
  close.onclick = () => dialog.close()
  previous.disabled = next.disabled = importButton.disabled = true
  download.hidden = canvas.hidden = true
  pageLabel.textContent = ''
  element('pdfImportFilename').textContent = file.name
  message.textContent = pl.pdfImportLoading
  dialog.showModal()
  try {
    if (file.size > maxBytes) { message.textContent = pl.pdfImportLimit; return }
    const bytes = new Uint8Array(await file.arrayBuffer())
    if (closed || !dialog.open) return
    const signature = new TextDecoder().decode(bytes.subarray(0, 1024))
    if (!signature.includes('%PDF-')) throw Error('signature')
    // Worker вбудовано у збірку; URL створюється з локальних байтів.
    workerUrl = URL.createObjectURL(new Blob([workerSource], { type: 'text/javascript' }))
    GlobalWorkerOptions.workerSrc = workerUrl
    task = getDocument({ data: bytes, useWasm: false, enableXfa: false, useWorkerFetch: false, disableWorkerRendering: true, maxImageSize: 16000000, stopAtErrors: true })
    const pdf = await task.promise
    if (closed || !dialog.open) return
    if (pdf.numPages > maxPages) { message.textContent = pl.pdfImportLimit; return }
    originalUrl = URL.createObjectURL(new Blob([file], { type: 'application/pdf' }))
    download.href = originalUrl
    download.download = file.name
    download.hidden = false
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
        const job = page.render({ canvas, viewport })
        renderTask = job
        await job.promise
        if (!closed && dialog.open) { canvas.hidden = false; message.textContent = '' }
        page.cleanup()
      } catch {
        if (!closed) message.textContent = pl.pdfImportError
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
        const pages: string[] = []
        let length = 0
        for (let n = 1; n <= pdf.numPages; n++) {
          const p = await pdf.getPage(n)
          const tc = await p.getTextContent()
          if (closed || !dialog.open) return
          const text = tc.items.map(item => 'str' in item ? item.str + (item.hasEOL ? '\n' : ' ') : '').join('').trim()
          length += text.length
          if (length > maxText) { message.textContent = pl.pdfImportLimit; return }
          pages.push(text)
          p.cleanup()
        }
        const text = pages.join('\n\n')
        if (!text.trim()) { message.textContent = pl.pdfImportEmpty; return }
        // Закриваємо модальний перегляд до існуючого підтвердження заміни.
        dialog.close()
        await dispose()
        onImport(text)
      } catch {
        if (!closed) message.textContent = pl.pdfImportError
      } finally {
        rendering = false
        if (!closed) { updateNavigation(); importButton.disabled = false }
      }
    }
    await show()
  } catch {
    if (!closed) message.textContent = pl.pdfImportError
  }
}
