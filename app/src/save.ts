import type { Editor } from '@tiptap/core'
import { safeName } from './document'
import { wordBlob } from './word'
import { pdfBlob } from './pdf'
import type { Snapshot } from './revision'
import { pl } from './locale'

export type Format = 'docx' | 'txt' | 'pdf'
type FileHandle = { createWritable(): Promise<{ write(blob: Blob): Promise<void>; close(): Promise<void>; abort(): Promise<void> }> }
type Picker = (options: { suggestedName: string; types: {description: string; accept: Record<string,string[]>}[]; excludeAcceptAllOption: boolean }) => Promise<FileHandle>
const mime = {docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document', txt:'text/plain',pdf:'application/pdf'}
const canceled = (e: unknown) => e instanceof DOMException && e.name === 'AbortError'
const blocked = (e: unknown) => e instanceof DOMException && ['SecurityError','NotSupportedError'].includes(e.name)

export function saveMarkup() {
  return `<dialog id="saveDialog" aria-labelledby="saveTitle"><form id="saveForm">
    <h2 id="saveTitle">${pl.saveTitle}</h2>
    <label class="save-field">${pl.name}<input id="saveName" maxlength="100" required></label>
    <fieldset><legend>${pl.saveFormat}</legend>
      <label class="format-choice"><input type="radio" name="saveFormat" value="docx" checked><span><strong>Word (.docx)</strong><small>${pl.wordDescription}</small></span></label>
      <label class="format-choice"><input type="radio" name="saveFormat" value="pdf"><span><strong>PDF (.pdf)</strong><small>${pl.pdfDescription}</small></span></label>
      <label class="format-choice"><input type="radio" name="saveFormat" value="txt"><span><strong>Tekst (.txt)</strong><small>${pl.txtDescription}</small></span></label>
    </fieldset>
    <div id="saveFallback" hidden><p id="saveNotice" role="status"></p><a id="saveDownload" class="save-download" hidden>${pl.downloadReady}</a></div>
    <div class="save-actions"><button type="button" id="saveCancel">${pl.cancel}</button><button type="submit" class="primary" id="saveConfirm">${pl.save}</button></div>
  </form></dialog>`
}

async function saveFile(filename: string, type: Format, make: () => Promise<Blob>, offer: (blob: Blob, filename: string) => void) {
  const picker = (window as Window & {showSaveFilePicker?: Picker}).showSaveFilePicker
  let handle: FileHandle | undefined
  // Системний діалог викликаємо до асинхронного пакування, поки діє жест користувача.
  if (picker && window.top === window) {
    try {
      handle = await picker.call(window,{suggestedName:filename,types:[{description:type.toUpperCase(),accept:{[mime[type]]:['.'+type]}}],excludeAcceptAllOption:true})
    } catch (e) {
      if (canceled(e)) return 'canceled'
      if (!blocked(e)) throw e
    }
  }
  const blob = await make()
  if (handle) {
    const writer = await handle.createWritable()
    try { await writer.write(blob); await writer.close() }
    catch (e) { try { await writer.abort() } catch {} throw e }
    return 'saved'
  }
  // Не запускаємо приховане завантаження після асинхронного пакування.
  // Залишаємо видиму кнопку, щоб завантаження було окремим жестом.
  offer(blob, filename)
  return 'ready'
}

export function bindSave(current: () => Editor, title: () => string, report: (message:string) => void, snapshot: () => Snapshot, confirmed: (s:Snapshot,format:Format) => void, onClose: () => void) {
  const dialog = document.getElementById('saveDialog') as HTMLDialogElement
  const form = document.getElementById('saveForm') as HTMLFormElement
  const name = document.getElementById('saveName') as HTMLInputElement
  const button = document.getElementById('save') as HTMLButtonElement
  const confirm = document.getElementById('saveConfirm') as HTMLButtonElement
  const fallback = document.getElementById('saveFallback')!
  const notice = document.getElementById('saveNotice')!
  const download = document.getElementById('saveDownload') as HTMLAnchorElement
  const cancel = document.getElementById('saveCancel') as HTMLButtonElement
  let url: string | undefined
  let busy = false
  function resetFallback() {
    if (url) URL.revokeObjectURL(url)
    url = undefined
    download.removeAttribute('href')
    download.hidden = true
    fallback.hidden = true
    notice.textContent = ''
  }
  function offer(blob: Blob, filename: string) {
    resetFallback()
    url = URL.createObjectURL(blob)
    download.href = url
    download.download = filename
    download.hidden = false
    fallback.hidden = false
    notice.textContent = pl.pickerUnavailable
    download.focus()
  }
  download.onclick = () => {
    notice.textContent = pl.downloadCheck
    report(pl.downloadedFile)
  }
  dialog.addEventListener('cancel', event => { if (busy) event.preventDefault() })
  dialog.addEventListener('close', () => { resetFallback(); onClose() })
  name.addEventListener('input', resetFallback)
  button.onclick = () => {
    if (busy) return
    resetFallback()
    name.value = title().trim() || 'Dokument'
    dialog.showModal()
  }
  cancel.onclick = () => { if (!busy) dialog.close() }
  form.addEventListener('change', () => {
    resetFallback()
    confirm.textContent = new FormData(form).get('saveFormat') === 'pdf' ? pl.printPDF : pl.save
  })
  form.onsubmit = async event => {
    event.preventDefault()
    if (busy) return
    const format = new FormData(form).get('saveFormat') as Format
    const filename = safeName(name.value,format)
    const editor = current()
    const saved = snapshot()
    const content = saved.content
    const text = editor.getText({blockSeparator:'\n'})
    resetFallback()
    busy = true
    button.disabled = true
    confirm.disabled = true
    cancel.disabled = true
    name.disabled = true
    for (const input of form.querySelectorAll<HTMLInputElement>('input[type=radio]')) input.disabled = true
    try {
      const result = await saveFile(filename,format,() => format === 'docx' ? wordBlob(content) : format === 'pdf' ? pdfBlob(content,filename.replace(/\.pdf$/i,'')) : Promise.resolve(new Blob([text],{type:'text/plain;charset=utf-8'})), offer)
      if (result === 'saved') { report(pl.savedFile); confirmed(saved,format); dialog.close() }
      if (result === 'canceled') { fallback.hidden = false; notice.textContent = pl.saveCanceled }
    } catch (e) { if (!canceled(e)) { fallback.hidden = false; notice.textContent = pl.saveError; report(pl.saveError) } }
    finally { busy = false; button.disabled = false; confirm.disabled = false; cancel.disabled = false; name.disabled = false; for (const input of form.querySelectorAll<HTMLInputElement>('input[type=radio]')) input.disabled = false }
  }
}
