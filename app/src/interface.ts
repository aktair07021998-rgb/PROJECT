import type { Editor } from '@tiptap/core'
import { pl } from './locale'

export function mount(root: HTMLElement) {
  // У шаблоні тільки статичні рядки локалізації, не користувацький вміст.
  root.innerHTML = `
    <header>
      <div class="top"><strong>${pl.title}</strong><span class="version">0.1.0 • PROTOTYP</span></div>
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
        <label>${pl.color}<input id="color" type="color" value="#202124"></label>
        <label>${pl.highlight}<input id="highlight" type="color" value="#fff19c"></label>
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
  element<HTMLSelectElement>('font').onchange = e => {
    const value = (e.target as HTMLSelectElement).value
    if (value) current().chain().focus().setFontFamily(value).run()
    else current().chain().focus().unsetFontFamily().run()
  }
  element<HTMLSelectElement>('size').onchange = e => {
    const value = (e.target as HTMLSelectElement).value
    if (value) current().chain().focus().setFontSize(value + 'pt').run()
    else current().chain().focus().unsetFontSize().run()
  }
  element<HTMLInputElement>('color').onchange = e => { current().chain().focus().setColor((e.target as HTMLInputElement).value).run() }
  element<HTMLInputElement>('highlight').onchange = e => { current().chain().focus().setBackgroundColor((e.target as HTMLInputElement).value).run() }
  element<HTMLSelectElement>('align').onchange = e => { current().chain().focus().setTextAlign((e.target as HTMLSelectElement).value).run() }
}
export function renderFormatting(editor: Editor) {
  for (const [id, mark] of Object.entries({ bold: 'bold', italic: 'italic', underline: 'underline', bullet: 'bulletList', ordered: 'orderedList' })) {
    element<HTMLButtonElement>(id).setAttribute('aria-pressed', String(editor.isActive(mark)))
  }
  element<HTMLButtonElement>('undo').disabled = !editor.can().undo()
  element<HTMLButtonElement>('redo').disabled = !editor.can().redo()
  const attrs = editor.getAttributes('textStyle')
  element<HTMLSelectElement>('font').value = attrs.fontFamily || ''
  element<HTMLSelectElement>('size').value = typeof attrs.fontSize === 'string' && attrs.fontSize.endsWith('pt') ? attrs.fontSize.slice(0, -2) : ''
  element<HTMLSelectElement>('align').value = editor.getAttributes('paragraph').textAlign || 'left'
}
