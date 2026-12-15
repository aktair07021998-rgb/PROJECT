import { Extension, type Editor } from '@tiptap/core'
import { Mark } from '@tiptap/pm/model'
import { Plugin, TextSelection, type EditorState } from '@tiptap/pm/state'

export type StyleKey = 'fontFamily' | 'fontSize' | 'color' | 'backgroundColor'
type ToggleKey = 'bold' | 'italic' | 'underline'
type Preferences = Partial<Record<StyleKey, string>> & Partial<Record<ToggleKey, boolean>>
const choices = new WeakMap<Editor, Preferences>()
function preferences(editor: Editor): Preferences {
  let p = choices.get(editor)
  if (!p) {
    p = {}
    choices.set(editor, p)
  }
  return p
}
export function clearTyping(editor: Editor) {
  choices.set(editor, {
    fontFamily: '',
    fontSize: '',
    color: '',
    backgroundColor: '',
    bold: false,
    italic: false,
    underline: false,
  })
}
export function chooseStyle(editor: Editor, key: StyleKey, value: string) {
  preferences(editor)[key] = value
}
export function chooseToggle(editor: Editor, key: ToggleKey, value: boolean) {
  preferences(editor)[key] = value
}
export function chosenStyle(editor: Editor, key: StyleKey): string {
  return preferences(editor)[key] ?? (editor.getAttributes('textStyle')[key] || '')
}
export function chosenToggle(editor: Editor, key: ToggleKey): boolean {
  return preferences(editor)[key] ?? editor.isActive(key)
}

// Явний вибір є окремим станом введення; він не переписує вже створені фрагменти.
function typingTransaction(editor: Editor, state: EditorState) {
  const p = choices.get(editor)
  if (
    !p ||
    !Object.keys(p).length ||
    !(state.selection instanceof TextSelection) ||
    !state.selection.empty ||
    !state.selection.$from.parent.inlineContent
  )
    return null
  const old = state.storedMarks ?? state.selection.$from.marks()
  let marks = old
  const style = state.schema.marks.textStyle
  if (style) {
    const attrs = { ...old.find((mark) => mark.type === style)?.attrs }
    let changed = false
    for (const key of ['fontFamily', 'fontSize', 'color', 'backgroundColor'] as const) {
      if (p[key] !== undefined) {
        attrs[key] = p[key] || null
        changed = true
      }
    }
    if (changed) {
      marks = style.removeFromSet(marks)
      if (Object.values(attrs).some((v) => v != null && v !== ''))
        marks = style.create(attrs).addToSet(marks)
    }
  }
  for (const key of ['bold', 'italic', 'underline'] as const) {
    const type = state.schema.marks[key]
    if (!type || p[key] === undefined) continue
    marks = type.removeFromSet(marks)
    if (p[key]) marks = type.create().addToSet(marks)
  }
  // Записуємо storedMarks навіть коли вони збігаються з сусіднім текстом,
  // щоб курсор на межі різних стилів не успадкував випадкове оформлення.
  if (state.storedMarks && Mark.sameSet(state.storedMarks, marks)) return null
  return state.tr.setStoredMarks(marks).setMeta('addToHistory', false)
}

export function syncTyping(editor: Editor) {
  if (editor.isDestroyed || editor.view.composing) return
  const tr = typingTransaction(editor, editor.state)
  if (tr) editor.view.dispatch(tr)
}
export const PersistentTyping = Extension.create({
  name: 'persistentTyping',
  addProseMirrorPlugins() {
    const editor = this.editor
    return [
      new Plugin({
        appendTransaction: (_transactions, _old, state) => typingTransaction(editor, state),
        props: {
          handleDOMEvents: {
            beforeinput: () => {
              syncTyping(editor)
              return false
            },
            focus: () => {
              queueMicrotask(() => syncTyping(editor))
              return false
            },
            pointerup: () => {
              queueMicrotask(() => syncTyping(editor))
              return false
            },
          },
        },
      }),
    ]
  },
})
