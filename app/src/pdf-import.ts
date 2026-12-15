import { icon } from './icons'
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
  return `<dialog id="pdfImportDialog" aria-labelledby="pdfImportTitle">
    <h2 id="pdfImportTitle">${pl.pdfImportTitle}</h2><p id="pdfImportFilename"></p>
    <p id="pdfImportStatus" role="status"></p>
    <div class="pdf-import-nav">
      <button id="pdfImportPrev" type="button" aria-label="${pl.pdfImportPrevious}" title="${pl.pdfImportPrevious}" disabled>${icon('prev')}</button>
      <span id="pdfImportPage" role="status"></span>
      <button id="pdfImportNext" type="button" aria-label="${pl.pdfImportNext}" title="${pl.pdfImportNext}" disabled>${icon('next')}</button>
      <button id="pdfMinus" type="button" aria-label="${pl.pageZoomOut}" title="${pl.pageZoomOut}" disabled>−</button>
      <button id="pdfFit" type="button" aria-label="${pl.previewFit}" title="${pl.previewFit}" disabled>100%</button>
      <button id="pdfPlus" type="button" aria-label="${pl.pageZoomIn}" title="${pl.pageZoomIn}" disabled>+</button>
    </div>
    <div id="pdfViewport" tabindex="0" role="region" aria-label="${pl.pdfImportTitle}"><canvas id="pdfImportCanvas" hidden></canvas></div>
    <div class="save-actions">
      <a id="pdfImportDownload" hidden>${pl.pdfImportDownload}</a>
      <a id="pdfImportNative" target="_blank" rel="noopener noreferrer" hidden>${pl.pdfImportNative}</a>
      <button id="pdfImportClose" type="button">${pl.close}</button>
      <button id="pdfImportText" type="button" class="primary" disabled>${pl.pdfImportText}</button>
    </div><p>${pl.pdfImportPrintHint}</p>
  </dialog>`
}

let releasePreview: (() => void) | undefined
let localWorkerLoaded = false
export async function openPdf(file: File, onImport: (content: JSONContent) => void) {
  const dialog = element<HTMLDialogElement>('pdfImportDialog')
  if (dialog.open) return
  // close надходить пізніше за dialog.close(). Звільняємо попередню сесію
  // також перед негайним повторним відкриттям через системний вибір файла.
  releasePreview?.()
  const canvas = element<HTMLCanvasElement>('pdfImportCanvas')
  const message = element('pdfImportStatus')
  const pageLabel = element('pdfImportPage')
  const previous = element<HTMLButtonElement>('pdfImportPrev')
  const next = element<HTMLButtonElement>('pdfImportNext')
  const panel = element('pdfViewport')
  const minus = element<HTMLButtonElement>('pdfMinus')
  const fit = element<HTMLButtonElement>('pdfFit')
  const plus = element<HTMLButtonElement>('pdfPlus')
  let zoom = 1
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
      previous.onclick = next.onclick = minus.onclick = plus.onclick = fit.onclick = importButton.onclick = null
      // Затримка дає системному завантаженню прочитати оригінал.
      if (originalUrl) { const url = originalUrl; window.setTimeout(() => URL.revokeObjectURL(url), 60000) }
      download.removeAttribute('href')
      download.hidden = true
      native.removeAttribute('href')
      native.hidden = true
      canvas.width = canvas.height = 0
      releasePreview = undefined
      dialog.onclose = close.onclick = null
      try { await task?.destroy() } catch {}
      if (workerUrl) URL.revokeObjectURL(workerUrl)
    })()
    return destroyPromise
  }
  releasePreview = () => { if (!dialog.open) void dispose() }
  dialog.onclose = releasePreview
  close.onclick = () => {
    dialog.close()
    void dispose()
  }
  previous.disabled = next.disabled = minus.disabled = plus.disabled = fit.disabled = importButton.disabled = true
  fit.textContent = '100%'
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
      minus.disabled = fit.disabled = rendering || closed || zoom <= 1
      plus.disabled = rendering || closed || zoom >= 3
      fit.textContent = Math.round(zoom * 100) + '%'
      pageLabel.textContent = pageNumber + ' / ' + pdf.numPages
    }
    const show = async (oldZoom?: number) => {
      if (rendering || closed) return
      rendering = true
      importButton.disabled = true
      updateNavigation()
      const left = panel.scrollLeft, top = panel.scrollTop
      let page: Awaited<ReturnType<typeof pdf.getPage>> | undefined
      try {
        page = await pdf.getPage(pageNumber)
        if (closed || !dialog.open) return
        const base = page.getViewport({ scale: 1 })
        if (!(base.width > 0 && base.height > 0) || !Number.isFinite(base.width + base.height))
          throw Error('viewport')
        // Збільшення перемальовує PDF з оригіналу. Обмежуємо пам’ять canvas на iOS.
        const target = Math.max(1, panel.clientWidth) * zoom * Math.min(devicePixelRatio || 1, 3)
        const scale = Math.min(
          Math.max(1.5, Math.max(1080, target) / base.width),
          4096 / Math.max(base.width, base.height),
          Math.sqrt(6000000 / (base.width * base.height)),
        )
        const viewport = page.getViewport({ scale })
        canvas.width = Math.ceil(viewport.width)
        canvas.height = Math.ceil(viewport.height)
        const canvasContext = canvas.getContext('2d')
        if (!canvasContext) throw Error('canvas')
        const job = page.render({ canvasContext, viewport })
        renderTask = job
        await job.promise
        if (!closed && dialog.open) {
          canvas.style.width = (zoom * 100) + '%'
          canvas.hidden = false
          message.textContent = ''
          const factor = oldZoom ? zoom / oldZoom : 0
          // Зберігаємо початок видимої ділянки, зокрема перший рядок короткого аркуша.
          panel.scrollLeft = zoom === 1 ? 0 : left * factor
          panel.scrollTop = top * factor
        }
      } catch (error) {
        if (!closed) canvas.hidden = true
        fail(error, 'PDF-RENDER')
      } finally {
        page?.cleanup()
        renderTask = undefined
        rendering = false
        if (!closed) { updateNavigation(); importButton.disabled = false }
      }
    }
    const resize = (value: number) => {
      if (closed || rendering) return
      const old = zoom
      zoom = Math.min(3, Math.max(1, value))
      if (old !== zoom) void show(old)
    }
    fit.onclick = () => resize(1)
    minus.onclick = () => resize(zoom - .5)
    plus.onclick = () => resize(zoom + .5)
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
          if (closed || !dialog.open) return
          const tc = await p.getTextContent({ disableNormalization: true }).finally(() => p.cleanup())
          if (closed || !dialog.open) return
          const fragments = tc.items.filter(item => 'str' in item)
          if (fragments.reduce((sum, item) => sum + item.str.length, length) > maxText) {
            message.textContent = pl.pdfImportLimit
            return
          }
          const rebuilt = reconstructPdfPage(fragments)
          uncertain ||= rebuilt.uncertain
          if (!rebuilt.paragraphs.some(s => s.trim())) emptyPages++
          length += rebuilt.paragraphs.reduce((sum,s) => sum + s.length + 1, 0)
          if (length > maxText) { message.textContent = pl.pdfImportLimit; return }
          for (const block of pdfPageBlocks(rebuilt)) blocks.push(block)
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
