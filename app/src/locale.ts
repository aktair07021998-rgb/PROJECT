import polish from './pl.json'
import ukrainian from './uk.json'

export type Language = 'pl' | 'uk'
const dictionaries: Record<Language, typeof polish> = { pl: polish, uk: ukrainian }
const key = 'monastery-editor-ui-language'
function readLanguage(): Language {
  try {
    const value = localStorage.getItem(key) ?? localStorage.getItem('project-editor.language.v1')
    if (value === 'pl' || value === 'uk') return value
  } catch {}
  return navigator.language?.toLowerCase().startsWith('uk') ? 'uk' : 'pl'
}
export let language = readLanguage()
export let locale = language === 'uk' ? 'uk-UA' : 'pl-PL'
export let pl = dictionaries[language]

export function switchLanguage(next: Language, app: HTMLElement) {
  if (next === language) return
  const phrases = new Map<string, string>()
  function collect(a: object, b: object) {
    for (const [k, v] of Object.entries(a)) {
      const t = (b as Record<string, unknown>)[k]
      if (typeof v === 'string' && typeof t === 'string') phrases.set(v, t)
      else if (v && t && typeof v === 'object' && typeof t === 'object') collect(v, t)
    }
  }
  collect(pl, dictionaries[next])
  function translate(value: string) {
    const key = value.trim(),
      translated = phrases.get(key)
    return translated ? value.replace(key, () => translated) : value
  }
  const skip = '#editor,#historyContent,#encodingSample,#recoveryList,#systemEvents,#systemModules,#systemMetrics,#fontPreviewList'
  const walker = document.createTreeWalker(app, NodeFilter.SHOW_TEXT)
  let node
  while ((node = walker.nextNode()))
    if (node.nodeValue && !node.parentElement?.closest(skip)) {
      const text = translate(node.nodeValue)
      if (text !== node.nodeValue) node.nodeValue = text
    }
  for (const el of app.querySelectorAll('[title],[aria-label],[label],[placeholder]')) {
    if (el.closest(skip)) continue
    for (const attr of ['title', 'aria-label', 'label', 'placeholder']) {
      const value = el.getAttribute(attr)
      if (value) el.setAttribute(attr, translate(value))
    }
  }
  language = next
  locale = next === 'uk' ? 'uk-UA' : 'pl-PL'
  pl = dictionaries[next]
  document.documentElement.lang = next
  document.title = pl.title
  try {
    localStorage.setItem(key, next)
  } catch {}
}
