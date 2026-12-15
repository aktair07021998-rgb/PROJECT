import { Extension, type Editor } from '@tiptap/core'
import { closeHistory } from '@tiptap/pm/history'
import type { Node as PMNode } from '@tiptap/pm/model'
import {
  paragraphKeys,
  paragraphNumber,
  paragraphValues,
  isIndent,
  type ParagraphKey,
  type ParagraphValues,
} from './paragraph-values'
const css: Record<ParagraphKey, string> = {
  lineHeight: 'line-height',
  indentLeft: 'margin-left',
  indentRight: 'margin-right',
  indentFirst: 'text-indent',
  spaceBefore: 'padding-top',
  spaceAfter: 'padding-bottom',
}
export const ParagraphFormatting = Extension.create({
  name: 'paragraphFormatting',
  addGlobalAttributes() {
    return [
      {
        types: ['paragraph'],
        attributes: Object.fromEntries(
          paragraphKeys.map((key) => [
            key,
            {
              default: null,
              parseHTML: (el: HTMLElement) => {
                const data = el.getAttribute('data-' + css[key]),
                  style = el.style.getPropertyValue(css[key])
                return paragraphNumber(
                  key,
                  data ?? (key === 'lineHeight' ? style : style.endsWith('pt') ? style.slice(0, -2) : null),
                )
              },
              renderHTML: (attrs: Record<string, unknown>) => {
                const v = paragraphNumber(key, attrs[key])
                return v === null
                  ? {}
                  : {
                      ['data-' + css[key]]: String(v),
                      style: css[key] + ': ' + v + (key === 'lineHeight' ? '' : 'pt'),
                    }
              },
            },
          ]),
        ),
      },
    ]
  },
})
type Selected = { node: PMNode; pos: number; list: boolean }
export function selectedParagraphs(editor: Editor): Selected[] {
  const { doc, selection } = editor.state
  const result: Selected[] = []
  function add(node: PMNode, pos: number) {
    const at = doc.resolve(pos + 1)
    let list = false
    for (let i = 1; i <= at.depth; i++) if (at.node(i).type.name === 'listItem') list = true
    result.push({ node, pos, list })
  }
  if (selection.empty) {
    const at = selection.$from
    for (let i = at.depth; i > 0; i--)
      if (at.node(i).type.name === 'paragraph') {
        add(at.node(i), at.before(i))
        break
      }
  } else
    doc.nodesBetween(selection.from, selection.to, (node, pos) => {
      if (node.type.name === 'paragraph') {
        add(node, pos)
        return false
      }
    })
  return result
}
export function applyParagraph(editor: Editor, patch: Partial<ParagraphValues>) {
  const tr = editor.state.tr
  for (const { node, pos, list } of selectedParagraphs(editor)) {
    const attrs = { ...node.attrs }
    for (const key of paragraphKeys)
      if (patch[key] !== undefined && !(list && isIndent(key))) attrs[key] = patch[key]
    if (JSON.stringify(attrs) !== JSON.stringify(node.attrs)) tr.setNodeMarkup(pos, undefined, attrs)
  }
  if (tr.docChanged) editor.view.dispatch(closeHistory(tr))
}
export function clearParagraphAndMarks(editor: Editor) {
  const { selection } = editor.state,
    tr = editor.state.tr
  if (!selection.empty) tr.removeMark(selection.from, selection.to)
  for (const { node, pos } of selectedParagraphs(editor)) {
    const attrs: Record<string, unknown> = { ...node.attrs, textAlign: null }
    for (const key of paragraphKeys) attrs[key] = null
    if (JSON.stringify(attrs) !== JSON.stringify(node.attrs)) tr.setNodeMarkup(pos, undefined, attrs)
  }
  if (selection.empty) tr.setStoredMarks([])
  if (tr.docChanged || tr.storedMarksSet) editor.view.dispatch(tr.docChanged ? closeHistory(tr) : tr)
}
export function currentParagraph(editor: Editor) {
  const rows = selectedParagraphs(editor),
    values = rows.map((r) => paragraphValues(r.node.attrs))
  const fields = Object.fromEntries(
    paragraphKeys.map((k) => [
      k,
      values.length && values.every((v) => v[k] === values[0][k]) ? values[0][k] : null,
    ]),
  ) as Record<ParagraphKey, number | null>
  return { fields, hasList: rows.some((r) => r.list) }
}
