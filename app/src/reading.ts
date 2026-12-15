import { TextStyle } from '@tiptap/extension-text-style'
import { asHex, screenInk } from './ink'
import { element } from './element'
import { pl } from './locale'

const preference = 'monastery-editor.light-paper'
const dark = { paper: '#111316', ink: '#f2f4f7' }
const light = { paper: '#fffefa', ink: '#202124' }
export function paperColors() {
  return document.documentElement.dataset.paper === 'light' ? light : dark
}

// Лише представлення позначки на екрані. JSON, HTML буфера обміну та друк
// продовжують використовувати оригінальні колір і тло з моделі документа.
export const ScreenTextStyle = TextStyle.extend({
  addMarkView() {
    return ({ HTMLAttributes, mark }) => {
      const dom = document.createElement('span')
      if (HTMLAttributes.style) dom.style.cssText = HTMLAttributes.style
      if (/^\d+(?:\.\d+)?pt$/.test(mark.attrs.fontSize))
        dom.style.setProperty('--reading-size', mark.attrs.fontSize)
      const color = asHex(mark.attrs.color)
      const bg = asHex(mark.attrs.backgroundColor)
      if (color || bg) {
        for (const [mode, paper] of [['light', light], ['dark', dark]] as const) {
          const ink = color ?? paper.ink
          const adjusted = screenInk(ink, bg ?? paper.paper)
          if (ink !== adjusted) dom.style.setProperty('--ink-' + mode, adjusted)
        }
      }
      return { dom, contentDOM: dom }
    }
  },
})

export function bindReading(refresh: () => void) {
  const root = document.documentElement
  const theme = element('paperTheme')
  const focus = element('focusMode')
  function setLight(enabled: boolean) {
    root.dataset.paper = enabled ? 'light' : 'dark'
    theme.setAttribute('aria-pressed', String(enabled))
  }
  let lightPaper = false
  try { lightPaper = localStorage.getItem(preference) === 'light' } catch {}
  setLight(lightPaper)
  theme.onclick = () => {
    setLight(root.dataset.paper !== 'light')
    try { localStorage.setItem(preference, root.dataset.paper!) } catch {}
    refresh()
  }
  function showFocus(enabled: boolean) {
    root.classList.toggle('focused-paper', enabled)
    focus.setAttribute('aria-pressed', String(enabled))
    focus.title = enabled ? pl.focusExit : pl.focusMode
  }
  focus.onclick = () => showFocus(!root.classList.contains('focused-paper'))
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !event.isComposing && !document.querySelector('dialog[open]'))
      showFocus(false)
  })
}
