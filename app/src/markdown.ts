import { marked } from 'marked'
import type { JSONContent } from '@tiptap/core'
import { plainDocument } from './document'
type Token = { type: string; raw?: string; text?: string; tokens?: Token[]; items?: Token[]; ordered?: boolean; start?: number | string; depth?: number; task?: boolean }
type Mark = NonNullable<JSONContent['marks']>[number]
const headingSizes = [24, 20, 18, 16, 15, 14]

// Лише токени та JSON. HTML, посилання, зображення і код не виконуються.
export function importMarkdown(source: string): { content: JSONContent; limited: boolean } {
  let limited = false, count = 0
  const visit = (depth: number) => {
    if (++count > 30000 || depth > 30) throw Error('markdown limit')
  }
  const text = (value: string, marks: Mark[] = []): JSONContent[] =>
    value ? [{ type: 'text', text: value, ...(marks.length ? { marks } : {}) }] : []
  const literal = (t: Token) => t.raw ?? t.text ?? ''
  const addMark = (marks: Mark[], mark: Mark) => marks.some(m => m.type === mark.type) ? marks : [...marks, mark]
  function inline(tokens: Token[], marks: Mark[] = [], depth = 0): JSONContent[] {
    return tokens.flatMap(t => {
      visit(depth)
      if (t.type === 'strong' || t.type === 'em') {
        return inline(t.tokens ?? [], addMark(marks, { type: t.type === 'strong' ? 'bold' : 'italic' }), depth + 1)
      }
      if (t.type === 'br') return [{ type: 'hardBreak' }]
      if (t.type === 'text' || t.type === 'escape') {
        return t.tokens?.length ? inline(t.tokens, marks, depth + 1) : text(t.text ?? literal(t), marks)
      }
      limited = true
      return text(literal(t), marks)
    })
  }
  const para = (nodes: JSONContent[]): JSONContent => ({ type: 'paragraph', ...(nodes.length ? { content: nodes } : {}) })
  function blocks(tokens: Token[], depth = 0): JSONContent[] {
    return tokens.flatMap(t => {
      visit(depth)
      if (t.type === 'space') return []
      if (t.type === 'paragraph' || t.type === 'text') return [para(t.tokens ? inline(t.tokens) : text(t.text ?? literal(t)))]
      if (t.type === 'heading') {
        const size = headingSizes[Math.max(0, Math.min(5, (t.depth ?? 1) - 1))]
        return [para(inline(t.tokens ?? [{ type: 'text', text: t.text }], [{ type: 'bold' }, { type: 'textStyle', attrs: { fontSize: size + 'pt' } }]))]
      }
      if (t.type === 'list' && t.items?.length) {
        const items = t.items.map(item => {
          visit(depth + 1)
          let children = blocks(item.tokens ?? [], depth + 1)
          if (children[0]?.type !== 'paragraph') children = [para([]), ...children]
          if (item.task) { limited = true; children = plainDocument(literal(item).trimEnd()).content ?? [para([])] }
          return { type: 'listItem', content: children }
        })
        return [{ type: t.ordered ? 'orderedList' : 'bulletList', ...(t.ordered ? { attrs: { start: Number(t.start) || 1 } } : {}), content: items }]
      }
      limited = true
      return plainDocument(literal(t).trimEnd()).content ?? []
    })
  }
  const normalized = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  const tokens = marked.lexer(normalized, { gfm: true })
  // Lexer вилучає reference definitions; у такому разі зберігаємо весь текст буквально.
  if (Object.keys(tokens.links).length || tokens.map(t => t.raw).join('') !== normalized)
    return { content: plainDocument(normalized), limited: true }
  const nodes = blocks(tokens as unknown as Token[])
  return { content: { type: 'doc', content: nodes.length ? nodes : [para([])] }, limited }
}
function escapeText(value: string) {
  return value.replace(/[\\\x60*_{}\[\]<>#+.!|~-]/g, '\\$&')
}
export function exportMarkdown(doc: JSONContent): string {
  function inline(nodes: JSONContent[] = [], heading = false): string {
    return nodes.map(n => {
      if (n.type === 'hardBreak') return '  \n'
      const value = n.text ?? ''
      if (!value) return ''
      const lead = value.match(/^\s*/)?.[0] ?? '', tail = value.slice(lead.length).match(/\s*$/)?.[0] ?? ''
      let core = escapeText(value.slice(lead.length, value.length - tail.length))
      if (core && n.marks?.some(m => m.type === 'italic')) core = '*' + core + '*'
      if (core && !heading && n.marks?.some(m => m.type === 'bold')) core = '**' + core + '**'
      return lead + core + tail
    }).join('')
  }
  function block(n: JSONContent, depth = 0): string {
    if (depth > 30) throw Error('markdown limit')
    if (n.type === 'bulletList' || n.type === 'orderedList') {
      return (n.content ?? []).map((item, i) => {
        const prefix = n.type === 'orderedList' ? (Number(n.attrs?.start ?? 1) + i) + '. ' : '- '
        const lines = (item.content ?? []).map(c => block(c, depth + 1)).join('\n').split('\n')
        return prefix + (lines.shift() ?? '') + lines.map(l => '\n' + ' '.repeat(prefix.length) + l).join('')
      }).join('\n')
    }
    const nodes = n.content ?? []
    const size = nodes[0]?.marks?.find(m => m.type === 'textStyle')?.attrs?.fontSize
    const level = typeof size === 'string' ? headingSizes.indexOf(parseFloat(size)) + 1 : 0
    const heading = level > 0 && nodes.length > 0 && nodes.every(c => c.marks?.some(m => m.type === 'bold') && c.marks?.some(m => m.type === 'textStyle' && m.attrs?.fontSize === size))
    return (heading ? '#'.repeat(level) + ' ' : '') + inline(nodes, heading)
  }
  return (doc.content ?? []).map(n => block(n)).join('\n\n') + '\n'
}
