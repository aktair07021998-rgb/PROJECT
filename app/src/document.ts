import type { JSONContent } from '@tiptap/core'

// TXT містить тільки текст; форматований документ експортується окремо.
export function plainDocument(text: string): JSONContent {
  return { type: 'doc', content: text.replace(/\r\n?/g, '\n').split('\n').map(line => ({
    type: 'paragraph',
    ...(line ? { content: [{ type: 'text', text: line }] } : {}),
  })) }
}

export function safeName(title: string, extension: string) {
  const name = title.trim().replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/\.(txt|docx|pdf)$/i, '').slice(0, 100).replace(/[. ]+$/, '') || 'Dokument'
  return name + '.' + extension
}
