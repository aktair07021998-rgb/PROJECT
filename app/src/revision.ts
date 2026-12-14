import type { JSONContent } from '@tiptap/core'
export type Snapshot = { schemaVersion: 1; id: string; revision: number; title: string; content: JSONContent; savedRevision: number }
export class Revision {
  id: string = crypto.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2)
  revision = 0
  savedRevision = 0
  get dirty() { return this.revision !== this.savedRevision }
  change() { this.revision++ }
  snapshot(title: string, content: JSONContent): Snapshot {
    return {schemaVersion:1,id:this.id,revision:this.revision,title,content,savedRevision:this.savedRevision}
  }
  confirm(snapshot: Snapshot) {
    if (snapshot.id !== this.id || snapshot.revision !== this.revision) return false
    this.savedRevision = snapshot.revision
    return true
  }
  restore(s: Snapshot) { this.id=s.id;this.revision=s.revision;this.savedRevision=s.savedRevision }
}
