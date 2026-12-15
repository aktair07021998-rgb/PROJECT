import { element } from './element'
import { pl } from './locale'
import { detectEncoding, uncertainText } from './import-quality'

export function encodingMarkup() {
  return `<dialog id="encodingDialog" aria-labelledby="encodingTitle">
    <h2 id="encodingTitle">${pl.previewEncoding}</h2><p>${pl.previewHint}</p>
    <label class="save-field">${pl.encoding}<select id="encodingChoice">
      <option value="utf-8">UTF-8</option>
      <option value="windows-1250">Windows-1250 · ${pl.encPL}</option>
      <option value="windows-1251">Windows-1251 · ${pl.encUA}</option>
      <option value="utf-16le">UTF-16 LE</option><option value="utf-16be">UTF-16 BE</option>
    </select></label>
    <pre id="encodingSample" tabindex="0"></pre><p id="encodingWarning" role="status"></p>
    <div class="save-actions"><button type="button" id="encodingCancel">${pl.cancel}</button>
    <button type="button" id="encodingOpen" class="primary">${pl.openCopy}</button></div>
  </dialog>`
}

// Не намагаємося вгадати мову однобайтового файлу. Показуємо зразок до заміни документа.
export function chooseEncoding(bytes: Uint8Array): Promise<string | null> {
  const dialog = element<HTMLDialogElement>('encodingDialog')
  const choice = element<HTMLSelectElement>('encodingChoice')
  const sample = element('encodingSample')
  const open = element<HTMLButtonElement>('encodingOpen')
  const cancel = element('encodingCancel')
  let text = '', result: string | null = null
  const update = () => {
    text = new TextDecoder(choice.value).decode(bytes)
    sample.textContent = text.slice(0, 3000)
    sample.scrollTop = 0
    open.disabled = text.includes('\0')
    element('encodingWarning').textContent = uncertainText(text) ? pl.encodingProblem : ''
  }
  choice.value = detectEncoding(bytes)
  choice.onchange = update
  update()
  return new Promise(resolve => {
    open.onclick = () => {
      if (uncertainText(text) && !window.confirm(pl.importEncodingWarning)) return
      result = text
      dialog.close()
    }
    cancel.onclick = () => dialog.close()
    dialog.addEventListener('close', () => {
      choice.onchange = open.onclick = cancel.onclick = null
      sample.textContent = ''
      resolve(result)
    }, { once: true })
    dialog.showModal()
  })
}
