import { parseSnapshot, uniqueId, type Snapshot } from './revision'
const DB = 'project-editor-local'
const LEGACY = 'project-editor.draft.v1'
const JOURNAL = 'project-editor.journal.v2'
type Head = { key: 'head'; token: string; id: string }
type Row = { id: string; latest: Snapshot; previous?: Snapshot }
type Journal = { base: string; token: string; snapshot: Snapshot }
export type Recovery = { snapshot: Snapshot | null; warning: boolean }
const request = <T>(r: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  })
const done = (tx: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onabort = () => reject(tx.error || new Error('Transaction aborted'))
    tx.onerror = () => reject(tx.error)
  })
async function openDB() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const r = indexedDB.open(DB, 1)
    let expired = false
    const timer = setTimeout(() => {
      expired = true
      reject(new Error('Database timeout'))
    }, 3000)
    r.onupgradeneeded = () => {
      r.result.createObjectStore('documents', { keyPath: 'id' })
      r.result.createObjectStore('meta', { keyPath: 'key' })
    }
    r.onsuccess = () => {
      clearTimeout(timer)
      if (expired) r.result.close()
      else resolve(r.result)
    }
    r.onerror = () => {
      clearTimeout(timer)
      reject(r.error)
    }
    r.onblocked = () => {
      clearTimeout(timer)
      expired = true
      reject(new Error('Database blocked'))
    }
  })
}
export class DraftStore {
  private db?: IDBDatabase
  private token = ''
  private raw: string | null = null
  private writable = true
  conflicted = false
  recoveredConflict = false
  private queue: Promise<unknown> = Promise.resolve()
  private pending?: Journal
  private journalEnabled = true
  async read(): Promise<Recovery> {
    let snapshot: Snapshot | null = null,
      warning = false,
      journal: Journal | undefined
    // Читаємо аварійну копію навіть тоді, коли IndexedDB недоступна.
    try {
      this.raw = localStorage.getItem(JOURNAL)
      if (this.raw) {
        const j = JSON.parse(this.raw) as Journal
        if (typeof j.base !== 'string' || typeof j.token !== 'string') throw new Error('Invalid journal')
        journal = { ...j, snapshot: parseSnapshot(j.snapshot) }
      }
    } catch {
      warning = true
      this.journalEnabled = false
    }
    let head: Head | undefined, row: Row | undefined
    try {
      this.db = await openDB()
      this.db.onversionchange = () => {
        this.writable = false
        this.db?.close()
      }
      const tx = this.db.transaction(['documents', 'meta'], 'readonly')
      head = (await request(tx.objectStore('meta').get('head'))) as Head | undefined
      row = head
        ? ((await request(tx.objectStore('documents').get(head.id))) as Row | undefined)
        : undefined
    } catch {
      // Без підтвердженого head не можна довести актуальність або безпечно записувати.
      // Дозволяємо явний експорт відновленого тексту, не перезаписуємо джерела.
      this.writable = false
      this.db?.close()
      this.db = undefined
      if (journal) snapshot = journal.snapshot
      else
        try {
          const raw = localStorage.getItem(LEGACY)
          if (raw) snapshot = parseSnapshot(JSON.parse(raw))
        } catch {}
      return { snapshot, warning: true }
    }
    this.token = head?.token || ''
    if (row) {
      try {
        snapshot = parseSnapshot(row.latest)
      } catch {
        warning = true
        try {
          snapshot = parseSnapshot(row.previous)
        } catch {
          this.writable = false
        }
      }
    } else if (head) {
      warning = true
      this.writable = false
    }
    if (journal && this.writable) {
      if (journal.token === this.token) {
        this.clearJournal()
      } else if (journal.base === this.token) {
        snapshot = journal.snapshot
        try {
          await this.commit(journal)
          this.clearJournal()
        } catch {
          warning = true
          this.writable = false
        }
      } else {
        // pagehide іншої вкладки міг залишити в журналі окрему, непідтверджену редакцію.
        // Не дозволяємо їй замінити поточний документ чи заблокувати подальшу роботу.
        try {
          await this.archiveConflict(journal)
          this.clearJournal()
          this.recoveredConflict = true
        } catch {
          warning = true
          this.writable = false
        }
      }
    }
    // Міграція v1 лише за відсутності бази/журналу; оригінал не видаляється.
    if (!head && !snapshot && !journal && this.writable) {
      try {
        const raw = localStorage.getItem(LEGACY)
        if (raw) {
          snapshot = parseSnapshot(JSON.parse(raw))
          await this.write(snapshot)
        }
      } catch {
        warning = true
        this.writable = false
      }
    }
    return { snapshot, warning }
  }
  private async archiveConflict(j: Journal) {
    if (!this.db || !j.token || j.token.length > 100) throw new Error('Invalid recovery key')
    const tx = this.db.transaction(['documents', 'meta'], 'readwrite'),
      finished = done(tx)
    finished.catch(() => {})
    const docs = tx.objectStore('documents')
    try {
      const head = (await request(tx.objectStore('meta').get('head'))) as Head | undefined
      if ((head?.token || '') !== this.token) throw new Error('Concurrent recovery')
      const id = 'conflict-' + j.token
      const copy = { ...j.snapshot, id }
      const existing = (await request(docs.get(id))) as Row | undefined
      if (!existing) docs.add({ id, latest: copy } satisfies Row)
      else if (JSON.stringify(existing.latest) !== JSON.stringify(copy))
        throw new Error('Recovery key already used')
      await finished
    } catch (error) {
      try {
        tx.abort()
      } catch {}
      await finished.catch(() => {})
      throw error
    }
  }
  private clearJournal() {
    try {
      if (localStorage.getItem(JOURNAL) === this.raw) {
        localStorage.removeItem(JOURNAL)
        this.raw = null
      }
    } catch {
      this.journalEnabled = false
    }
  }
  // Журнал синхронний: знімок можна записати під час pagehide, навіть якщо транзакція не завершиться.
  stage(s: Snapshot) {
    if (!this.writable || !this.journalEnabled) return false
    try {
      if (localStorage.getItem(JOURNAL) !== this.raw) {
        this.writable = false
        this.conflicted = true
        return false
      }
      const j: Journal = { base: this.token, token: uniqueId(), snapshot: s }
      const raw = JSON.stringify(j)
      localStorage.setItem(JOURNAL, raw)
      this.raw = raw
      this.pending = j
      return true
    } catch {
      this.journalEnabled = false
      return false
    }
  }
  private async commit(j: Journal) {
    if (!this.db || !this.writable) throw new Error('Storage unavailable')
    const tx = this.db.transaction(['documents', 'meta'], 'readwrite'),
      finished = done(tx)
    // Підписуємося на відмову одразу, включно з CAS abort.
    finished.catch(() => {})
    const meta = tx.objectStore('meta'),
      docs = tx.objectStore('documents')
    try {
      const head = (await request(meta.get('head'))) as Head | undefined
      if ((head?.token || '') !== j.base) {
        this.writable = false
        this.conflicted = true
        throw new Error('Concurrent writer')
      }
      const old = (await request(docs.get(j.snapshot.id))) as Row | undefined
      let previous: Snapshot | undefined
      if (old) {
        try {
          previous = parseSnapshot(old.latest)
        } catch {
          try {
            previous = parseSnapshot(old.previous)
          } catch {}
        }
      }
      docs.put({ id: j.snapshot.id, latest: j.snapshot, previous } satisfies Row)
      meta.put({ key: 'head', token: j.token, id: j.snapshot.id } satisfies Head)
      await finished
      this.token = j.token
    } catch (e) {
      try {
        tx.abort()
      } catch {}
      await finished.catch(() => {})
      throw e
    }
  }
  write(s: Snapshot): Promise<void> {
    // Один потік запису; старе підтвердження не може перезаписати новішу ревізію.
    const action = async () => {
      if (!this.writable) throw new Error('Storage conflict')
      if (!(await this.headMatches())) {
        this.writable = false
        this.conflicted = true
        throw new Error('Concurrent writer')
      }
      // Не замінюємо свіжіший аварійний знімок старим записом із черги.
      const newerPending =
        this.pending &&
        this.pending.snapshot.id === s.id &&
        (this.pending.snapshot.revision > s.revision ||
          (this.pending.snapshot.revision === s.revision &&
            this.pending.snapshot.savedRevision > s.savedRevision))
      const staged = !newerPending && this.stage(s)
      const j = staged ? this.pending! : { base: this.token, token: uniqueId(), snapshot: s }
      await this.commit(j)
      // Не видаляємо новіший аварійний знімок, записаний під час транзакції.
      if (this.pending?.token === j.token) {
        this.pending = undefined
        this.clearJournal()
      } else if (this.pending) {
        const newer = { ...this.pending, base: this.token }
        try {
          if (localStorage.getItem(JOURNAL) === this.raw) {
            const raw = JSON.stringify(newer)
            localStorage.setItem(JOURNAL, raw)
            this.raw = raw
            this.pending = newer
          }
        } catch {
          this.journalEnabled = false
        }
      }
    }
    const result = this.queue.then(action)
    this.queue = result.catch(() => {})
    return result
  }
  // Без запису і без читання текстів документів; викликається лише вручну.
  status() {
    return { database: !!this.db, writable: this.writable, journal: this.journalEnabled }
  }
  async probe(): Promise<boolean> {
    const db = this.db
    if (!db || !this.writable) return false
    await this.queue
    if (db !== this.db || !this.writable) return false
    return this.headMatches()
  }
  private async headMatches() {
    const db = this.db
    if (!db || !this.writable) return false
    const head = (await request(db.transaction('meta', 'readonly').objectStore('meta').get('head'))) as
      Head | undefined
    return (head?.token || '') === this.token
  }
  async list(): Promise<Snapshot[]> {
    if (!this.db) throw new Error('Storage unavailable')
    await this.queue
    const rows = (await request(
      this.db.transaction('documents', 'readonly').objectStore('documents').getAll(),
    )) as Row[]
    const out: Snapshot[] = []
    for (const row of rows) {
      try {
        out.push(parseSnapshot(row.latest))
      } catch {
        try {
          out.push(parseSnapshot(row.previous))
        } catch {}
      }
    }
    return out.sort((a, b) => b.updatedAt - a.updatedAt)
  }
}
