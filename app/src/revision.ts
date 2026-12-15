import { parsePage, defaultPage, type PageSettings } from './document'
import { paragraphKeys, paragraphNumber } from './paragraph-values'
import type { JSONContent } from '@tiptap/core'
export type Snapshot = {
  schemaVersion: 2
  id: string
  revision: number
  title: string
  autoName?: boolean
  content: JSONContent
  savedRevision: number
  createdAt: number
  updatedAt: number
  page?: PageSettings
}
export const uniqueId = () =>
  globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2)
// Валідація оболонки та допустимого дерева перед передачею редактору.
export function parseSnapshot(raw: unknown): Snapshot {
  if (!raw || typeof raw !== 'object') throw new Error('Invalid snapshot')
  const s = raw as Record<string, unknown>
  if (
    (s.schemaVersion !== 1 && s.schemaVersion !== 2) ||
    typeof s.id !== 'string' ||
    !s.id ||
    s.id.length > 120 ||
    typeof s.title !== 'string' ||
    s.title.length > 100 ||
    !Number.isSafeInteger(s.revision) ||
    !Number.isSafeInteger(s.savedRevision) ||
    Number(s.savedRevision) < 0 ||
    Number(s.revision) < Number(s.savedRevision)
  )
    throw new Error('Invalid snapshot')
  let count = 0
  function node(n: unknown, depth: number): void {
    if (!n || typeof n !== 'object' || depth > 50 || ++count > 100000) throw new Error('Invalid content')
    const v = n as JSONContent
    if (
      !v.type ||
      !['doc', 'paragraph', 'text', 'hardBreak', 'bulletList', 'orderedList', 'listItem'].includes(v.type)
    )
      throw new Error('Unsupported node')
    if (v.type === 'paragraph' && v.attrs)
      for (const key of paragraphKeys)
        if (v.attrs[key] != null && paragraphNumber(key, v.attrs[key]) === null)
          throw new Error('Invalid paragraph format')
    if (v.type === 'text' && (typeof v.text !== 'string' || !v.text)) throw new Error('Invalid text')
    if (
      v.marks &&
      (!Array.isArray(v.marks) ||
        v.marks.some((m) => !['textStyle', 'bold', 'italic', 'underline'].includes(m.type)))
    )
      throw new Error('Invalid marks')
    if (v.content !== undefined) {
      if (!Array.isArray(v.content)) throw new Error('Invalid children')
      v.content.forEach((c) => node(c, depth + 1))
    }
  }
  node(s.content, 0)
  const content = s.content as JSONContent
  if (content.type !== 'doc' || !content.content?.length) throw new Error('Invalid document')
  const now = Date.now()
  if (s.schemaVersion === 2 && (!Number.isFinite(s.createdAt) || !Number.isFinite(s.updatedAt)))
    throw new Error('Invalid dates')
  return {
    schemaVersion: 2,
    id: s.id,
    revision: Number(s.revision),
    savedRevision: Number(s.savedRevision),
    title: s.title,
    ...(s.autoName === true ? { autoName: true } : {}),
    content,
    page: parsePage(s.page),
    createdAt: s.schemaVersion === 2 ? Number(s.createdAt) : now,
    updatedAt: s.schemaVersion === 2 ? Number(s.updatedAt) : now,
  }
}
export class Revision {
  id: string = uniqueId()
  revision = 0
  savedRevision = 0
  createdAt = Date.now()
  updatedAt = this.createdAt
  get dirty() {
    return this.revision !== this.savedRevision
  }
  change() {
    this.revision++
    this.updatedAt = Date.now()
  }
  snapshot(title: string, content: JSONContent, page: PageSettings = defaultPage()): Snapshot {
    return {
      schemaVersion: 2,
      id: this.id,
      revision: this.revision,
      title,
      content,
      page: { ...page },
      savedRevision: this.savedRevision,
      createdAt: this.createdAt,
      updatedAt: this.updatedAt,
    }
  }
  confirm(s: Snapshot) {
    if (s.id !== this.id || s.revision !== this.revision) return false
    this.savedRevision = s.revision
    return true
  }
  restore(s: Snapshot) {
    this.id = s.id
    this.revision = s.revision
    this.savedRevision = s.savedRevision
    this.createdAt = s.createdAt
    this.updatedAt = s.updatedAt
  }
}
