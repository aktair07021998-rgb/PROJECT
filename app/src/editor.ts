import { Editor, type JSONContent } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import { TextStyleKit } from '@tiptap/extension-text-style'
import TextAlign from '@tiptap/extension-text-align'
import { PersistentTyping } from './typing'
import { pl } from './locale'
import { ParagraphFormatting } from './paragraph'

// Один редакторний стан; таблиці та зображення не підключаються.
export function createEditor(element: HTMLElement, onChange: () => void, onState: () => void, initialContent: JSONContent = { type: 'doc', content: [{ type: 'paragraph' }] }) {
  return new Editor({
    element,
    extensions: [
      StarterKit.configure({ link: false, code: false, codeBlock: false, blockquote: false, horizontalRule: false, heading: false, strike: false }),
      TextStyleKit,
      PersistentTyping,
      ParagraphFormatting,
      TextAlign.configure({ types: ['paragraph'] }),
    ],
    content: initialContent,
    editorProps: { attributes: { role: 'textbox', 'aria-label': pl.document, 'aria-multiline': 'true', spellcheck: 'true', lang: 'pl' } },
    onUpdate: onChange,
    onSelectionUpdate: onState,
    onTransaction: onState,
  })
}
