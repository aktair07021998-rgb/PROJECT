import type { JSONContent } from '@tiptap/core'
import { uncertainText } from './import-quality'

// Консервативна реконструкція. Не видаляємо повторюваний текст або невідомі гліфи.
export type Fragment = { str: string; transform: number[]; width: number; height: number; dir: string; hasEOL: boolean }
type Piece = Fragment & { x: number; y: number; h: number }
type Line = { pieces: Piece[]; x: number; y: number; h: number; right: number }
export type Reconstructed = { paragraphs: string[]; uncertain: boolean }
const median = (a: number[], fallback: number) => {
  const s = a.filter(n => n > 0 && Number.isFinite(n)).sort((x,y) => x-y)
  return s.length ? s[Math.floor(s.length/2)] : fallback
}
const join = (a: string, b: string, space: boolean) =>
  a + (space && a && b && !/\s$/u.test(a) && !/^\s/u.test(b) ? ' ' : '') + b

export function reconstructPdfPage(items: Fragment[]): Reconstructed {
  const parts: Piece[] = items.filter(p => p.str.length > 0).map(p => ({
    ...p, x: p.transform[4], y: p.transform[5],
    h: Math.max(1, Math.abs(p.height) || Math.hypot(p.transform[2],p.transform[3]) || 10)
  }))
  if (!parts.length) return { paragraphs: [], uncertain: false }
  // Невідомий порядок: зберігаємо послідовність PDF.js, не змішуємо колонки.
  const fallback = (): Reconstructed => {
    let text = ''
    for (const p of items) {
      text = join(text, p.str, p.str.length > 0 && !/^[,.;:!?%)\]}]/u.test(p.str))
      if (p.hasEOL && !text.endsWith('\n')) text += '\n'
    }
    return { paragraphs: text.trim() ? [text.trimEnd()] : [], uncertain: true }
  }
  if (parts.some(p => p.dir !== 'ltr' || !Number.isFinite(p.x) || !Number.isFinite(p.y) ||
      !Number.isFinite(p.width) || p.width < 0 ||
      Math.abs(p.transform[1]) > .05 * p.h || Math.abs(p.transform[2]) > .05 * p.h)) return fallback()
  const typical = median(parts.map(p => p.h), 10)
  const sorted = [...parts].sort((a,b) => b.y-a.y || a.x-b.x)
  const lines: Line[] = []
  for (const p of sorted) {
    const row = lines[lines.length-1]
    if (row && Math.abs(row.y-p.y) <= Math.min(row.h,p.h)*.28) {
      row.pieces.push(p); row.x=Math.min(row.x,p.x); row.right=Math.max(row.right,p.x+p.width)
    } else lines.push({ pieces:[p], x:p.x, y:p.y, h:p.h, right:p.x+p.width })
  }
  // Великий горизонтальний розрив або накладання — неоднозначна геометрія.
  // Не намагаємося сортувати багатоколонкові документи без надійної структури.
  const rendered: string[] = []
  for (const line of lines) {
    line.pieces.sort((a,b) => a.x-b.x)
    let text = '', prev: Piece | undefined
    for (const p of line.pieces) {
      const gap = prev ? p.x - prev.x - prev.width : 0
      if (prev && (gap > Math.max(typical*3, 32) || gap < -Math.min(prev.h,p.h)*.45)) return fallback()
      text = join(text, p.str, !!prev && gap > Math.min(prev.h,p.h)*.16)
      prev = p
    }
    rendered.push(text)
  }
  // Якщо вертикальний порядок у потоці істотно порушений, геометрія може бути колонками.
  // Зберігаємо потік, коли спостерігається повторний перехід до верху з іншим лівим краєм.
  for (let i=1;i<parts.length;i++) {
    if (parts[i].y-parts[i-1].y > typical*3 && Math.abs(parts[i].x-parts[i-1].x)>typical*6) return fallback()
  }
  const steps = lines.slice(1).map((l,i) => lines[i].y-l.y).filter(d => d>=typical*.65 && d<=typical*2)
  const lineStep = median(steps,typical*1.25)
  const paragraphs: string[] = []
  let current = ''
  for (let i=0;i<lines.length;i++) {
    const line=lines[i], prev=lines[i-1]
    const split = !!prev && (prev.y-line.y > Math.max(lineStep*1.55, typical*1.8) ||
      (line.x-prev.x > typical*.9 && line.x-prev.x < typical*4))
    if (split && current) { paragraphs.push(current); current='' }
    // Зберігаємо видимі переноси як hardBreak; не зливаємо слова чи дефіси навмання.
    current += (current ? '\n' : '') + rendered[i]
  }
  if (current) paragraphs.push(current)
  return { paragraphs, uncertain: paragraphs.some(uncertainText) }
}
export function pdfDocument(paragraphs: string[]): JSONContent {
  return { type:'doc', content: (paragraphs.length ? paragraphs : ['']).map(p => {
    const nodes: JSONContent[] = []
    p.split('\n').forEach((line,i) => {
      if(i) nodes.push({type:'hardBreak'})
      if(line) nodes.push({type:'text',text:line})
    })
    return {type:'paragraph',content:nodes}
  }) }
}
