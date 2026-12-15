import { paperColors } from './reading'
import { contrast } from './ink'
import { pl } from './locale'

type PaletteId = 'color' | 'highlight'
const colors = [
  '#ffffff',
  '#f2f4f7',
  '#c0c0c0',
  '#808080',
  '#000000',
  '#ff0000',
  '#b91c1c',
  '#ff8800',
  '#ffff00',
  '#fff19c',
  '#84cc16',
  '#008000',
  '#00ffff',
  '#1855ba',
  '#0000ff',
  '#7c3aed',
  '#ff00ff',
  '#ec4899',
  '#8b4513',
  '#0f766e',
]
// Для виділення залишаємо меншу палітру; колір тексту не обмежуємо.
const backgrounds = [
  '#ffffff',
  '#c0c0c0',
  '#ffff00',
  '#fff19c',
  '#84cc16',
  '#00ffff',
  '#ec4899',
  '#b91c1c',
  '#1855ba',
  '#7c3aed',
  '#0f766e',
  '#8b4513',
]
function usableBackground(background: string, text: string) {
  return contrast(background, text) >= 4.5 && contrast(background, paperColors().paper) >= 1.5
}
const valid = (value: string) => /^#[0-9a-f]{6}$/i.test(value)
function button(id: PaletteId) {
  return document.getElementById(id) as HTMLButtonElement
}
function panel(id: PaletteId) {
  return document.getElementById(id + '-palette') as HTMLElement
}
function hex(id: PaletteId) {
  return document.getElementById(id + '-hex') as HTMLInputElement
}

export function paletteMarkup(id: PaletteId, label: string, initial: string) {
  return `<div class="palette-control"><span class="palette-label">${label}</span>
    <button id="${id}" type="button" class="palette-trigger" aria-label="${label}" aria-expanded="false" aria-controls="${id}-palette" data-color="${initial}"><span class="palette-sample${initial ? '' : ' no-color'}" style="background:${initial}"></span></button>
    <div id="${id}-palette" class="palette-panel" hidden aria-label="${label}">
      <button type="button" class="palette-default" data-choice=""><span class="palette-sample ${id === 'highlight' ? 'no-color' : ''}" style="background:${id === 'color' ? '#f2f4f7' : ''}"></span><span>${id === 'highlight' ? pl.noBackground : pl.defaultColor}</span></button>
      <div class="palette-grid">${(id === 'highlight' ? backgrounds : colors).map((c) => `<button type="button" class="palette-swatch" data-choice="${c}" style="background:${c}" title="${c}" aria-label="${c}"></button>`).join('')}</div>
      ${id === 'highlight' ? `<p class="palette-note">${pl.contrastHint}</p><p class="palette-note palette-empty" hidden>${pl.noMatchingBackground}</p>` : ''}
      <form class="palette-custom"><label>HEX <input id="${id}-hex" aria-label="HEX" maxlength="7" placeholder="#1855ba" autocomplete="off" spellcheck="false"></label><button type="submit">${pl.applyColor}</button></form>
      <span class="palette-error" role="status" hidden>${pl.invalidColor}</span>
    </div></div>`
}
export function showColor(id: PaletteId, value: string) {
  const b = button(id)
  if (!b) return
  const safe = valid(value) ? value : ''
  b.dataset.color = safe
  b.title =
    (id === 'highlight' ? pl.toolHints.highlight : pl.toolHints.color) +
    ' ' +
    (safe || (id === 'highlight' ? pl.noBackground : pl.defaultColor))
  const sample = b.querySelector<HTMLElement>('.palette-sample')!
  sample.style.background = safe || ''
  if (id === 'color') panel(id).querySelector<HTMLElement>('.palette-default .palette-sample')!.style.background = paperColors().ink
  sample.classList.toggle('no-color', !safe)
}

export function bindPalettes(apply: (id: PaletteId, value: string, control: HTMLElement) => void) {
  let opened: PaletteId | null = null
  const textColor = () => button('color').dataset.color || paperColors().ink
  function filterBackgrounds() {
    const menu = panel('highlight')
    let count = 0
    for (const swatch of menu.querySelectorAll<HTMLButtonElement>('.palette-swatch')) {
      swatch.hidden = !usableBackground(swatch.dataset.choice!, textColor())
      if (!swatch.hidden) count++
    }
    menu.querySelector<HTMLElement>('.palette-empty')!.hidden = count > 0
  }
  const close = () => {
    if (!opened) return
    panel(opened).hidden = true
    button(opened).setAttribute('aria-expanded', 'false')
    opened = null
  }
  for (const id of ['color', 'highlight'] as const) {
    const trigger = button(id),
      menu = panel(id),
      field = hex(id)
    const error = menu.querySelector<HTMLElement>('.palette-error')!
    function commit(value: string, reset = false) {
      if (!reset && !valid(value)) {
        error.textContent = pl.invalidColor
        error.hidden = false
        return
      }
      if (id === 'highlight' && !reset && !usableBackground(value, textColor())) {
        error.textContent = pl.lowContrast
        error.hidden = false
        return
      }
      close()
      // Спочатку фіксуємо значення, лише потім повертаємо фокус.
      trigger.focus({ preventScroll: true })
      apply(id, value.toLowerCase(), trigger)
    }
    trigger.addEventListener('mousedown', (event) => event.preventDefault())
    trigger.addEventListener('click', () => {
      if (opened === id) {
        close()
        return
      }
      close()
      opened = id
      if (id === 'highlight') filterBackgrounds()
      menu.hidden = false
      trigger.setAttribute('aria-expanded', 'true')
      field.value = trigger.dataset.color || ''
      error.hidden = true
    })
    menu.addEventListener('mousedown', (event) => {
      if ((event.target as HTMLElement).closest('[data-choice]')) event.preventDefault()
    })
    menu.addEventListener('click', (event) => {
      const swatch = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-choice]')
      if (swatch) commit(swatch.dataset.choice!, swatch.dataset.choice === '')
    })
    menu.querySelector('form')!.addEventListener('submit', (event) => {
      event.preventDefault()
      const v = field.value.trim()
      commit(v.startsWith('#') ? v : '#' + v)
    })
    field.addEventListener('input', () => {
      error.hidden = true
    })
    menu.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        close()
        trigger.focus({ preventScroll: true })
      }
    })
  }
  // Клік по аркушу закриває меню, але не скасовує вже застосований колір
  // і не перехоплює природне встановлення курсора.
  document.addEventListener(
    'pointerdown',
    (event) => {
      if (opened && !(event.target as HTMLElement).closest('.palette-control')) close()
    },
    true,
  )
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') close()
  })
}
