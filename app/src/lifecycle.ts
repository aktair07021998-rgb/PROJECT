import { defaultPage, parsePage, type PageSettings } from './document'
import type { Editor, JSONContent } from '@tiptap/core'
import { Revision, type Snapshot } from './revision'
// Document Core: стан активного документа; Storage Core не знає про DOM.
export class DocumentSession {
  revision = new Revision()
  generation = 0
  page: PageSettings = defaultPage()
  restore(s: Snapshot) {
    this.revision.restore(s)
    this.page = parsePage(s.page)
    this.generation++
  }
  reset(page: PageSettings = defaultPage()) {
    this.revision = new Revision()
    this.page = parsePage(page)
    this.generation++
  }
  change() {
    this.revision.change()
    this.generation++
  }
  get dirty() {
    return this.revision.dirty
  }
  snapshot(title: string, editor: Editor) {
    return this.revision.snapshot(title, editor.getJSON(), this.page)
  }
  validate(editor: Editor, content: JSONContent) {
    const node = editor.schema.nodeFromJSON(content)
    node.check()
    if (node.type !== editor.schema.topNodeType) throw new Error('Invalid root')
  }
  confirm(s: Snapshot) {
    return this.revision.confirm(s)
  }
}
