import { chooseEncoding } from './encoding'
import type { Editor, JSONContent } from '@tiptap/core'
import { createEditor } from './editor'
import { plainDocument, samePage, type PageSettings } from './document'
import { bindSave, bindPageTools } from './save'
import { importWord } from './word-import'
import { importMarkdown } from './markdown'
import { readTextFile, uncertainText } from './import-quality'
import { openPdf, isPdf } from './pdf-import'
import { parseSnapshot, type Snapshot } from './revision'
import { DraftStore } from './storage'
import { DocumentSession } from './lifecycle'
import {
  mount,
  bindLanguage,
  bindFormatting,
  renderFormatting,
  renderCount,
  bindSystemCenter,
  type SystemView,
} from './interface'
import { element } from './element'
import { bindWorkspace } from './workspace'
import { pl, language, locale } from './locale'

export async function start() {
  document.documentElement.lang = language
  document.title = pl.title
  const started = performance.now(),
    health = new SystemHealth()
  // Тільки коди подій; не зберігаємо повідомлення винятків, URL, стек або документ.
  window.addEventListener('error', () => health.record('runtime'))
  window.addEventListener('unhandledrejection', () => health.record('promise'))
  const root = element('app')
  root.textContent = pl.loading
  const store = new DraftStore(),
    session = new DocumentSession()
  let recovered: Snapshot | null = null,
    storageAvailable = true,
    warning = false
  try {
    const r = await store.read()
    recovered = r.snapshot
    warning = r.warning
  } catch {
    storageAvailable = false
    warning = true
    health.record('storage')
  }
  try {
    mount(root)
    const name = element<HTMLInputElement>('name'),
      status = element('status'),
      file = element<HTMLInputElement>('file'),
      draft = element('draftStatus')
    const replaceDialog = element<HTMLDialogElement>('replaceDialog'),
      recoveryDialog = element<HTMLDialogElement>('recoveryDialog')
    let needsDraft = false
    let active: Editor,
      timer: number | undefined,
      localSaved = false,
      sequence = 0,
      switching = false

    let pending: (() => void) | undefined, afterSave: (() => void) | undefined
    const snapshot = (): Snapshot => ({
      ...session.snapshot(name.value, active),
      ...(name.dataset.autoName === 'true' && name.value === pl.untitled ? { autoName: true } : {}),
    })
    const fileState = element('fileState')
    function state() {
      fileState.textContent = session.dirty ? pl.fileDirty : pl.fileClean
    }
    const flush = async (): Promise<boolean> => {
      if (timer !== undefined) {
        clearTimeout(timer)
        timer = undefined
      }
      if (!storageAvailable) {
        draft.textContent = pl.draftError
        health.record('storage')
        return false
      }
      const started = performance.now()
      const s = snapshot(),
        ticket = ++sequence
      draft.textContent = pl.draftPending
      try {
        await store.write(s)
        health.lastSave = performance.now() - started
        if (
          ticket === sequence &&
          session.revision.id === s.id &&
          session.revision.revision === s.revision
        ) {
          localSaved = true
          needsDraft = false
          draft.textContent = pl.draftSaved
        }
        return true
      } catch {
        health.record('storage')
        if (ticket === sequence) {
          localSaved = false
          draft.textContent = store.conflicted ? pl.draftConflict : pl.draftError
        }
        return false
      }
    }
    const changed = () => {
      session.change()
      needsDraft = true
      sequence++
      localSaved = false
      status.textContent = pl.unsaved
      state()
      draft.textContent = storageAvailable ? pl.draftPending : pl.draftError
      if (timer !== undefined) clearTimeout(timer)
      timer = window.setTimeout(() => void flush(), 650)
    }
    let renderQueued = false
    const onState = () => {
      if (renderQueued) return
      renderQueued = true
      queueMicrotask(() => {
        renderQueued = false
        if (active && !active.isDestroyed) {
          renderFormatting(active)
          renderCount(active)
        }
      })
    }
    active = createEditor(element('editor'), changed, onState)
    // Створюємо нове представлення окремо. Якщо побудова не вдалася,
    // попередній редактор, виділення й історія ще на місці.
    function prepareEditor(content: JSONContent) {
      const prepared = createEditor(document.createElement('div'), changed, onState, content)
      const expected = prepared.schema.nodeFromJSON(content)
      if (!prepared.state.doc.eq(expected)) {
        prepared.destroy()
        throw Error('document')
      }
      return prepared
    }
    function activate(prepared: Editor) {
      const previous = active
      element('editor').append(prepared.view.dom)
      prepared.view.updateRoot()
      active = prepared
      previous.destroy()
    }
    if (recovered) {
      try {
        session.validate(active, recovered.content)
        const prepared = prepareEditor(recovered.content)
        session.restore(recovered)
        name.value = recovered.autoName ? pl.untitled : recovered.title
        name.dataset.autoName = String(!!recovered.autoName)
        activate(prepared)
        localSaved = !warning
        status.textContent = pl.recovered
        draft.textContent = warning ? pl.recoveryWarning : pl.draftSaved
      } catch {
        warning = true
        storageAvailable = false
        recovered = null
        session.reset()
        name.value = pl.untitled
        if (active.isDestroyed) active = createEditor(element('editor'), changed, onState)
      }
    }
    if (warning) {
      draft.textContent = pl.recoveryWarning
      health.record('recovery')
    }
    if (store.recoveredConflict) status.textContent = pl.recoveredConflict
    bindFormatting(() => active)
    renderFormatting(active)
    renderCount(active)
    state()
    function changePage(page: PageSettings) {
      if (!samePage(session.page, page)) {
        session.page = page
        changed()
      }
      syncPage()
    }
    const syncPage = bindWorkspace(
      () => session.page,
      changePage,
      () => active,
    )
    bindLanguage(
      () => active,
      () => syncPage(),
    )
    bindPageTools(
      () => session.page,
      changePage,
      snapshot,
      (message) => {
        status.textContent = message
      },
      (code) => health.record(code),
    )
    name.addEventListener('input', () => {
      name.dataset.autoName = 'false'
      changed()
    })
    let opened = 0
    async function replace(
      content: JSONContent,
      title: string,
      restored?: Snapshot,
      page?: PageSettings,
      autoName = false,
    ) {
      if (switching) return
      const ticket = ++opened
      try {
        // Не відкриваємо документ, який локальне сховище потім не зможе прочитати.
        parseSnapshot(session.revision.snapshot(title, content, restored?.page ?? page))
        session.validate(active, content)
      } catch {
        health.record('document')
        status.textContent = pl.openError
        return
      }
      switching = true
      const before = session.generation
      // Перш ніж змінити документ, спробувати завершити його локальний запис.
      // Явна відмова від файлового збереження не стирає наявні локальні копії.
      if ((session.dirty || localSaved || needsDraft) && !(await flush())) {
        switching = false
        status.textContent = store.conflicted ? pl.draftConflict : pl.draftError
        return
      }
      if (ticket !== opened || session.generation !== before) {
        switching = false
        status.textContent = pl.changedDuringSwitch
        return
      }
      try {
        const prepared = prepareEditor(content)
        if (restored) session.restore(restored)
        else session.reset(page)
        activate(prepared)
      } catch {
        switching = false
        health.record('document')
        status.textContent = pl.openError
        return
      }
      sequence++
      name.value = title
      name.dataset.autoName = String(autoName)
      syncPage()
      needsDraft = true
      localSaved = false
      status.textContent = restored ? pl.recovered : pl.ready
      state()
      renderFormatting(active)
      renderCount(active)
      // Tiptap commands.focus() вдруге активує редактор у наступному кадрі.
      // Якщо користувач уже перейшов до назви, його ввід потрапить у документ.
      active.view.focus()
      active.commands.scrollIntoView()
      switching = false
      void flush()
    }
    function requestReplace(action: () => void) {
      if (switching) return
      if (!session.dirty) {
        action()
        return
      }
      pending = action
      replaceDialog.showModal()
    }
    element('replaceCancel').onclick = () => {
      pending = undefined
      replaceDialog.close()
    }
    replaceDialog.addEventListener('cancel', () => {
      pending = undefined
    })
    element('replaceDiscard').onclick = () => {
      const action = pending
      pending = undefined
      replaceDialog.close()
      action?.()
    }
    element('replaceSave').onclick = () => {
      afterSave = pending
      pending = undefined
      replaceDialog.close()
      element<HTMLButtonElement>('save').click()
    }
    element<HTMLButtonElement>('new').onclick = () =>
      requestReplace(() => void replace(plainDocument(''), pl.untitled, undefined, undefined, true))
    element<HTMLButtonElement>('open').onclick = () => file.click()
    file.onchange = async () => {
      const selected = file.files?.[0]
      file.value = ''
      if (!selected) return
      const before = session.generation
      const ticket = ++opened
      function stale() {
        if (ticket !== opened) return true
        if (session.generation === before) return false
        status.textContent = pl.changedDuringSwitch
        return true
      }
      if (isPdf(selected)) {
        await openPdf(selected, (content) => {
          if (stale()) return
          requestReplace(() => void replace(content,
            selected.name.replace(/\.pdf$/i, '').slice(0, 100) || pl.untitled))
        })
        return
      }
      const word = /\.docx$/i.test(selected.name)
      const markdown = /\.(md|markdown)$/i.test(selected.name) || selected.type === 'text/markdown'
      if (!word && !markdown && !/\.txt$/i.test(selected.name)) {
        health.record('document')
        status.textContent = pl.openError
        return
      }
      if (selected.size > (word ? 5 : 1) * 1024 * 1024) {
        status.textContent = pl.tooLarge
        return
      }
      try {
        let text = ''
        if (!word) {
          const bytes = new Uint8Array(await selected.arrayBuffer())
          const decoded = await readTextFile(bytes)
          if (stale()) return
          if (decoded.uncertain || uncertainText(decoded.text)) {
            const chosen = await chooseEncoding(bytes)
            if (chosen === null || stale()) return
            text = chosen
          } else text = decoded.text
          // Обмеження сховища у 100 000 вузлів до створення великого масиву абзаців.
          if ((text.match(/\r\n?|\n/g)?.length ?? 0) >= 99999) {
            status.textContent = pl.tooLarge
            return
          }
        }
        const result = word
          ? await importWord(selected)
          : markdown ? { ...importMarkdown(text), page: undefined }
          : { content: plainDocument(text), limited: false, page: undefined }
        if (stale()) return
        session.validate(active, result.content)
        if (result.limited && !window.confirm(markdown ? pl.markdownLimited : pl.importLimited)) return
        requestReplace(
          () =>
            void replace(
              result.content,
              selected.name.replace(/\.(txt|docx|md|markdown)$/i, '').slice(0, 100),
              undefined,
              result.page,
            ),
        )
      } catch (e) {
        if (stale()) return
        health.record('document')
        status.textContent =
          e instanceof Error && e.message === 'unsupported' ? pl.unsupportedWord : pl.openError
      }
    }
    element('recoveryClose').onclick = () => recoveryDialog.close()
    element('recoveryOpen').onclick = async () => {
      const list = element('recoveryList')
      list.replaceChildren()
      recoveryDialog.showModal()
      try {
        if (session.dirty) await flush()
        const entries = await store.list()
        if (!recoveryDialog.open) return
        if (!entries.length) list.textContent = pl.noDrafts
        for (const s of entries) {
          const button = document.createElement('button')
          button.type = 'button'
          button.className = 'recovery-item'
          const title = document.createElement('strong')
          title.textContent =
            (s.id.startsWith('conflict-') ? pl.otherTab + ' · ' : '') + (s.autoName ? pl.untitled : s.title || pl.untitled)
          const date = document.createElement('small')
          date.textContent = new Date(s.updatedAt).toLocaleString(locale)
          button.append(title, date)
          button.disabled = s.id === session.revision.id
          button.onclick = () => {
            recoveryDialog.close()
            requestReplace(() => void replace(s.content, s.autoName ? pl.untitled : s.title, s, undefined, !!s.autoName))
          }
          list.append(button)
        }
      } catch {
        health.record('storage')
        list.textContent = pl.draftError
      }
    }
    bindSave(
      () => name.value,
      (message) => {
        status.textContent = message
      },
      snapshot,
      (s, format) => {
        if (format === 'docx' && session.confirm(s)) {
          state()
          needsDraft = true
          void flush()
          const action = afterSave
          afterSave = undefined
          if (action) {
            const savedAt = session.generation
            window.setTimeout(() => {
              if (savedAt === session.generation) action()
              else status.textContent = pl.changedDuringSwitch
            }, 0)
          }
        } else if (afterSave) status.textContent = pl.fullSaveRequired
      },
      () => {
        afterSave = undefined
      },
      (code) => health.record(code),
    )
    let checking: Promise<string> | undefined
    bindSystemCenter(
      () => health.view(store, active, storageAvailable),
      () => {
        if (checking) return checking
        checking = (async () => {
          // Лише ручна перевірка, без запису у сховище чи змін документа.
          try {
            active.state.doc.check()
            session.validate(active, active.getJSON())
            if (!storageAvailable || !(await store.probe())) throw new Error('probe')
            return pl.systemCheckOK
          } catch {
            health.record('diagnostics')
            return pl.systemCheckFailed
          }
        })().finally(() => {
          checking = undefined
        })
        return checking
      },
      () => health.clear(),
    )
    health.startup = performance.now() - started
    function emergency() {
      if (needsDraft)
        try {
          store.stage(snapshot())
        } catch {}
    }
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        emergency()
        if (timer !== undefined) void flush()
      }
    })
    window.addEventListener('pagehide', emergency)
    window.addEventListener('beforeunload', (event) => {
      emergency()
      if (session.dirty) {
        event.preventDefault()
        event.returnValue = ''
      }
    })
  } catch {
    health.record('startup')
    root.textContent = pl.startupError
  }
}

type SystemCode = keyof typeof pl.systemCodes
class SystemHealth {
  startup?: number
  lastSave?: number
  private events: { code: SystemCode; at: number; count: number }[] = []
  record(code: SystemCode) {
    const at = Date.now(),
      last = this.events.at(-1)
    if (last?.code === code) {
      last.count = Math.min(999999, last.count + 1)
      last.at = at
    } else {
      if (this.events.length === 32) this.events.shift()
      this.events.push({ code, at, count: 1 })
    }
  }
  clear() {
    this.events.length = 0
  }
  view(store: DraftStore, editor: Editor, available: boolean): SystemView {
    const s = store.status(),
      ready = available && s.database && s.writable
    // API пам'яті необов'язковий, це лише JS heap браузера, не RAM процесу.
    const bytes = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory
      ?.usedJSHeapSize
    const ms = (n?: number) => (n === undefined ? pl.systemNotMeasured : Math.round(n) + ' ms')
    return {
      summary: ready && !this.events.length && s.journal ? pl.systemReady : pl.systemWarning,
      modules: [
        [pl.coreNames.system, pl.systemReady],
        [pl.coreNames.editor, editor.isDestroyed ? pl.systemUnavailable : pl.systemReady],
        [pl.coreNames.document, pl.systemIdle],
        [
          pl.coreNames.storage,
          !available || !s.database
            ? pl.systemUnavailable
            : s.writable
              ? pl.systemReady
              : pl.systemReadOnly,
        ],
        [pl.systemJournalStatus, s.journal ? pl.systemReady : pl.systemUnavailable],
        [pl.coreNames.interface, pl.systemReady],
        [pl.coreNames.management, pl.systemNotImplemented],
      ],
      metrics: [
        [pl.systemStart, ms(this.startup)],
        [pl.systemSave, ms(this.lastSave)],
        [
          pl.systemHeap,
          typeof bytes === 'number' && Number.isFinite(bytes)
            ? (bytes / 1048576).toFixed(2) + ' MiB'
            : pl.systemUnsupported,
        ],
      ],
      events: this.events
        .slice()
        .reverse()
        .map(
          (e) =>
            new Date(e.at).toLocaleTimeString(locale) +
            ' · ' +
            pl.systemCodes[e.code] +
            (e.count > 1 ? ' ×' + e.count : ''),
        ),
    }
  }
}
