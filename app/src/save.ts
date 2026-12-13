import type { Editor } from '@tiptap/core'
import { safeName } from './document'
import { wordBlob } from './word'
import { pl } from './locale'

type Format = 'docx' | 'txt' | 'pdf'
type FileHandle = { createWritable(): Promise<{ write(blob: Blob): Promise<void>; close(): Promise<void>; abort(): Promise<void> }> }
type Picker = (options: { suggestedName: string; types: {description: string; accept: Record<string,string[]>}[]; excludeAcceptAllOption: boolean }) => Promise<FileHandle>
const mime = {docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document', txt:'text/plain'}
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
    <div class="save-actions"><button type="button" id="saveCancel">${pl.cancel}</button><button type="submit" class="primary" id="saveConfirm">${pl.save}</button></div>
  </form></dialog>`
}

async function saveFile(filename: string, type: 'txt' | 'docx', make: () => Promise<Blob>) {
  const picker = (window as Window & {showSaveFilePicker?: Picker}).showSaveFilePicker
  let handle: FileHandle | undefined
  // Системний діалог викликаємо до асинхронного пакування, поки діє жест користувача.
  if (picker) {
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
  // У браузерах/вбудованих переглядачах без доступу до системного діалогу.
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
  return 'downloaded'
}

export function bindSave(current: () => Editor, title: () => string, report: (message:string) => void) {
  const dialog = document.getElementById('saveDialog') as HTMLDialogElement
  const form = document.getElementById('saveForm') as HTMLFormElement
  const name = document.getElementById('saveName') as HTMLInputElement
  const button = document.getElementById('save') as HTMLButtonElement
  const confirm = document.getElementById('saveConfirm') as HTMLButtonElement
  let busy = false
  button.onclick = () => {
    if (busy) return
    name.value = title().trim() || 'Dokument'
    dialog.showModal()
  }
  document.getElementById('saveCancel')!.onclick = () => dialog.close()
  form.addEventListener('change', () => {
    confirm.textContent = new FormData(form).get('saveFormat') === 'pdf' ? pl.printPDF : pl.save
  })
  form.onsubmit = async event => {
    event.preventDefault()
    if (busy) return
    const format = new FormData(form).get('saveFormat') as Format
    const filename = safeName(name.value,format)
    const editor = current()
    const content = editor.getJSON()
    const text = editor.getText({blockSeparator:'\n'})
    dialog.close()
    if (format === 'pdf') {
      report(pl.pdfInstructions)
      const previous = document.title
      document.title = filename.replace(/\.pdf$/i,'')
      try { window.print() } catch { report(pl.saveError) } finally { document.title = previous }
      return
    }
    busy = true
    button.disabled = true
    try {
      const result = await saveFile(filename,format,() => format === 'docx' ? wordBlob(content) : Promise.resolve(new Blob([text],{type:'text/plain;charset=utf-8'})))
      if (result !== 'canceled') report(result === 'saved' ? pl.savedFile : pl.downloadedFile)
    } catch (e) { if (!canceled(e)) report(pl.saveError) }
    finally { busy = false; button.disabled = false }
  }
}
