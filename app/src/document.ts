import type { JSONContent } from '@tiptap/core'

// TXT містить тільки текст; форматований документ експортується окремо.
export function plainDocument(text: string): JSONContent {
  return {
    type: 'doc',
    content: text
      .replace(/\r\n?/g, '\n')
      .split('\n')
      .map((line) => ({
        type: 'paragraph',
        ...(line ? { content: [{ type: 'text', text: line }] } : {}),
      })),
  }
}

// У TXT маркери і номери є частиною тексту. Відступи позначають вкладені пункти.
export function exportText(doc: JSONContent): string {
  function block(node: JSONContent): string {
    const children = node.content ?? []
    if (node.type === 'text') return node.text ?? ''
    if (node.type === 'hardBreak') return '\n'
    if (node.type === 'paragraph') return children.map(block).join('')
    if (node.type === 'bulletList' || node.type === 'orderedList') {
      const start = Number(node.attrs?.start ?? 1)
      return children.map((item, index) => {
        const prefix = node.type === 'bulletList' ? '• ' : (start + index) + '. '
        return prefix + block(item).replaceAll('\n', '\n' + ' '.repeat(prefix.length))
      }).join('\n')
    }
    return children.map(block).join('\n')
  }
  return block(doc)
}

export function safeName(title: string, extension: string, fallback = 'Dokument') {
  const name =
    title
      .trim()
      .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')
      .replace(/\.(txt|docx|pdf|md|markdown)$/i, '')
      .slice(0, 100)
      .replace(/[. ]+$/, '') || fallback
  return name + '.' + extension
}

// Спільне правило контрасту для експорту DOCX/PDF, незалежне від рушіїв.
export function paperInk(bg?: string) {
  if (!bg) return '#202124'
  const [r, g, b] = [1, 3, 5].map((i) => {
    const s = parseInt(bg.slice(i, i + 2), 16) / 255
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? '#000000' : '#ffffff'
}

export const pageSizes = {
  A3: [297, 420],
  A4: [210, 297],
  A5: [148, 210],
  A6: [105, 148],
  B5: [176, 250],
  LETTER: [215.9, 279.4],
} as const
export type PageSize = keyof typeof pageSizes
export type PageSettings = {
  size: PageSize | 'CUSTOM'
  orientation: 'portrait' | 'landscape'
  customWidth: number
  customHeight: number
  top: number
  right: number
  bottom: number
  left: number
  numbers: boolean
  guides: boolean
  paperContrast: boolean
}
export const defaultPage = (): PageSettings => ({
  size: 'A4',
  orientation: 'portrait',
  customWidth: 210,
  customHeight: 297,
  top: 10,
  right: 10,
  bottom: 10,
  left: 10,
  numbers: false,
  guides: true,
  paperContrast: false,
})
export const pageEdges = ['top', 'right', 'bottom', 'left'] as const
export function pageDimensions(page: PageSettings): [number, number] {
  const [w, h] = page.size === 'CUSTOM' ? [page.customWidth, page.customHeight] : pageSizes[page.size]
  return page.orientation === 'landscape'
    ? [Math.max(w, h), Math.min(w, h)]
    : [Math.min(w, h), Math.max(w, h)]
}
export function parsePage(raw: unknown): PageSettings {
  if (raw === undefined) return defaultPage()
  if (!raw || typeof raw !== 'object') throw new Error('Invalid page')
  const s = raw as Record<string, unknown>,
    p = defaultPage()
  if (
    typeof s.size !== 'string' ||
    (s.size !== 'CUSTOM' && !Object.prototype.hasOwnProperty.call(pageSizes, s.size))
  )
    throw new Error('Invalid page size')
  p.size = s.size as PageSettings['size']
  if (s.orientation !== undefined) {
    if (s.orientation !== 'landscape' && s.orientation !== 'portrait')
      throw new Error('Invalid orientation')
    p.orientation = s.orientation
  }
  for (const k of [...pageEdges, 'customWidth', 'customHeight'] as const) {
    const custom = k === 'customWidth' || k === 'customHeight'
    const value = custom ? (s[k] ?? p[k]) : s[k]
    if (
      typeof value !== 'number' ||
      !Number.isFinite(value) ||
      value < (custom ? 70 : 5) ||
      value > (custom ? 600 : 40)
    )
      throw new Error('Invalid page geometry')
    p[k] = Math.round(value * 10) / 10
  }
  for (const k of ['numbers', 'guides', 'paperContrast'] as const) {
    const value = s[k]
    if (value === undefined) continue
    if (typeof value !== 'boolean') throw new Error('Invalid option')
    p[k] = value
  }
  const [w, h] = pageDimensions(p)
  if (w - p.left - p.right < 25 || h - p.top - p.bottom < 25) throw new Error('Invalid content area')
  return p
}
export const mmToPt = (mm: number) => (mm * 72) / 25.4
export const mmToTwip = (mm: number) => Math.round((mm * 1440) / 25.4)
export function samePage(a: PageSettings, b: PageSettings) {
  return (Object.keys(defaultPage()) as (keyof PageSettings)[]).every((k) => a[k] === b[k])
}
