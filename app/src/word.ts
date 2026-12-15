import { paragraphValues, twips } from './paragraph-values'
import { paperInk, defaultPage, mmToTwip, pageDimensions, type PageSettings } from './document'
import type { JSONContent } from '@tiptap/core'
import {
  Document,
  Paragraph,
  TextRun,
  Footer,
  PageNumber,
  Packer,
  AlignmentType,
  LevelFormat,
  ShadingType,
  type IParagraphOptions,
  type IRunOptions,
} from 'docx'

const alignment = {
  left: AlignmentType.LEFT,
  center: AlignmentType.CENTER,
  right: AlignmentType.RIGHT,
  justify: AlignmentType.JUSTIFIED,
}
const hex = (value: unknown) =>
  typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value.slice(1).toUpperCase() : undefined

function runs(nodes: JSONContent[] = []): TextRun[] {
  return nodes.flatMap((node) => {
    if (node.type === 'hardBreak') return [new TextRun({ break: 1 })]
    if (node.type !== 'text') return runs(node.content)
    const style = node.marks?.find((m) => m.type === 'textStyle')?.attrs || {}
    const marks = new Set(node.marks?.map((m) => m.type))
    const background = hex(style.backgroundColor)
    const size = typeof style.fontSize === 'string' ? /^([0-9.]+)pt$/.exec(style.fontSize) : null
    const options: IRunOptions = {
      text: node.text || '',
      font: typeof style.fontFamily === 'string' && style.fontFamily ? style.fontFamily : 'Georgia',
      size: size ? Math.round(Number(size[1]) * 2) : 28,
      bold: marks.has('bold'),
      italics: marks.has('italic'),
      ...(marks.has('underline') ? { underline: {} } : {}),
      color:
        hex(style.color) ||
        (background
          ? paperInk('#' + background)
              .slice(1)
              .toUpperCase()
          : 'auto'),
      ...(background ? { shading: { type: ShadingType.CLEAR, fill: background } } : {}),
    }
    return [new TextRun(options)]
  })
}

export function wordBlob(content: JSONContent, page: PageSettings = defaultPage()): Promise<Blob> {
  const paragraphs: Paragraph[] = []
  const configs: {
    reference: string
    levels: {
      level: number
      format: typeof LevelFormat.DECIMAL | typeof LevelFormat.BULLET
      text: string
      alignment: typeof AlignmentType.LEFT
      start: number
      style: { paragraph: { indent: { left: number; hanging: number } } }
    }[]
  }[] = []
  let serial = 0
  function visit(node: JSONContent, list?: { reference: string; level: number }, continuation = false) {
    if (node.type === 'bulletList' || node.type === 'orderedList') {
      const level = Math.min(8, list ? list.level + 1 : 0)
      const reference = 'list-' + ++serial
      const ordered = node.type === 'orderedList'
      const start = Number(node.attrs?.start) || 1
      configs.push({
        reference,
        levels: [
          {
            level,
            format: ordered ? LevelFormat.DECIMAL : LevelFormat.BULLET,
            text: ordered ? '%' + (level + 1) + '.' : '•',
            alignment: AlignmentType.LEFT,
            start,
            style: { paragraph: { indent: { left: 720 * (level + 1), hanging: 360 } } },
          },
        ],
      })
      for (const item of node.content || []) {
        let first = true
        for (const child of item.content || []) {
          visit(child, { reference, level }, !first)
          if (child.type === 'paragraph') first = false
        }
      }
      return
    }
    if (node.type === 'paragraph') {
      const align = node.attrs?.textAlign as keyof typeof alignment
      const p = paragraphValues(node.attrs)
      const options: IParagraphOptions = {
        children: runs(node.content),
        alignment: alignment[align] || AlignmentType.LEFT,
        spacing: {
          before: twips(p.spaceBefore),
          after: twips(p.spaceAfter),
          line: Math.round(p.lineHeight * 240),
        },
        ...(list
          ? continuation
            ? { indent: { left: 720 * (list.level + 1) } }
            : { numbering: { reference: list.reference, level: list.level } }
          : {
              indent: {
                left: twips(p.indentLeft),
                right: twips(p.indentRight),
                firstLine: twips(p.indentFirst),
              },
            }),
      }
      paragraphs.push(new Paragraph(options))
      return
    }
    for (const child of node.content || []) visit(child, list, continuation)
  }
  visit(content)
  const [width, height] = pageDimensions({ ...page, orientation: 'portrait' })
  const doc = new Document({
    numbering: { config: configs },
    sections: [
      {
        properties: {
          page: {
            size: { orientation: page.orientation, width: mmToTwip(width), height: mmToTwip(height) },
            margin: {
              top: mmToTwip(page.top),
              bottom: mmToTwip(page.bottom),
              left: mmToTwip(page.left),
              right: mmToTwip(page.right),
              footer: mmToTwip(Math.max(2, page.bottom / 3)),
            },
          },
        },
        ...(page.numbers
          ? {
              footers: {
                default: new Footer({
                  children: [
                    new Paragraph({
                      alignment: AlignmentType.CENTER,
                      children: [new TextRun({ children: [PageNumber.CURRENT], size: 18 })],
                    }),
                  ],
                }),
              },
            }
          : {}),
        children: paragraphs.length ? paragraphs : [new Paragraph('')],
      },
    ],
  })
  return Packer.toBlob(doc)
}
