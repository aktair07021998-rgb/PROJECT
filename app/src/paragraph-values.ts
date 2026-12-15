// Значення в пунктах (1 pt = 20 twips), інтерліньяж — множник.
export const paragraphDefaults = {
  lineHeight: 1.5,
  indentLeft: 0,
  indentRight: 0,
  indentFirst: 0,
  spaceBefore: 0,
  spaceAfter: 6,
} as const
export type ParagraphKey = keyof typeof paragraphDefaults
export type ParagraphValues = Record<ParagraphKey, number>
export const paragraphKeys = Object.keys(paragraphDefaults) as ParagraphKey[]
export const isIndent = (key: ParagraphKey) => key.startsWith('indent')
export function paragraphNumber(key: ParagraphKey, raw: unknown): number | null {
  if (typeof raw !== 'number' && typeof raw !== 'string') return null
  const str = String(raw).trim().replace(',', '.')
  if (!/^\d+(?:\.\d+)?$/.test(str)) return null
  const n = Number(str)
  return Number.isFinite(n) && n >= (key === 'lineHeight' ? 1 : 0) && n <= (key === 'lineHeight' ? 3 : 72)
    ? Math.round(n * 100) / 100
    : null
}
export function paragraphValues(attrs: Record<string, unknown> = {}): ParagraphValues {
  return Object.fromEntries(
    paragraphKeys.map((k) => [k, paragraphNumber(k, attrs[k]) ?? paragraphDefaults[k]]),
  ) as ParagraphValues
}
export const twips = (pt: number) => Math.round(pt * 20)
