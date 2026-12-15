import type { Editor } from '@tiptap/core'
import { pl } from './locale'
import {
  paragraphKeys,
  paragraphDefaults,
  paragraphNumber,
  isIndent,
  type ParagraphKey,
  type ParagraphValues,
} from './paragraph-values'
import { applyParagraph, currentParagraph } from './paragraph'
const field = (key: ParagraphKey) =>
  `<label>${pl.paragraphLabels[key]}<input id="para-${key}" inputmode="decimal" maxlength="6" autocomplete="off"></label>`
type PresetKey = 'lineHeight' | 'spaceAfter' | 'indentFirst'
const presets: Record<PresetKey, readonly (readonly [string, string])[]> = {
  lineHeight: [
    ['1', '1,0'],
    ['1.15', '1,15'],
    ['1.5', '1,5'],
    ['2', '2,0'],
  ],
  spaceAfter: [
    ['0', pl.paraNone],
    ['3', pl.paraSmall],
    ['6', pl.paraNormal],
    ['12', pl.paraLarge],
  ],
  indentFirst: [
    ['0', pl.paraNone],
    ['12', pl.paraSmall],
    ['24', pl.paraNormal],
    ['36', pl.paraLarge],
  ],
}
const presetKeys = Object.keys(presets) as PresetKey[]
function preset(key: PresetKey) {
  return `<label class="paragraph-simple-field"><span>${pl.paraSimpleLabels[key]}</span><select id="preset-${key}"><option value="" disabled>${pl.paragraphMixed}</option>${presets[key].map(([value, label]) => `<option value="${value}">${label}</option>`).join('')}<option value="custom">${pl.paraCustom}</option></select></label>`
}
export function paragraphMarkup() {
  return `<dialog id="paragraphDialog" aria-labelledby="paragraphTitle"><form id="paragraphForm"><h2 id="paragraphTitle">${pl.paragraphTitle}</h2><p class="paragraph-note">${pl.paragraphHint}</p><div class="paragraph-simple">${presetKeys.map(preset).join('')}</div><p id="paragraphListHint" class="paragraph-note" hidden>${pl.paragraphListHint}</p><details id="paragraphAdvanced"><summary>${pl.paraAdvanced}</summary><p class="paragraph-note">${pl.paraAdvancedHint}</p><div class="paragraph-fields">${paragraphKeys.map(field).join('')}</div></details><p id="paragraphError" role="alert" hidden>${pl.paragraphError}</p><div class="save-actions paragraph-actions"><button type="button" id="paragraphReset">${pl.paragraphReset}</button><button type="button" id="paragraphCancel">${pl.cancel}</button><button type="submit" class="primary" id="paragraphApply">${pl.applyColor}</button></div></form></dialog>`
}
export function bindParagraph(
  current: () => Editor,
  resume: (editor: Editor, control: HTMLElement) => void,
) {
  const trigger = document.getElementById('paragraphOpen') as HTMLButtonElement,
    dialog = document.getElementById('paragraphDialog') as HTMLDialogElement,
    form = document.getElementById('paragraphForm') as HTMLFormElement,
    error = document.getElementById('paragraphError')!
  const advanced = document.getElementById('paragraphAdvanced') as HTMLDetailsElement
  const fields = Object.fromEntries(
    paragraphKeys.map((k) => [k, document.getElementById('para-' + k)]),
  ) as Record<ParagraphKey, HTMLInputElement>
  const selects = Object.fromEntries(
    presetKeys.map((k) => [k, document.getElementById('preset-' + k)]),
  ) as Record<PresetKey, HTMLSelectElement>
  let touched = new Set<ParagraphKey>(),
    active: Editor | undefined
  function syncPreset(k: PresetKey) {
    const n = paragraphNumber(k, fields[k].value)
    const select = selects[k]
    select.disabled = fields[k].disabled
    select.value =
      fields[k].value.trim() === ''
        ? ''
        : n !== null && presets[k].some(([v]) => Number(v) === n)
          ? String(n)
          : 'custom'
  }
  trigger.addEventListener('mousedown', (e) => e.preventDefault())
  trigger.onclick = () => {
    active = current()
    touched = new Set()
    advanced.open = false
    const state = currentParagraph(active)
    for (const k of paragraphKeys) {
      const el = fields[k]
      el.value = state.fields[k] === null ? '' : String(state.fields[k]).replace('.', ',')
      el.placeholder = state.fields[k] === null ? pl.paragraphMixed : ''
      el.disabled = state.hasList && isIndent(k)
      el.removeAttribute('aria-invalid')
    }
    for (const k of presetKeys) syncPreset(k)
    document.getElementById('paragraphListHint')!.hidden = !state.hasList
    error.hidden = true
    dialog.showModal()
  }
  for (const k of paragraphKeys)
    fields[k].oninput = () => {
      touched.add(k)
      error.hidden = true
      fields[k].removeAttribute('aria-invalid')
      if (presetKeys.includes(k as PresetKey)) syncPreset(k as PresetKey)
    }
  for (const k of presetKeys)
    selects[k].onchange = () => {
      const v = selects[k].value
      if (v === 'custom') {
        advanced.open = true
        fields[k].focus()
        fields[k].select()
        return
      }
      if (v === '') return
      fields[k].value = v.replace('.', ',')
      touched.add(k)
      fields[k].removeAttribute('aria-invalid')
      error.hidden = true
    }
  document.getElementById('paragraphReset')!.onclick = () => {
    for (const k of paragraphKeys)
      if (!fields[k].disabled) {
        fields[k].value = String(paragraphDefaults[k]).replace('.', ',')
        touched.add(k)
        fields[k].removeAttribute('aria-invalid')
      }
    for (const k of presetKeys) syncPreset(k)
    error.hidden = true
  }
  document.getElementById('paragraphCancel')!.onclick = () => dialog.close()
  form.onsubmit = (e) => {
    e.preventDefault()
    const patch: Partial<ParagraphValues> = {}
    for (const k of touched) {
      if (fields[k].disabled) continue
      const v = paragraphNumber(k, fields[k].value)
      if (v === null) {
        advanced.open = true
        error.hidden = false
        fields[k].setAttribute('aria-invalid', 'true')
        fields[k].focus()
        return
      }
      patch[k] = v
    }
    const editor = current()
    dialog.close()
    if (editor !== active || editor.isDestroyed) return
    applyParagraph(editor, patch)
    trigger.focus({ preventScroll: true })
    resume(editor, trigger)
  }
}
