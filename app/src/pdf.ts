import { asHex, printInk } from './ink'
import { defaultPage, mmToPt, pageDimensions, type PageSettings } from './document'
import { paragraphValues } from './paragraph-values'
import type { JSONContent } from '@tiptap/core'
import pdfMake from 'pdfmake/build/pdfmake'
import fonts from 'pdfmake/build/vfs_fonts'
let fontsReady = false
type PdfItem = Record<string, unknown>
function inline(nodes: JSONContent[] = [], adjust = false): PdfItem[] {
  return nodes.map((n) => {
    if (n.type === 'hardBreak') return { text: '\n' }
    const a = n.marks?.find((m) => m.type === 'textStyle')?.attrs || {}
    const marks = new Set(n.marks?.map((m) => m.type))
    const bg = asHex(a.backgroundColor)
    const size = typeof a.fontSize === 'string' ? parseFloat(a.fontSize) : 14
    return {
      text: n.text || '',
      bold: marks.has('bold'),
      italics: marks.has('italic'),
      decoration: marks.has('underline') ? 'underline' : undefined,
      fontSize: Number.isFinite(size) ? Math.max(6, Math.min(96, size)) : 14,
      color: printInk(asHex(a.color), bg, adjust),
      background: bg,
    }
  })
}
function block(n: JSONContent, adjust: boolean, inList = false): PdfItem {
  if (n.type === 'bulletList' || n.type === 'orderedList') {
    const items = (n.content || []).map((item) => ({
      stack: (item.content || []).map((child) => block(child, adjust, true)),
    }))
    return n.type === 'bulletList' ? { ul: items } : { ol: items, start: Number(n.attrs?.start) || 1 }
  }
  const p = paragraphValues(n.attrs)
  return {
    text: inline(n.content, adjust),
    lineHeight: p.lineHeight,
    leadingIndent: inList ? 0 : p.indentFirst,
    alignment: ['left', 'center', 'right', 'justify'].includes(n.attrs?.textAlign)
      ? n.attrs?.textAlign
      : 'left',
    margin: [inList ? 0 : p.indentLeft, p.spaceBefore, inList ? 0 : p.indentRight, p.spaceAfter],
  }
}
export function makePdf(
  content: JSONContent,
  title: string,
  page: PageSettings = defaultPage(),
): Promise<{ blob: Blob; pages: number }> {
  const [width, height] = pageDimensions(page)
  let pages = 0
  const definition = {
    pageSize: { width: mmToPt(width), height: mmToPt(height) },
    pageMargins: [page.left, page.top, page.right, page.bottom].map(mmToPt),
    info: { title },
    defaultStyle: { font: 'Roboto', fontSize: 14, lineHeight: 1.3 },
    footer: (current: number, total: number) => {
      pages = total
      return page.numbers
        ? {
            text: String(current),
            alignment: 'center',
            fontSize: 9,
            lineHeight: 1,
            margin: [0, Math.max(0, mmToPt(page.bottom) / 2 - 5), 0, 0],
          }
        : null
    },
    content: (content.content || []).map((n) => block(n, page.paperContrast)),
  }
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('PDF generation timeout')), 30000)
    try {
      if (!fontsReady) {
        pdfMake.addVirtualFileSystem(fonts)
        fontsReady = true
      }
      pdfMake.createPdf(definition).getBlob((blob: Blob) => {
        clearTimeout(timer)
        resolve({ blob, pages })
      })
    } catch (e) {
      clearTimeout(timer)
      reject(e)
    }
  })
}

export async function pdfBlob(content: JSONContent, title: string, page?: PageSettings) {
  return (await makePdf(content, title, page)).blob
}
