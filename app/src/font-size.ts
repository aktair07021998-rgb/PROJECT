import { pl } from './locale'
const presets = ['10', '12', '14', '16', '18', '24', '36']
const CUSTOM = 'custom'
// Діапазон узгоджено з імпортом Word і генерацією PDF; DOCX використовує півпункти.
export function normalizeSize(raw: string): string | null {
  const v = raw.trim().replace(',', '.')
  if (!/^\d{1,2}(?:\.\d+)?$/.test(v)) return null
  const n = Number(v)
  return n >= 6 && n <= 96 && Number.isInteger(n * 2) ? String(n) : null
}
export function sizeOptions() {
  return (
    '<option value="">' +
    pl.fontSizeDefault +
    '</option>' +
    presets.map((v) => '<option>' + v + '</option>').join('') +
    '<option value="' +
    CUSTOM +
    '">' +
    pl.customSize +
    '</option>'
  )
}
export function sizeMarkup() {
  return `<dialog id="sizeDialog" aria-labelledby="sizeTitle"><form id="sizeForm"><h2 id="sizeTitle">${pl.customSizeTitle}</h2><label class="save-field">${pl.sizePt}<input id="customSize" inputmode="decimal" autocomplete="off" maxlength="5" aria-describedby="sizeHint sizeError"></label><p id="sizeHint">${pl.customSizeHint}</p><p id="sizeError" role="alert" hidden>${pl.customSizeError}</p><div class="save-actions"><button type="button" id="sizeCancel">${pl.cancel}</button><button type="submit" class="primary">${pl.applyColor}</button></div></form></dialog>`
}
export function renderSize(select: HTMLSelectElement, value: string) {
  const v = value.replace(/pt$/, '')
  select.querySelector('[data-current-size]')?.remove()
  if (v && !presets.includes(v)) {
    const o = new Option(v.replace('.', ','), v)
    o.dataset.currentSize = 'true'
    select.insertBefore(o, select.lastElementChild)
  }
  select.value = v
}
export function bindSize(
  select: HTMLSelectElement,
  current: () => string,
  apply: (v: string, control: HTMLElement) => void,
) {
  const dialog = document.getElementById('sizeDialog') as HTMLDialogElement
  const form = document.getElementById('sizeForm') as HTMLFormElement
  const field = document.getElementById('customSize') as HTMLInputElement
  const error = document.getElementById('sizeError')!
  const reset = () => {
    error.hidden = true
    field.removeAttribute('aria-invalid')
  }
  select.onchange = () => {
    if (select.value !== CUSTOM) {
      apply(select.value ? select.value + 'pt' : '', select)
      return
    }
    const previous = current()
    renderSize(select, previous)
    field.value = (previous.replace(/pt$/, '') || '14').replace('.', ',')
    reset()
    dialog.showModal()
    field.focus()
    field.select()
  }
  field.oninput = reset
  document.getElementById('sizeCancel')!.onclick = () => dialog.close()
  form.onsubmit = (e) => {
    e.preventDefault()
    const value = normalizeSize(field.value)
    if (value === null) {
      error.hidden = false
      field.setAttribute('aria-invalid', 'true')
      field.focus()
      return
    }
    dialog.close()
    renderSize(select, value)
    select.focus({ preventScroll: true })
    apply(value + 'pt', select)
  }
}
