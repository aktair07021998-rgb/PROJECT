import type { Editor, JSONContent } from '@tiptap/core'

// Прототип експортує лише звичайний текст. Форматування TXT не зберігає.
export function plainDocument(text: string): JSONContent {
  return { type: 'doc', content: text.replace(/\r\n?/g, '\n').split('\n').map(line => ({
    type: 'paragraph',
    ...(line ? { content: [{ type: 'text', text: line }] } : {}),
  })) }
}
export function downloadText(editor: Editor, title: string) {
  const name = title.trim().replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').slice(0, 100) || 'Dokument'
  const url = URL.createObjectURL(new Blob([editor.getText({ blockSeparator: '\n' })], { type: 'text/plain;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = name + '.txt'
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
