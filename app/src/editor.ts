import { ScreenTextStyle } from './reading'
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { closeHistory } from '@tiptap/pm/history'
import { Editor, Extension, type JSONContent } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import { TextStyleKit } from '@tiptap/extension-text-style'
import TextAlign from '@tiptap/extension-text-align'
import { PersistentTyping } from './typing'
import { pl, language } from './locale'
import { ParagraphFormatting } from './paragraph'

// Один редакторний стан; таблиці та зображення не підключаються.
export function createEditor(
  element: HTMLElement,
  onChange: () => void,
  onState: () => void,
  initialContent: JSONContent = { type: 'doc', content: [{ type: 'paragraph' }] },
) {
  return new Editor({
    element,
    extensions: [
      StarterKit.configure({
        link: false,
        code: false,
        codeBlock: false,
        blockquote: false,
        horizontalRule: false,
        heading: false,
        strike: false,
      }),
      TextStyleKit.configure({ textStyle: false }),
      ScreenTextStyle,
      PersistentTyping,
      FindHighlight,
      ParagraphFormatting,
      PageLayoutExtension,
      TextAlign.configure({ types: ['paragraph'] }),
    ],
    content: initialContent,
    editorProps: {
      attributes: {
        role: 'textbox',
        'aria-label': pl.document,
        'aria-multiline': 'true',
        spellcheck: 'true',
        lang: language,
      },
    },
    onUpdate: onChange,
    onTransaction: onState,
  })
}

export type Match = { from: number; to: number }
const findKey = new PluginKey<DecorationSet>('documentFind')
const FindHighlight = Extension.create({
  name: 'documentFind',
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: findKey,
        state: {
          init: () => DecorationSet.empty,
          apply(tr, old) {
            const match = tr.getMeta(findKey) as Match | null | undefined
            if (match !== undefined)
              return match
                ? DecorationSet.create(tr.doc, [
                    Decoration.inline(match.from, match.to, { class: 'find-current' }),
                  ])
                : DecorationSet.empty
            return tr.docChanged ? DecorationSet.empty : old
          },
        },
        props: {
          decorations(state) {
            return findKey.getState(state)
          },
        },
      }),
    ]
  },
})
// Пошук лише буквального тексту в межах абзацу, включно з межами форматування.
export function findMatches(editor: Editor, query: string, matchCase: boolean) {
  const matches: Match[] = []
  if (!query || query.length > 200) return { matches, truncated: false }
  const escaped = Array.from(query, (c) => ('^$\\.*+?()[]{}|'.includes(c) ? '\\' + c : c)).join('')
  const re = new RegExp(escaped, matchCase ? 'gu' : 'giu')
  let truncated = false
  editor.state.doc.descendants((node, pos) => {
    if (truncated) return false
    if (!node.isTextblock) return true
    let text = '',
      start = pos + 1
    const scan = () => {
      re.lastIndex = 0
      for (const m of text.matchAll(re)) {
        if (matches.length >= 10000) {
          truncated = true
          break
        }
        matches.push({ from: start + m.index!, to: start + m.index! + m[0].length })
      }
      text = ''
    }
    node.forEach((child, offset) => {
      if (truncated) return
      if (child.isText) {
        if (!text) start = pos + 1 + offset
        text += child.text || ''
      } else scan()
    })
    scan()
    return false
  })
  return { matches, truncated }
}
export function showMatch(editor: Editor, match: Match | null) {
  let tr = editor.state.tr.setMeta(findKey, match).setMeta('addToHistory', false)
  if (match) tr = tr.setSelection(TextSelection.create(tr.doc, match.from, match.to)).scrollIntoView()
  editor.view.dispatch(tr)
}
export function replaceMatches(editor: Editor, matches: Match[], value: string) {
  if (!matches.length) return
  let tr = editor.state.tr
  // Позиції обробляються справа наліво; стиль першого символу збігу збережено.
  for (const m of [...matches].reverse()) {
    const marks = editor.state.doc.nodeAt(m.from)?.marks || []
    tr = value ? tr.replaceWith(m.from, m.to, editor.schema.text(value, marks)) : tr.delete(m.from, m.to)
  }
  tr.setMeta(findKey, null)
  editor.view.dispatch(closeHistory(tr))
}

// Розриви аркушів існують тільки в поданні. Вони не потрапляють у модель і файл.
export const pageDecorationKey = new PluginKey<DecorationSet>('pageLayoutCore')
const PageLayoutExtension = Extension.create({
  name: 'pageLayoutCore',
  addProseMirrorPlugins() {
    return [
      new Plugin<DecorationSet>({
        key: pageDecorationKey,
        state: {
          init: () => DecorationSet.empty,
          apply(tr, old) {
            return tr.getMeta(pageDecorationKey) ?? (tr.docChanged ? old.map(tr.mapping, tr.doc) : old)
          },
        },
        props: {
          decorations(state) {
            return pageDecorationKey.getState(state)
          },
        },
      }),
    ]
  },
})
