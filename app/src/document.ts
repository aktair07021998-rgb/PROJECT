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

// Спільне правило контрасту для експорту DOCX/PDF, незалежне від рушіїв.
export function paperInk(bg?: string) {
  if (!bg) return '#202124'
  const [r,g,b] = [1,3,5].map(i=>{const s=parseInt(bg.slice(i,i+2),16)/255;return s<=0.04045?s/12.92:((s+0.055)/1.055)**2.4})
  return .2126*r+.7152*g+.0722*b > .179 ? '#000000' : '#ffffff'
}
