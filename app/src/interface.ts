import { findMatches, showMatch, replaceMatches } from './editor'
import { pageMarkup } from './save'
import { version as appVersion } from '../package.json'
import type { Editor } from '@tiptap/core'
import {
  chooseStyle,
  chooseToggle,
  clearTyping,
  chosenStyle,
  chosenToggle,
  syncTyping,
  type StyleKey,
} from './typing'
import { pl, language, switchLanguage } from './locale'
import { bindParagraph, paragraphMarkup } from './paragraph-ui'
import { clearParagraphAndMarks } from './paragraph'
import { sizeOptions, sizeMarkup, bindSize, renderSize } from './font-size'
import { helpMarkup, bindHelp } from './help'
import { saveMarkup } from './save'
import { fontOptions } from './fonts'
import { element } from './element'
import { setupFontPicker, syncFontPicker, setupCompactInfo } from './controls'
import { workspaceMarkup } from './workspace'
import { paletteMarkup, bindPalettes, showColor } from './palette'
import { historyMarkup, bindHistory } from './update-history'
import { pdfImportMarkup } from './pdf-import'

export function mount(root: HTMLElement) {
  // У шаблоні тільки статичні рядки локалізації, не користувацький вміст.
  root.innerHTML = `
    <header>
      <div class="top"><strong>${pl.title}</strong><div class="version-tools"><select id="uiLanguage" aria-label="${pl.language}" title="${pl.language}"><option value="pl" lang="pl">PL</option><option value="uk" lang="uk">UA</option></select><button id="historyOpen" type="button" class="version" aria-haspopup="dialog" aria-label="${pl.historyTitle}" title="${pl.historyTitle}">${appVersion}<span class="prototype-label"> • ${pl.prototype}</span></button><button id="systemOpen" type="button" aria-label="${pl.systemTitle}" title="${pl.systemTitle}">⚙</button></div></div>
      <div class="row file-tools"><input id="name" aria-label="${pl.name}" value="${pl.untitled}" data-auto-name="true" maxlength="100">
        <button id="new" type="button"><svg class="header-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14M5 12h14"/></svg><span class="header-label">${pl.new}</span></button>
        <button id="open" type="button" title="${pl.openHint}"><svg class="header-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7h6l2 2h10v10H3z"/></svg><span class="header-label">${pl.open}</span></button>
        <button id="save" type="button" class="primary"><svg class="header-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M5 3h12l2 2v16H5zM8 3v6h8V3M8 21v-8h8v8"/></svg><span class="header-label">${pl.save}</span></button><button id="findOpen" type="button" title="${pl.findTitle}"><svg class="header-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="10" cy="10" r="6"/><path d="m15 15 5 5"/></svg><span class="header-label">${pl.findTitle}</span></button><button id="pageOpen" type="button"><svg class="header-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h8l4 4v14H6zM14 3v5h5M9 13h6M9 17h6"/></svg><span class="header-label">${pl.pageTitle}</span></button><button id="recoveryOpen" type="button" title="${pl.recoveryTitle}"><svg class="header-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8a9 9 0 1 1 1 10M3 3v5h5M12 7v5l3 2"/></svg><span class="header-label">${pl.recoveryButton}</span></button>
        <input id="file" type="file" accept=".txt,.docx,.pdf,.md,.markdown,text/plain,text/markdown,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/pdf" hidden>
      </div>
      <button id="toolToggle" type="button" aria-expanded="false" aria-controls="formatTools">${pl.expandTools}</button><div id="formatTools" class="row toolbar" aria-label="${pl.formatting}"><div class="tool-group type-tools">
        <label>${pl.font}<select id="font" hidden>${fontOptions()}</select><button id="fontPicker" type="button" aria-haspopup="dialog" aria-label="${pl.font}" title="${pl.font}"><span id="fontPickerValue">${pl.fontDefault}</span><span aria-hidden="true">⌄</span></button></label>
        <label>${pl.size}<select id="size">${sizeOptions()}</select></label>
        <button id="bold" type="button" title="${pl.bold}" aria-label="${pl.bold}" aria-pressed="false"><b>B</b></button>
        <button id="italic" type="button" title="${pl.italic}" aria-label="${pl.italic}" aria-pressed="false"><i>I</i></button>
        <button id="underline" type="button" title="${pl.underline}" aria-label="${pl.underline}" aria-pressed="false"><u>U</u></button>
        </div><div class="tool-group color-tools">${paletteMarkup('color', pl.color, '#f2f4f7')}
        ${paletteMarkup('highlight', pl.highlight, '')}<button id="clearHighlight" type="button" title="${pl.clearHighlight}" aria-label="${pl.clearHighlight}">×</button>
        <label>${pl.alignment}<select id="align"><option value="left">${pl.left}</option><option value="center">${pl.center}</option><option value="right">${pl.right}</option><option value="justify">${pl.justify}</option></select></label>
        </div><div class="tool-group paragraph-tools"><button id="bullet" type="button" aria-pressed="false">${pl.bullet}</button>
        <button id="ordered" type="button" aria-pressed="false">${pl.ordered}</button>
        <button id="paragraphOpen" type="button">${pl.paragraphTitle}</button></div><div class="tool-group history-tools"><button id="clearFormatting" type="button">${pl.clearFormatting}</button><button id="undo" type="button">${pl.undo}</button><button id="redo" type="button">${pl.redo}</button></div>
      </div>
      <p class="warning">${pl.warning}</p>
    </header>
    <main>${workspaceMarkup()}</main>
    <footer id="infoBar" data-expanded="false"><div class="info-primary"><span id="draftSummary" data-state="unknown">${pl.infoUnknown}</span><span id="pageCount"></span><button id="infoToggle" type="button" aria-controls="infoDetails" aria-expanded="false" title="${pl.infoToggle}" aria-label="${pl.infoToggle}">⌃</button><button id="helpOpen" type="button" title="${pl.helpTitle}" aria-label="${pl.helpTitle}">?</button></div><div id="infoDetails" class="info-states"><span id="wordCount" aria-label="${pl.countHint}"></span><span id="fileState" aria-live="polite"></span><div id="status" role="status">${pl.ready}</div><span id="draftStatus" role="status"></span></div></footer>${historyMarkup()}${pdfImportMarkup()}${systemMarkup()}${saveMarkup()}${pageMarkup()}${findMarkup()}${sizeMarkup()}${helpMarkup()}${paragraphMarkup()}<dialog id="replaceDialog" aria-labelledby="replaceTitle"><h2 id="replaceTitle">${pl.replaceTitle}</h2><p>${pl.replace}</p><div class="save-actions"><button id="replaceCancel">${pl.cancel}</button><button id="replaceDiscard">${pl.discard}</button><button id="replaceSave" class="primary">${pl.save}</button></div></dialog><dialog id="recoveryDialog" aria-labelledby="recoveryTitle"><h2 id="recoveryTitle">${pl.recoveryTitle}</h2><p>${pl.recoveryHint}</p><div id="recoveryList"></div><div class="save-actions"><button id="recoveryClose">${pl.close}</button></div></dialog>`
}
export function bindFormatting(current: () => Editor) {
  setupCompactInfo()
  const toggle = element('toolToggle')
  const tools = element('formatTools')
  const refresh = () => {
    const expanded = tools.classList.contains('show-tools')
    toggle.setAttribute('aria-expanded', String(expanded))
    toggle.textContent = expanded ? pl.collapseTools : pl.expandTools
  }
  toggle.onclick = () => {
    tools.classList.toggle('show-tools')
    refresh()
  }
  new MutationObserver(refresh).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['lang'],
  })
  refresh()
  bindHelp()
  bindHistory()
  bindFind(current)
  const infoBar = element('infoBar')
  const updateFooter = () =>
    document.documentElement.style.setProperty(
      '--info-height',
      infoBar.getBoundingClientRect().height + 'px',
    )
  new ResizeObserver(updateFooter).observe(infoBar)
  updateFooter()
  let focusTicket = 0
  // Нове натискання користувача скасовує відкладене повернення фокусу.
  document.addEventListener(
    'pointerdown',
    () => {
      focusTicket++
    },
    true,
  )
  function resumeTyping(editor: Editor, control: HTMLElement) {
    const ticket = ++focusTicket
    const restore = () => {
      if (ticket !== focusTicket || editor !== current() || editor.isDestroyed) return
      const active = document.activeElement
      if (active !== control && active !== document.body && !editor.view.dom.contains(active)) return
      editor.view.focus()
      syncTyping(editor)
      renderFormatting(editor)
    }
    // Синхронно: наступна клавіша має потрапити до документа. Повторна
    // перевірка потрібна для нативних селекторів, які закриваються після change.
    restore()
    requestAnimationFrame(restore)
    window.setTimeout(restore, 80)
  }
  bindParagraph(current, resumeTyping)
  const commands: Record<string, (editor: Editor) => boolean> = {
    bold: (editor) => {
      chooseToggle(editor, 'bold', !editor.isActive('bold'))
      return editor.commands.toggleBold()
    },
    italic: (editor) => {
      chooseToggle(editor, 'italic', !editor.isActive('italic'))
      return editor.commands.toggleItalic()
    },
    underline: (editor) => {
      chooseToggle(editor, 'underline', !editor.isActive('underline'))
      return editor.commands.toggleUnderline()
    },
    bullet: (editor) => editor.commands.toggleBulletList(),
    ordered: (editor) => editor.commands.toggleOrderedList(),
    clearFormatting: (editor) => {
      clearTyping(editor)
      clearParagraphAndMarks(editor)
      return true
    },
    undo: (editor) => editor.commands.undo(),
    redo: (editor) => editor.commands.redo(),
  }
  for (const [id, command] of Object.entries(commands)) {
    const button = element<HTMLButtonElement>(id)
    button.addEventListener('mousedown', (event) => event.preventDefault())
    button.addEventListener('click', () => {
      const editor = current()
      command(editor)
      resumeTyping(editor, button)
    })
  }
  function changeStyle(key: StyleKey, value: string, control: HTMLElement) {
    const editor = current()
    // Стан ProseMirror зберігає виділення при втраті DOM-фокусу.
    // Не викликаємо setTextSelection повторно: це скидало storedMarks.
    chooseStyle(editor, key, value)
    switch (key) {
      case 'fontFamily':
        value ? editor.commands.setFontFamily(value) : editor.commands.unsetFontFamily()
        break
      case 'fontSize':
        value ? editor.commands.setFontSize(value) : editor.commands.unsetFontSize()
        break
      case 'color':
        value ? editor.commands.setColor(value) : editor.commands.unsetColor()
        break
      case 'backgroundColor':
        value ? editor.commands.setBackgroundColor(value) : editor.commands.unsetBackgroundColor()
        break
    }
    syncTyping(editor)
    resumeTyping(editor, control)
  }
  const font = element<HTMLSelectElement>('font')
  font.onchange = () => changeStyle('fontFamily', font.value, font)
  setupFontPicker(font, current, (value, trigger) => changeStyle('fontFamily', value, trigger))
  const size = element<HTMLSelectElement>('size')
  bindSize(
    size,
    () => chosenStyle(current(), 'fontSize'),
    (value, control) => changeStyle('fontSize', value, control),
  )
  bindPalettes((id, value, control) =>
    changeStyle(id === 'color' ? 'color' : 'backgroundColor', value, control),
  )
  const clear = element<HTMLButtonElement>('clearHighlight')
  clear.addEventListener('mousedown', (event) => event.preventDefault())
  clear.onclick = () => changeStyle('backgroundColor', '', clear)
  const align = element<HTMLSelectElement>('align')
  align.onchange = () => {
    const editor = current()
    editor.commands.setTextAlign(align.value)
    resumeTyping(editor, align)
  }
}
export function renderFormatting(editor: Editor) {
  syncFontPicker(editor)
  for (const mark of ['bold', 'italic', 'underline'] as const) {
    element<HTMLButtonElement>(mark).setAttribute(
      'aria-pressed',
      String(editor.state.selection.empty ? chosenToggle(editor, mark) : editor.isActive(mark)),
    )
  }
  for (const [id, mark] of Object.entries({ bullet: 'bulletList', ordered: 'orderedList' })) {
    element<HTMLButtonElement>(id).setAttribute('aria-pressed', String(editor.isActive(mark)))
  }
  element<HTMLButtonElement>('undo').disabled = !editor.can().undo()
  element<HTMLButtonElement>('redo').disabled = !editor.can().redo()
  if (document.activeElement?.id !== 'font')
    element<HTMLSelectElement>('font').value = chosenStyle(editor, 'fontFamily')
  if (document.activeElement?.id !== 'size' && document.activeElement?.id !== 'customSize')
    renderSize(element<HTMLSelectElement>('size'), chosenStyle(editor, 'fontSize'))
  showColor('color', chosenStyle(editor, 'color') || '#f2f4f7')
  showColor('highlight', chosenStyle(editor, 'backgroundColor') || '')
  if (document.activeElement?.id !== 'align')
    element<HTMLSelectElement>('align').value = editor.getAttributes('paragraph').textAlign || 'left'
}

const countCache = new WeakMap<Editor, { doc: Editor['state']['doc']; label: string }>()
export function renderCount(editor: Editor) {
  const target = document.getElementById('wordCount')
  if (!target) return
  let value = countCache.get(editor)
  if (value?.doc !== editor.state.doc) {
    const text = editor.getText({ blockSeparator: '\n' })
    let words = 0,
      characters = text.length
    const pattern = /[\p{L}\p{N}\p{M}]+(?:[-’'][\p{L}\p{N}\p{M}]+)*/gu
    while (pattern.exec(text)) words++
    // Unicode code points без масиву всіх символів.
    for (let i = 0; i < text.length; i++) {
      const c = text.charCodeAt(i)
      if (c >= 0xd800 && c <= 0xdbff && i + 1 < text.length) {
        const next = text.charCodeAt(i + 1)
        if (next >= 0xdc00 && next <= 0xdfff) {
          characters--
          i++
        }
      }
    }
    value = {
      doc: editor.state.doc,
      label: pl.words + ': ' + words + ' · ' + pl.characters + ': ' + characters,
    }
    countCache.set(editor, value)
  }
  if (target.textContent !== value.label) target.textContent = value.label
}
function findMarkup() {
  return `<dialog id="findDialog" aria-labelledby="findTitle"><h2 id="findTitle">${pl.findTitle}</h2><label class="save-field">${pl.findText}<input id="findText" maxlength="200" autocomplete="off"></label><label class="check-line"><input id="findCase" type="checkbox">${pl.findCase}</label><p id="findResult" role="status"></p><div class="save-actions find-actions"><button type="button" id="findPrev">${pl.findPrev}</button><button type="button" id="findNext">${pl.findNext}</button></div><details id="findReplace"><summary>${pl.replaceText}</summary><label class="save-field">${pl.replaceWith}<input id="replaceText" maxlength="200" autocomplete="off"></label><div class="save-actions find-actions"><button type="button" id="replaceOne">${pl.replaceText}</button><button type="button" id="replaceAll">${pl.replaceAll}</button></div></details><div class="save-actions"><button type="button" id="findClose">${pl.close}</button></div></dialog>`
}
function bindFind(current: () => Editor) {
  const d = element<HTMLDialogElement>('findDialog'),
    q = element<HTMLInputElement>('findText'),
    c = element<HTMLInputElement>('findCase'),
    r = element<HTMLInputElement>('replaceText'),
    details = element<HTMLDetailsElement>('findReplace')
  let editor: Editor | undefined,
    index = 0,
    result: ReturnType<typeof findMatches> = { matches: [], truncated: false }
  const next = element<HTMLButtonElement>('findNext'),
    prev = element<HTMLButtonElement>('findPrev'),
    one = element<HTMLButtonElement>('replaceOne'),
    all = element<HTMLButtonElement>('replaceAll')
  function render() {
    const n = result.matches.length
    element('findResult').textContent = q.value
      ? n
        ? index + 1 + ' / ' + n + (result.truncated ? '+ · ' + pl.findLimit : '')
        : pl.findNone
      : pl.findHint
    next.disabled = prev.disabled = one.disabled = !n
    all.disabled = !n || result.truncated
    if (editor && !editor.isDestroyed) showMatch(editor, result.matches[index] || null)
  }
  function scan(after?: number) {
    if (!editor || editor.isDestroyed) return
    result = findMatches(editor, q.value, c.checked)
    index =
      after === undefined
        ? 0
        : Math.max(
            0,
            result.matches.findIndex((m) => m.from >= after),
          )
    render()
  }
  function open(replace = false) {
    if (d.open) {
      if (replace) details.open = true
      q.focus()
      return
    }
    editor = current()
    q.value = editor.state.selection.empty
      ? ''
      : editor.state.doc
          .textBetween(editor.state.selection.from, editor.state.selection.to, ' ')
          .slice(0, 200)
    r.value = ''
    details.open = replace
    d.showModal()
    scan()
    q.focus()
    q.select()
  }
  element('findOpen').onclick = () => open()
  q.oninput = () => scan()
  c.onchange = () => scan()
  next.onclick = () => {
    index = (index + 1) % result.matches.length
    render()
  }
  prev.onclick = () => {
    index = (index + result.matches.length - 1) % result.matches.length
    render()
  }
  q.onkeydown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      ;(e.shiftKey ? prev : next).click()
    }
  }
  one.onclick = () => {
    const m = result.matches[index]
    if (!m || !editor) return
    replaceMatches(editor, [m], r.value)
    scan(m.from + r.value.length)
  }
  all.onclick = () => {
    if (!editor || result.truncated || !result.matches.length) return
    if (!window.confirm(pl.replaceConfirm + ' ' + result.matches.length + '?')) return
    replaceMatches(editor, result.matches, r.value)
    scan()
  }
  element('findClose').onclick = () => d.close()
  d.addEventListener('close', () => {
    if (editor && !editor.isDestroyed) {
      showMatch(editor, null)
      editor.view.focus()
    }
    editor = undefined
  })
  document.addEventListener('keydown', (e) => {
    if (
      (e.ctrlKey || e.metaKey) &&
      !e.altKey &&
      ['f', 'h'].includes(e.key.toLowerCase()) &&
      (!document.querySelector('dialog[open]') || d.open)
    ) {
      e.preventDefault()
      open(e.key.toLowerCase() === 'h')
    }
  })
}

export type SystemView = {
  summary: string
  modules: readonly [string, string][]
  metrics: readonly [string, string][]
  events: readonly string[]
}
function systemMarkup() {
  return `<dialog id="systemDialog" aria-labelledby="systemTitle"><h2 id="systemTitle">${pl.systemTitle}</h2><p class="paragraph-note">${pl.systemNote}</p><p id="systemSummary" role="status"></p><h3>${pl.systemModules}</h3><dl id="systemModules"></dl><h3>${pl.systemPerformance}</h3><dl id="systemMetrics"></dl><details><summary>${pl.systemJournal}</summary><p class="paragraph-note">${pl.systemJournalNote}</p><ol id="systemEvents"></ol><button id="systemClear" type="button">${pl.systemClear}</button></details><p id="systemCheck" role="status"></p><div class="save-actions system-actions"><button type="button" id="systemRefresh">${pl.systemRefresh}</button><button type="button" id="systemRun">${pl.systemRun}</button><button type="button" id="systemClose">${pl.close}</button></div></dialog>`
}
export function bindSystemCenter(read: () => SystemView, check: () => Promise<string>, clear: () => void) {
  const d = element<HTMLDialogElement>('systemDialog'),
    run = element<HTMLButtonElement>('systemRun'),
    status = element('systemCheck')
  let generation = 0
  function rows(id: string, values: readonly [string, string][]) {
    const list = element(id),
      fragment = document.createDocumentFragment()
    for (const [name, value] of values) {
      const term = document.createElement('dt'),
        desc = document.createElement('dd')
      term.textContent = name
      desc.textContent = value
      fragment.append(term, desc)
    }
    list.replaceChildren(fragment)
  }
  function render() {
    if (!d.open) return
    const view = read()
    element('systemSummary').textContent = view.summary
    rows('systemModules', view.modules)
    rows('systemMetrics', view.metrics)
    const list = element('systemEvents'),
      fragment = document.createDocumentFragment()
    for (const event of view.events.length ? view.events : [pl.systemNoEvents]) {
      const li = document.createElement('li')
      li.textContent = event
      fragment.append(li)
    }
    list.replaceChildren(fragment)
  }
  element('systemOpen').onclick = () => {
    generation++
    run.disabled = false
    status.textContent = ''
    d.showModal()
    render()
  }
  element('systemRefresh').onclick = render
  element('systemClear').onclick = () => {
    clear()
    render()
  }
  element('systemClose').onclick = () => d.close()
  d.addEventListener('close', () => {
    generation++
    run.disabled = false
  })
  run.onclick = async () => {
    if (run.disabled) return
    const ticket = ++generation
    run.disabled = true
    status.textContent = pl.systemChecking
    try {
      const result = await check()
      if (d.open && ticket === generation) {
        status.textContent = result
        render()
      }
    } catch {
      if (d.open && ticket === generation) {
        status.textContent = pl.systemCheckFailed
        render()
      }
    } finally {
      if (ticket === generation) {
        run.disabled = false
      }
    }
  }
}

// Змінюємо лише інтерфейс. Вузли документа, введені назви, виділення та undo лишаються у редакторі.
export function bindLanguage(getEditor: () => Editor, sync: () => void) {
  const select = element<HTMLSelectElement>('uiLanguage')
  select.value = language
  select.onchange = () => {
    if (select.value !== 'pl' && select.value !== 'uk') return
    const editor = getEditor(),
      name = element<HTMLInputElement>('name')
    const auto = name.dataset.autoName === 'true' && name.value === pl.untitled
    switchLanguage(select.value, element('app'))
    if (auto) name.value = pl.untitled
    editor.view.dom.setAttribute('aria-label', pl.document)
    editor.view.dom.lang = language
    element('app').querySelector('.prototype-label')!.textContent = ' • ' + pl.prototype
    countCache.delete(editor)
    renderCount(editor)
    renderFormatting(editor)
    sync()
  }
}
