import { pl } from './locale'

// Системні шрифти без зовнішніх завантажень. Наявність залежить від пристрою.
export const fontGroups = [
  { label: pl.serifFonts, names: ['Times New Roman', 'Georgia', 'Cambria', 'Garamond', 'Palatino Linotype', 'Book Antiqua', 'Constantia'] },
  { label: pl.sansFonts, names: ['Arial', 'Calibri', 'Aptos', 'Verdana', 'Tahoma', 'Segoe UI', 'Trebuchet MS', 'Century Gothic', 'Helvetica'] },
  { label: pl.monoFonts, names: ['Courier New', 'Consolas', 'Lucida Console'] },
] as const

export function fontOptions() {
  return `<option value="">${pl.fontDefault}</option>` + fontGroups.map(group =>
    `<optgroup label="${group.label}">${group.names.map(name =>
      `<option value="${name}" style="font-family:'${name}'">${name}</option>`).join('')}</optgroup>`
  ).join('')
}
