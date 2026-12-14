import type { Editor, JSONContent } from '@tiptap/core'
import { Revision, type Snapshot } from './revision'
import { DraftStore } from './storage'
// Document Core: стан активного документа; Storage Core не знає про DOM.
export class DocumentSession{
  revision=new Revision()
  generation=0
  constructor(readonly store:DraftStore){}
  restore(s:Snapshot){this.revision.restore(s);this.generation++}
  reset(){this.revision=new Revision();this.generation++}
  change(){this.revision.change();this.generation++}
  get dirty(){return this.revision.dirty}
  snapshot(title:string,editor:Editor){return this.revision.snapshot(title,editor.getJSON())}
  validate(editor:Editor,content:JSONContent){const node=editor.schema.nodeFromJSON(content);node.check();if(node.type!==editor.schema.topNodeType)throw new Error('Invalid root')}
  confirm(s:Snapshot){return this.revision.confirm(s)}
}
