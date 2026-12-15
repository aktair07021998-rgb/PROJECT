import type { JSONContent } from '@tiptap/core'
import { paperInk } from './document'
function luminance(hex: string) {
  const values = [1, 3, 5].map((i) => {
    const s = parseInt(hex.slice(i, i + 2), 16) / 255
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * values[0] + 0.7152 * values[1] + 0.0722 * values[2]
}
export function contrast(a: string, b: string) {
  const x = luminance(a),
    y = luminance(b)
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}

export function asHex(value: unknown) {
  if (typeof value !== 'string') return
  if (/^#[a-f\d]{6}$/i.test(value)) return value.toLowerCase()
  const rgb = /^rgb\(\s*(\d{1,3}),\s*(\d{1,3}),\s*(\d{1,3})\s*\)$/.exec(value)
  if (rgb && rgb.slice(1).every((n) => Number(n) <= 255))
    return (
      '#' +
      rgb
        .slice(1)
        .map((n) => Number(n).toString(16).padStart(2, '0'))
        .join('')
    )
}
function faint(color: string | undefined, bg: string | undefined) {
  return !!color && contrast(color, bg || '#ffffff') < 4.5
}
export function printInk(color: string | undefined, bg: string | undefined, adjust: boolean) {
  return !color || (adjust && faint(color, bg)) ? paperInk(bg) : color
}
export function hasFaintText(node: JSONContent): boolean {
  const attr = node.marks?.find((m) => m.type === 'textStyle')?.attrs
  return (
    !!(attr && faint(asHex(attr.color), asHex(attr.backgroundColor))) || !!node.content?.some(hasFaintText)
  )
}
// Кольори для друку без зміни документа, DOM редактора й історії.
export function printInkRules(adjust: boolean) {
  const rules = new Set<string>()
  for (const el of document.querySelectorAll<HTMLElement>('#editor .tiptap span[style]')) {
    const color = asHex(el.style.color),
      bg = asHex(el.style.backgroundColor)
    if (!color && !bg) continue
    const ink = printInk(color, bg, adjust)
    if (ink === color) continue
    const style = CSS.escape(el.getAttribute('style') || '')
    rules.add('#editor .tiptap span[style="' + style + '"]{color:' + ink + '!important}')
  }
  return '@media print{' + [...rules].join('') + '}'
}

// Зсуваємо відтінок до чорного або білого тільки за недостатнього контрасту.
export function screenInk(color: string, background: string) {
  if (contrast(color, background) >= 4.5) return color
  const target = paperInk(background)
  const channels = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16))
  if (Math.max(...channels) - Math.min(...channels) < 12) return target
  for (let step = 1; step <= 10; step++) {
    const mixed = '#' + channels.map(c =>
      Math.round(c + ((target === '#ffffff' ? 255 : 0) - c) * step / 10).toString(16).padStart(2, '0')
    ).join('')
    if (contrast(mixed, background) >= 4.5) return mixed
  }
  return target
}
