import { version as appVersion } from '../package.json'
import type { Editor } from '@tiptap/core'
import { chooseStyle, chooseToggle, clearTyping, chosenStyle, chosenToggle, syncTyping, type StyleKey } from './typing'
import { pl } from './locale'
import { bindParagraph, paragraphMarkup } from './paragraph-ui'
import { clearParagraphAndMarks } from './paragraph'
import { sizeOptions, sizeMarkup, bindSize, renderSize } from './font-size'
import { helpMarkup, bindHelp } from './help'
import { saveMarkup } from './save'
import { fontOptions } from './fonts'
import { workspaceMarkup, bindWorkspace } from './workspace'
import { paletteMarkup, bindPalettes, showColor } from './palette'

export function mount(root: HTMLElement) {
  // У шаблоні тільки статичні рядки локалізації, не користувацький вміст.
  root.innerHTML = `
    <header>
      <div class="top"><strong>${pl.title}</strong><span class="version">${appVersion} • PROTOTYP</span></div>
      <div class="row"><input id="name" aria-label="${pl.name}" value="${pl.untitled}" maxlength="100">
        <button id="new" type="button">${pl.new}</button>
        <button id="open" type="button" title="${pl.openHint}">${pl.open}</button>
        <button id="save" type="button" class="primary">${pl.save}</button><button id="recoveryOpen" type="button" title="${pl.recoveryTitle}">${pl.recoveryButton}</button>
        <input id="file" type="file" accept=".txt,.docx,text/plain,application/vnd.openxmlformats-officedocument.wordprocessingml.document" hidden>
      </div>
      <div class="row toolbar" aria-label="Formatowanie">
        <label>${pl.font}<select id="font">${fontOptions()}</select></label>
        <label>${pl.size}<select id="size">${sizeOptions()}</select></label>
        <button id="bold" type="button" title="${pl.bold}" aria-label="${pl.bold}" aria-pressed="false"><b>B</b></button>
        <button id="italic" type="button" title="${pl.italic}" aria-label="${pl.italic}" aria-pressed="false"><i>I</i></button>
        <button id="underline" type="button" title="${pl.underline}" aria-label="${pl.underline}" aria-pressed="false"><u>U</u></button>
        ${paletteMarkup("color", pl.color, "#f2f4f7")}
        ${paletteMarkup("highlight", pl.highlight, "")}<button id="clearHighlight" type="button" title="${pl.clearHighlight}" aria-label="${pl.clearHighlight}">×</button>
        <label>${pl.alignment}<select id="align"><option value="left">${pl.left}</option><option value="center">${pl.center}</option><option value="right">${pl.right}</option><option value="justify">${pl.justify}</option></select></label>
        <button id="bullet" type="button" aria-pressed="false">${pl.bullet}</button>
        <button id="ordered" type="button" aria-pressed="false">${pl.ordered}</button>
        <button id="paragraphOpen" type="button">${pl.paragraphTitle}</button><button id="clearFormatting" type="button">${pl.clearFormatting}</button><button id="undo" type="button">${pl.undo}</button><button id="redo" type="button">${pl.redo}</button>
      </div>
      <p class="warning">${pl.warning}</p>
    </header>
    <main>${workspaceMarkup()}</main>
    <footer id="infoBar"><div id="status" role="status">${pl.ready}</div><div class="info-states"><span id="fileState" aria-live="polite"></span><span id="draftStatus" role="status"></span><button id="helpOpen" type="button" title="${pl.helpTitle}" aria-label="${pl.helpTitle}">?</button></div></footer>${saveMarkup()}${sizeMarkup()}${helpMarkup()}${paragraphMarkup()}<dialog id="replaceDialog" aria-labelledby="replaceTitle"><h2 id="replaceTitle">${pl.replaceTitle}</h2><p>${pl.replace}</p><div class="save-actions"><button id="replaceCancel">${pl.cancel}</button><button id="replaceDiscard">${pl.discard}</button><button id="replaceSave" class="primary">${pl.save}</button></div></dialog><dialog id="recoveryDialog" aria-labelledby="recoveryTitle"><h2 id="recoveryTitle">${pl.recoveryTitle}</h2><p>${pl.recoveryHint}</p><div id="recoveryList"></div><div class="save-actions"><button id="recoveryClose">${pl.close}</button></div></dialog>`
}
export function element<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id)
  if (!node) throw new Error('Missing element: ' + id)
  return node as T
}
export function bindFormatting(current: () => Editor) {
  bindWorkspace()
  bindHelp()
  const infoBar=element('infoBar')
  const updateFooter=()=>document.documentElement.style.setProperty('--info-height',infoBar.getBoundingClientRect().height+'px')
  new ResizeObserver(updateFooter).observe(infoBar)
  updateFooter()
  let focusTicket = 0
  // Нове натискання користувача скасовує відкладене повернення фокусу.
  document.addEventListener('pointerdown', () => { focusTicket++ }, true)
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
  bindParagraph(current,resumeTyping)
  const commands: Record<string, (editor: Editor) => boolean> = {
    bold: editor => { chooseToggle(editor, 'bold', !editor.isActive('bold')); return editor.commands.toggleBold() },
    italic: editor => { chooseToggle(editor, 'italic', !editor.isActive('italic')); return editor.commands.toggleItalic() },
    underline: editor => { chooseToggle(editor, 'underline', !editor.isActive('underline')); return editor.commands.toggleUnderline() },
    bullet: editor => editor.commands.toggleBulletList(),
    ordered: editor => editor.commands.toggleOrderedList(),
    clearFormatting: editor => { clearTyping(editor); clearParagraphAndMarks(editor); return true },
    undo: editor => editor.commands.undo(),
    redo: editor => editor.commands.redo(),
  }
  for (const [id, command] of Object.entries(commands)) {
    const button = element<HTMLButtonElement>(id)
    button.addEventListener('mousedown', event => event.preventDefault())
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
      case 'fontFamily': value ? editor.commands.setFontFamily(value) : editor.commands.unsetFontFamily(); break
      case 'fontSize': value ? editor.commands.setFontSize(value) : editor.commands.unsetFontSize(); break
      case 'color': value ? editor.commands.setColor(value) : editor.commands.unsetColor(); break
      case 'backgroundColor': value ? editor.commands.setBackgroundColor(value) : editor.commands.unsetBackgroundColor(); break
    }
    syncTyping(editor)
    resumeTyping(editor, control)
  }
  const font = element<HTMLSelectElement>('font')
  font.onchange = () => changeStyle('fontFamily', font.value, font)
  const size = element<HTMLSelectElement>('size')
  bindSize(size, () => chosenStyle(current(), 'fontSize'), (value,control) => changeStyle('fontSize', value, control))
  bindPalettes((id, value, control) => changeStyle(id === 'color' ? 'color' : 'backgroundColor', value, control))
  const clear = element<HTMLButtonElement>('clearHighlight')
  clear.addEventListener('mousedown', event => event.preventDefault())
  clear.onclick = () => changeStyle('backgroundColor', '', clear)
  const align = element<HTMLSelectElement>('align')
  align.onchange = () => {
    const editor = current()
    editor.commands.setTextAlign(align.value)
    resumeTyping(editor, align)
  }
}
export function renderFormatting(editor: Editor) {
  for (const mark of ['bold', 'italic', 'underline'] as const) {
    element<HTMLButtonElement>(mark).setAttribute('aria-pressed', String(editor.state.selection.empty ? chosenToggle(editor, mark) : editor.isActive(mark)))
  }
  for (const [id, mark] of Object.entries({ bullet: 'bulletList', ordered: 'orderedList' })) {
    element<HTMLButtonElement>(id).setAttribute('aria-pressed', String(editor.isActive(mark)))
  }
  element<HTMLButtonElement>('undo').disabled = !editor.can().undo()
  element<HTMLButtonElement>('redo').disabled = !editor.can().redo()
  if (document.activeElement?.id !== 'font') element<HTMLSelectElement>('font').value = chosenStyle(editor, 'fontFamily')
  if (document.activeElement?.id !== 'size' && document.activeElement?.id !== 'customSize') renderSize(element<HTMLSelectElement>('size'), chosenStyle(editor, 'fontSize'))
  showColor('color', chosenStyle(editor, 'color') || '#f2f4f7')
  showColor('highlight', chosenStyle(editor, 'backgroundColor') || '')
  if (document.activeElement?.id !== 'align') element<HTMLSelectElement>('align').value = editor.getAttributes('paragraph').textAlign || 'left'
}
