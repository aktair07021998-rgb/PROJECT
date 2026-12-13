import { Editor } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import { TextStyleKit } from '@tiptap/extension-text-style'
import TextAlign from '@tiptap/extension-text-align'
import { pl } from './locale'

// Один редакторний стан; таблиці та зображення не підключаються.
export function createEditor(element: HTMLElement, onChange: () => void, onState: () => void) {
  return new Editor({
    element,
    extensions: [
      StarterKit.configure({ link: false, code: false, codeBlock: false, blockquote: false, horizontalRule: false, heading: false, strike: false }),
      TextStyleKit,
      TextAlign.configure({ types: ['paragraph'] }),
    ],
    content: { type: 'doc', content: [{ type: 'paragraph' }] },
    editorProps: { attributes: { role: 'textbox', 'aria-label': pl.document, 'aria-multiline': 'true', spellcheck: 'true', lang: 'pl' } },
    onUpdate: onChange,
    onSelectionUpdate: onState,
    onTransaction: onState,
  })
}
