import type { Editor } from '@tiptap/core'
import { createEditor } from './editor'
import { plainDocument, downloadText } from './document'
import { mount, element, bindFormatting, renderFormatting, attachTypingStyle } from './interface'
import { pl } from './locale'

// Лише композиція першого прототипу. Storage Core ще не реалізовано.
export function start() {
  const root = element('app')
  try {
    mount(root)
    const name = element<HTMLInputElement>('name')
    const status = element('status')
    const file = element<HTMLInputElement>('file')
    let dirty = false
    let generation = 0
    let editor: Editor | undefined
    const changed = () => { dirty = true; generation++; status.textContent = pl.unsaved }
    editor = createEditor(element('editor'), changed, () => { if (editor) renderFormatting(editor) })
    let active = editor
    attachTypingStyle(active)
    bindFormatting(() => active)
    renderFormatting(active)
    name.addEventListener('input', changed)
    const canReplace = () => !dirty || window.confirm(pl.replace)
    const replace = (text: string, title: string) => {
      // Новий екземпляр не переносить історію дій зі старого документа.
      active.destroy()
      editor = undefined
      active = createEditor(element('editor'), changed, () => { if (editor) renderFormatting(editor) }, plainDocument(text))
      editor = active
      attachTypingStyle(active)
      name.value = title
      dirty = true
      generation++
      status.textContent = dirty ? pl.unsaved : pl.ready
      renderFormatting(active)
      active.commands.focus()
    }
    element<HTMLButtonElement>('new').onclick = () => {
      if (canReplace()) replace('', pl.untitled)
    }
    element<HTMLButtonElement>('open').onclick = () => file.click()
    file.onchange = async () => {
      const selected = file.files?.[0]
      file.value = ''
      if (!selected) return
      if (!/\.txt$/i.test(selected.name)) { status.textContent = pl.openError; return }
      if (selected.size > 1024 * 1024) { status.textContent = pl.tooLarge; return }
      const before = generation
      try {
        const text = await selected.text()
        if (generation !== before || !canReplace()) return
        replace(text, selected.name.replace(/\.txt$/i, '').slice(0, 100))
      } catch { status.textContent = pl.openError }
    }
    element<HTMLButtonElement>('save').onclick = () => {
      if (!window.confirm(pl.exportWarning)) return
      downloadText(active, name.value)
      status.textContent = pl.exported
    }
    window.addEventListener('beforeunload', event => {
      if (dirty) { event.preventDefault(); event.returnValue = '' }
    })
  } catch {
    root.textContent = pl.startupError
  }
}
