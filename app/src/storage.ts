import type { Snapshot } from './revision'
const KEY = 'project-editor.draft.v1'
// Один локальний документ. Запис синхронний, щоб flush при pagehide не губився.
// Не перезаписуємо запис, який змінив інший екземпляр редактора.
export class DraftStore {
  private last: string | null = null
  read(): Snapshot | null {
    this.last = localStorage.getItem(KEY)
    if (!this.last) return null
    const s = JSON.parse(this.last) as Snapshot
    if (s.schemaVersion !== 1 || typeof s.id !== 'string' || typeof s.title !== 'string' || !Number.isSafeInteger(s.revision) || !Number.isSafeInteger(s.savedRevision) || s.savedRevision > s.revision || s.savedRevision < 0 || s.content?.type !== 'doc' || !Array.isArray(s.content.content)) throw new Error('Invalid draft')
    return s
  }
  write(s: Snapshot) {
    if (localStorage.getItem(KEY) !== this.last) throw new Error('Draft conflict')
    const data = JSON.stringify(s)
    localStorage.setItem(KEY,data)
    this.last=data
  }
}
