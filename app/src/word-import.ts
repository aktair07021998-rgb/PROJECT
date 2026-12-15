import {
  defaultPage,
  parsePage,
  pageSizes,
  pageEdges,
  mmToTwip,
  type PageSize,
  type PageSettings,
} from './document'
import { paragraphNumber, type ParagraphKey } from './paragraph-values'
import { unzipSync, strFromU8 } from 'fflate'
import type { JSONContent } from '@tiptap/core'
import { uncertainText } from './import-quality'
const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
const children = (e: Element | undefined, name?: string) =>
  Array.from(e?.children || []).filter((x) => x.namespaceURI === W && (!name || x.localName === name))
const child = (e: Element | undefined, name: string) => children(e, name)[0]
const val = (e: Element | undefined, k = 'val') => e?.getAttributeNS(W, k) || ''
const hex = (s: string) => (/^[a-f0-9]{6}$/i.test(s) ? '#' + s.toLowerCase() : undefined)
const on = (e: Element | undefined) => !!e && !['0', 'false', 'off', 'none'].includes(val(e).toLowerCase())
const highlight: Record<string, string> = {
  yellow: '#ffff00',
  green: '#00ff00',
  cyan: '#00ffff',
  magenta: '#ff00ff',
  blue: '#0000ff',
  red: '#ff0000',
  black: '#000000',
  white: '#ffffff',
  darkBlue: '#000080',
  darkCyan: '#008080',
  darkGreen: '#008000',
  darkMagenta: '#800080',
  darkRed: '#800000',
  darkYellow: '#808000',
  darkGray: '#808080',
  lightGray: '#c0c0c0',
}
export async function importWord(
  file: File,
): Promise<{ content: JSONContent; limited: boolean; page: PageSettings }> {
  if (file.size > 5 * 1024 * 1024) throw new Error('large')
  let total = 0
  const selected = new Set<string>()
  const files = unzipSync(new Uint8Array(await file.arrayBuffer()), {
    filter: (e) => {
      if (
        !['word/document.xml', 'word/styles.xml', 'word/numbering.xml'].includes(e.name) &&
        !/^word\/footer\d+\.xml$/.test(e.name)
      )
        return false
      if (selected.has(e.name) || !Number.isSafeInteger(e.originalSize) || e.originalSize < 0)
        throw new Error('xml')
      selected.add(e.name)
      total += e.originalSize
      if (total > 10 * 1024 * 1024) throw new Error('large')
      return true
    },
  })
  // Також перевіряємо фактично розпаковані байти перед DOMParser.
  if (Object.values(files).reduce((sum, bytes) => sum + bytes.byteLength, 0) > 10 * 1024 * 1024)
    throw new Error('large')
  function xml(name: string, root: string) {
    const bytes = files[name]
    if (!bytes) return undefined
    const text = strFromU8(bytes)
    if (/<!DOCTYPE|<!ENTITY/i.test(text)) throw new Error('xml')
    const doc = new DOMParser().parseFromString(text, 'application/xml')
    if (doc.getElementsByTagName('parsererror').length) throw new Error('xml')
    if (doc.documentElement.namespaceURI !== W || doc.documentElement.localName !== root)
      throw new Error('xml')
    return doc.documentElement
  }
  const doc = xml('word/document.xml', 'document'),
    styles = xml('word/styles.xml', 'styles'),
    numbering = xml('word/numbering.xml', 'numbering')
  const body = child(doc, 'body')
  if (!body) throw new Error('doc')
  // Не імпортуємо таблиці/зображення/поля мовчки: оригінал і активний документ не змінюються.
  if (
    Array.from(body.getElementsByTagNameNS(W, '*')).some((e) =>
      [
        'tbl',
        'drawing',
        'pict',
        'object',
        'altChunk',
        'fldSimple',
        'fldChar',
        'instrText',
        'del',
        'ins',
        'sdt',
        'footnoteReference',
        'endnoteReference',
      ].includes(e.localName),
    )
  )
    throw new Error('unsupported')
  const styleMap = new Map(children(styles, 'style').map((s) => [val(s, 'styleId'), s]))
  let limited = false
  const chain = (id: string, seen = new Set<string>()): Element[] => {
    if (!id || seen.has(id) || seen.size > 20) return []
    seen.add(id)
    const s = styleMap.get(id)
    return s ? [...chain(val(child(s, 'basedOn')), seen), s] : []
  }
  const defaults = child(styles, 'docDefaults')
  const normal = children(styles, 'style').find(
    (s) => val(s, 'type') === 'paragraph' && val(s, 'default') === '1',
  )
  function paragraph(p: Element): JSONContent {
    const pp = child(p, 'pPr')
    const ps = chain(val(child(pp, 'pStyle')) || val(normal, 'styleId'))
    const properties = [child(child(defaults, 'pPrDefault'), 'pPr'), ...ps.map((s) => child(s, 'pPr')), pp]
    const find = (name: string) =>
      properties
        .map((x) => child(x, name))
        .filter(Boolean)
        .at(-1)
    const align = val(find('jc'))
    const attrs: Record<string, unknown> = {
      textAlign: align === 'both' ? 'justify' : ['left', 'center', 'right'].includes(align) ? align : null,
    }
    function readAttr(key: ParagraphKey, element: string, attr: string, divisor: number) {
      const raw = properties
        .map((x) => val(child(x, element), attr))
        .filter(Boolean)
        .at(-1)
      if (raw === undefined) return
      const n = paragraphNumber(key, Number(raw) / divisor)
      if (n === null) {
        limited = true
        return
      }
      attrs[key] = n
    }
    const rule = properties
      .map((x) => val(child(x, 'spacing'), 'lineRule'))
      .filter(Boolean)
      .at(-1)
    if (rule && rule !== 'auto') limited = true
    else readAttr('lineHeight', 'spacing', 'line', 240)
    readAttr('spaceBefore', 'spacing', 'before', 20)
    readAttr('spaceAfter', 'spacing', 'after', 20)
    const numId = val(child(find('numPr'), 'numId'))
    if (!numId || numId === '0') {
      readAttr('indentLeft', 'ind', 'left', 20)
      readAttr('indentRight', 'ind', 'right', 20)
      readAttr('indentFirst', 'ind', 'firstLine', 20)
      if (val(find('ind'), 'hanging')) limited = true
    }
    const result: JSONContent = { type: 'paragraph', attrs, content: [] }
    function run(r: Element) {
      const rp = child(r, 'rPr')
      const props = [
        child(child(defaults, 'rPrDefault'), 'rPr'),
        ...ps.map((s) => child(s, 'rPr')),
        ...chain(val(child(rp, 'rStyle'))).map((s) => child(s, 'rPr')),
        rp,
      ]
      const get = (name: string) =>
        props
          .map((x) => child(x, name))
          .filter(Boolean)
          .at(-1)
      const marks: NonNullable<JSONContent['marks']> = []
      for (const [w, t] of [
        ['b', 'bold'],
        ['i', 'italic'],
        ['u', 'underline'],
      ])
        if (on(get(w))) marks.push({ type: t })
      const font = val(get('rFonts'), 'ascii') || val(get('rFonts'), 'hAnsi')
      const size = Number(val(get('sz'))) / 2
      const color = hex(val(get('color')))
      const bg = hex(val(get('shd'), 'fill')) || highlight[val(get('highlight'))]
      const attrs = {
        ...(font ? { fontFamily: font } : {}),
        ...(size >= 6 && size <= 96 ? { fontSize: size + 'pt' } : {}),
        ...(color ? { color } : {}),
        ...(bg ? { backgroundColor: bg } : {}),
      }
      if (Object.keys(attrs).length) marks.push({ type: 'textStyle', attrs })
      if (get('strike') || get('vertAlign')) limited = true
      for (const el of children(r)) {
        if (el.localName === 't' && el.textContent) {
          if (uncertainText(el.textContent)) limited = true
          result.content!.push({ type: 'text', text: el.textContent, marks })
        }
        else if (el.localName === 'br' || el.localName === 'cr') result.content!.push({ type: 'hardBreak' })
        else if (el.localName === 'tab') result.content!.push({ type: 'text', text: '\t', marks })
        else if (el.localName === 'noBreakHyphen' || el.localName === 'softHyphen')
          result.content!.push({ type: 'text', text: el.localName === 'noBreakHyphen' ? '\u2011' : '\u00ad', marks })
        else if (el.localName === 'sym') {
          // Символьні шрифти можуть не мати Unicode-відповідника: зберігаємо код і шрифт.
          const font = val(el, 'font'), code = val(el, 'char')
          result.content!.push({ type: 'text', text: '[symbol ' + font + ' U+' + code + ']', marks })
          limited = true
        }
        else if (el.localName !== 'rPr') limited = true
      }
    }
    for (const el of children(p)) {
      if (el.localName === 'r') run(el)
      else if (el.localName === 'hyperlink') {
        children(el, 'r').forEach(run)
        limited = true
      } else if (!['pPr', 'bookmarkStart', 'bookmarkEnd', 'proofErr'].includes(el.localName)) limited = true
    }
    return { para: result, numId, levelText: val(child(find('numPr'), 'ilvl')) }
  }
  const nums = new Map(children(numbering, 'num').map(n => [val(n, 'numId'), n]))
  const abstract = new Map(children(numbering, 'abstractNum').map((n) => [val(n, 'abstractNumId'), n]))
  const output: JSONContent[] = []
  const stack: { id: string; node: JSONContent; level: number }[] = []
  for (const p of children(body)) {
    if (p.localName === 'sectPr') continue
    if (p.localName !== 'p') throw new Error('unsupported')
    const { para, numId: id, levelText } = paragraph(p)
    const rawLevel = Number(levelText)
    const level = Number.isInteger(rawLevel) && rawLevel >= 0 && rawLevel <= 8 ? rawLevel : 0
    if (id && id !== '0' && rawLevel !== level) limited = true
    if (!id || id === '0') {
      stack.length = 0
      output.push(para)
      continue
    }
    const num = nums.get(id)
    const override = children(num, 'lvlOverride').find(l => Number(val(l, 'ilvl')) === level)
    const def = child(override, 'lvl') ?? children(abstract.get(val(child(num, 'abstractNumId'))), 'lvl').find(
      (l) => Number(val(l, 'ilvl')) === level,
    )
    const fmt = val(child(def, 'numFmt'))
    if (!def || !['bullet', 'decimal'].includes(fmt)) limited = true
    const type = fmt === 'bullet' ? 'bulletList' : 'orderedList'
    while (stack.length && stack.at(-1)!.level > level) stack.pop()
    let last = stack.at(-1)
    if (!last || last.level !== level || last.id !== id) {
      if (last?.level === level) stack.pop()
      last = stack.at(-1)
      const node: JSONContent = {
        type,
        content: [],
        ...(type === 'orderedList' ? { attrs: { start: Number(val(child(override, 'startOverride')) || val(child(def, 'start'))) || 1 } } : {}),
      }
      if (last && last.level < level) last.node.content!.at(-1)!.content!.push(node)
      else output.push(node)
      stack.push({ id, node, level })
    }
    stack.at(-1)!.node.content!.push({ type: 'listItem', content: [para] })
  }
  // Непідтримувані частини оформлення не обіцяємо відтворити.
  if (
    Array.from(body.getElementsByTagNameNS(W, 'sectPr')).some(
      (s) => children(s, 'headerReference').length || children(s, 'footerReference').length,
    )
  )
    limited = true
  const sections = Array.from(body.getElementsByTagNameNS(W, 'sectPr'))
  let page = defaultPage()
  if (sections.length > 1) limited = true
  const section = sections.at(-1),
    size = child(section, 'pgSz'),
    margins = child(section, 'pgMar')
  if (size) {
    const w = Number(val(size, 'w')),
      h = Number(val(size, 'h')),
      min = Math.min(w, h),
      max = Math.max(w, h)
    page.orientation = w > h ? 'landscape' : 'portrait'
    const match = (Object.keys(pageSizes) as PageSize[]).find(
      (k) =>
        Math.abs(min - mmToTwip(pageSizes[k][0])) <= 2 && Math.abs(max - mmToTwip(pageSizes[k][1])) <= 2,
    )
    if (match) page.size = match
    else if (min >= mmToTwip(70) && max <= mmToTwip(600)) {
      page.size = 'CUSTOM'
      page.customWidth = Math.round((min * 254) / 1440) / 10
      page.customHeight = Math.round((max * 254) / 1440) / 10
    } else limited = true
  }
  if (children(section, 'footerReference').length)
    page.numbers = Object.keys(files).some((path) => {
      if (!/^word\/footer\d+\.xml$/.test(path)) return false
      const footer = xml(path, 'ftr')
      return (
        !!footer &&
        Array.from(footer.getElementsByTagNameNS(W, 'instrText')).some((el) =>
          /^\s*PAGE\b/i.test(el.textContent || ''),
        )
      )
    })
  if (margins)
    for (const edge of pageEdges) {
      const raw = val(margins, edge)
      if (!raw) continue
      const mm = Math.round(((Number(raw) * 25.4) / 1440) * 10) / 10
      if (Number.isFinite(mm) && mm >= 5 && mm <= 40) page[edge] = mm
      else limited = true
    }
  try {
    page = parsePage(page)
  } catch {
    page = parsePage({ ...page, top: 10, bottom: 10, left: 10, right: 10 })
    limited = true
  }
  return {
    content: { type: 'doc', content: output.length ? output : [{ type: 'paragraph' }] },
    limited,
    page,
  }
}
