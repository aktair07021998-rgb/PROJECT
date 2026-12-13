import type { Editor } from '@tiptap/core'
import { pl } from './locale'

export function mount(root: HTMLElement) {
  // У шаблоні тільки статичні рядки локалізації, не користувацький вміст.
  root.innerHTML = `
    <header>
      <div class="top"><strong>${pl.title}</strong><span class="version">0.1.1 • PROTOTYP</span></div>
      <div class="row"><input id="name" aria-label="${pl.name}" value="${pl.untitled}" maxlength="100">
        <button id="new" type="button">${pl.new}</button>
        <button id="open" type="button">${pl.open}</button>
        <button id="save" type="button" class="primary">${pl.save}</button>
        <input id="file" type="file" accept=".txt,text/plain" hidden>
      </div>
      <div class="row toolbar" aria-label="Formatowanie">
        <label>${pl.font}<select id="font"><option value="">${pl.fontDefault}</option><option>Arial</option><option>Times New Roman</option><option>Georgia</option><option>Verdana</option></select></label>
        <label>${pl.size}<select id="size"><option value="">${pl.fontSizeDefault}</option><option>10</option><option>12</option><option>14</option><option>16</option><option>18</option><option>24</option><option>36</option></select></label>
        <button id="bold" type="button" title="${pl.bold}" aria-label="${pl.bold}" aria-pressed="false"><b>B</b></button>
        <button id="italic" type="button" title="${pl.italic}" aria-label="${pl.italic}" aria-pressed="false"><i>I</i></button>
        <button id="underline" type="button" title="${pl.underline}" aria-label="${pl.underline}" aria-pressed="false"><u>U</u></button>
        <label>${pl.color}<input id="color" type="color" value="#f2f4f7"></label>
        <label>${pl.highlight}<input id="highlight" type="color" value="#fff19c"></label><button id="clearHighlight" type="button" title="${pl.clearHighlight}" aria-label="${pl.clearHighlight}">×</button>
        <label>${pl.alignment}<select id="align"><option value="left">${pl.left}</option><option value="center">${pl.center}</option><option value="right">${pl.right}</option><option value="justify">${pl.justify}</option></select></label>
        <button id="bullet" type="button" aria-pressed="false">${pl.bullet}</button>
        <button id="ordered" type="button" aria-pressed="false">${pl.ordered}</button>
        <button id="undo" type="button">${pl.undo}</button><button id="redo" type="button">${pl.redo}</button>
      </div>
      <p class="warning">${pl.warning}</p>
    </header>
    <main><div id="editor" class="paper"></div></main>
    <footer id="status" role="status">${pl.ready}</footer>`
}
export function element<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id)
  if (!node) throw new Error('Missing element: ' + id)
  return node as T
}
type TypingStyle = { fontFamily: string; fontSize: string; color: string; backgroundColor: string }
const defaults: TypingStyle = { fontFamily: '', fontSize: '', color: '', backgroundColor: '' }
let typing: TypingStyle = { ...defaults }
let currentEditor: Editor | undefined
let applying = false
let savedSelection: { from: number; to: number } | undefined
const styleIds = ['font', 'size', 'color', 'highlight'] as const

// Налаштування введення залишаються активними до явної зміни або нового документа.
// Виділений текст форматується відразу. Невибраний раніше текст не змінюється.
function applyTyping(editor: Editor) {
  if (applying || !editor.state.selection.empty) return
  const type = editor.schema.marks.textStyle
  if (!type) return
  const state = editor.state
  const marks = state.storedMarks ?? state.selection.$from.marks()
  const previous = marks.find(mark => mark.type === type)
  const attrs = { ...previous?.attrs }
  for (const key of Object.keys(typing) as (keyof TypingStyle)[]) {
    attrs[key] = typing[key] || null
  }
  const next = Object.values(attrs).some(value => value != null && value !== '') ? type.create(attrs) : null
  if ((next && previous?.eq(next)) || (!next && !previous)) return
  applying = true
  try {
    let tr = state.tr.removeStoredMark(type)
    if (next) tr = tr.addStoredMark(next)
    editor.view.dispatch(tr.setMeta('addToHistory', false))
  } finally { applying = false }
}
export function attachTypingStyle(editor: Editor) {
  currentEditor = editor
  typing = { ...defaults }
  savedSelection = undefined
  // Після кліку/переміщення курсора ProseMirror скидає storedMarks.
  // Відновлюємо явно вибраний стиль після завершення транзакції.
  editor.on('selectionUpdate', () => {
    if (currentEditor === editor && !applying) queueMicrotask(() => {
      if (currentEditor === editor && !editor.isDestroyed && editor.isFocused) applyTyping(editor)
    })
  })
  editor.on('focus', () => {
    queueMicrotask(() => {
      if (currentEditor === editor && !editor.isDestroyed) applyTyping(editor)
    })
  })
}
export function bindFormatting(current: () => Editor) {
  const commands: Record<string, () => boolean> = {
    bold: () => current().chain().focus().toggleBold().run(),
    italic: () => current().chain().focus().toggleItalic().run(),
    underline: () => current().chain().focus().toggleUnderline().run(),
    bullet: () => current().chain().focus().toggleBulletList().run(),
    ordered: () => current().chain().focus().toggleOrderedList().run(),
    undo: () => current().chain().focus().undo().run(),
    redo: () => current().chain().focus().redo().run(),
  }
  for (const [id, command] of Object.entries(commands)) {
    const button = element<HTMLButtonElement>(id)
    button.addEventListener('mousedown', event => event.preventDefault())
    button.addEventListener('click', () => { command() })
  }
  function capture() {
    const { from, to } = current().state.selection
    savedSelection = { from, to }
  }
  for (const id of [...styleIds, 'align']) {
    const control = element(id)
    control.addEventListener('pointerdown', capture)
    control.addEventListener('focus', capture)
  }
  function changeStyle(key: keyof TypingStyle, value: string) {
    const editor = current()
    typing[key] = value
    const range = savedSelection ?? { from: editor.state.selection.from, to: editor.state.selection.to }
    savedSelection = undefined
    const chain = editor.chain().setTextSelection(range)
    switch (key) {
      case 'fontFamily': value ? chain.setFontFamily(value) : chain.unsetFontFamily(); break
      case 'fontSize': value ? chain.setFontSize(value) : chain.unsetFontSize(); break
      case 'color': value ? chain.setColor(value) : chain.unsetColor(); break
      case 'backgroundColor': value ? chain.setBackgroundColor(value) : chain.unsetBackgroundColor(); break
    }
    chain.focus().run()
    applyTyping(editor)
    renderFormatting(editor)
  }
  element<HTMLSelectElement>('font').onchange = e => changeStyle('fontFamily', (e.target as HTMLSelectElement).value)
  element<HTMLSelectElement>('size').onchange = e => {
    const value = (e.target as HTMLSelectElement).value
    changeStyle('fontSize', value ? value + 'pt' : '')
  }
  element<HTMLInputElement>('color').onchange = e => changeStyle('color', (e.target as HTMLInputElement).value)
  element<HTMLInputElement>('highlight').onchange = e => changeStyle('backgroundColor', (e.target as HTMLInputElement).value)
  const clear = element<HTMLButtonElement>('clearHighlight')
  clear.addEventListener('mousedown', event => { event.preventDefault(); capture() })
  clear.onclick = () => changeStyle('backgroundColor', '')
  element<HTMLSelectElement>('align').onchange = e => {
    const editor = current()
    const value = (e.target as HTMLSelectElement).value
    const range = savedSelection ?? { from: editor.state.selection.from, to: editor.state.selection.to }
    savedSelection = undefined
    editor.chain().setTextSelection(range).setTextAlign(value).focus().run()
  }
}
export function renderFormatting(editor: Editor) {
  for (const [id, mark] of Object.entries({ bold: 'bold', italic: 'italic', underline: 'underline', bullet: 'bulletList', ordered: 'orderedList' })) {
    element<HTMLButtonElement>(id).setAttribute('aria-pressed', String(editor.isActive(mark)))
  }
  element<HTMLButtonElement>('undo').disabled = !editor.can().undo()
  element<HTMLButtonElement>('redo').disabled = !editor.can().redo()
  // Панель відображає вибраний стиль введення, а не скидає його при кліку.
  if (document.activeElement?.id !== 'font') element<HTMLSelectElement>('font').value = typing.fontFamily
  if (document.activeElement?.id !== 'size') element<HTMLSelectElement>('size').value = typing.fontSize.replace(/pt$/, '')
  if (document.activeElement?.id !== 'color') element<HTMLInputElement>('color').value = typing.color || '#f2f4f7'
  if (document.activeElement?.id !== 'highlight') element<HTMLInputElement>('highlight').value = typing.backgroundColor || '#fff19c'
  if (document.activeElement?.id !== 'align') element<HTMLSelectElement>('align').value = editor.getAttributes('paragraph').textAlign || 'left'
}
