import { element } from './element'
import type { Editor } from '@tiptap/core'
import { chosenStyle } from './typing'
import { pl } from './locale'
export function setupFontPicker(
  select: HTMLSelectElement,
  getEditor: () => Editor,
  apply: (font: string, trigger: HTMLElement) => void,
) {
  const trigger = element('fontPicker'),
    dialog = document.createElement('dialog')
  dialog.id = 'fontPreviewDialog'
  dialog.setAttribute('aria-labelledby', 'fontPreviewTitle')
  dialog.innerHTML =
    '<div class="font-preview-header"><h2 id="fontPreviewTitle"></h2><button type="button" id="fontPreviewClose">×</button></div><p id="fontPreviewNote"></p><div id="fontPreviewList"></div>'
  element('app').append(dialog)
  const list = element('fontPreviewList'),
    close = element('fontPreviewClose'),
    ctx = document.createElement('canvas').getContext('2d'),
    cache = new Map<string, boolean>()
  function available(f: string) {
    if (!f || !ctx) return true
    if (cache.has(f)) return cache.get(f)
    const probe = 'WWiiMM 0123 ĄęЇєҐі'
    let result = false
    for (const generic of ['monospace', 'serif', 'sans-serif']) {
      ctx.font = '32px ' + generic
      const base = ctx.measureText(probe).width
      ctx.font = '32px "' + f + '", ' + generic
      if (Math.abs(ctx.measureText(probe).width - base) > 0.1) {
        result = true
        break
      }
    }
    cache.set(f, result)
    return result
  }

  trigger.addEventListener('mousedown', (e) => e.preventDefault())
  trigger.addEventListener('click', () => {
    const original = getEditor(),
      selection = original.state.selection
    element('fontPreviewTitle').textContent = pl.fontPickerTitle
    element('fontPreviewNote').textContent = pl.fontPickerInfo
    close.setAttribute('aria-label', pl.close)
    close.title = pl.close
    list.replaceChildren()
    const current = chosenStyle(original, 'fontFamily')
    function add(option: HTMLOptionElement) {
      const f = option.value,
        b = document.createElement('button')
      b.type = 'button'
      b.className = 'font-preview-choice'
      b.dataset.font = f
      b.setAttribute('aria-pressed', String(current === f))
      const label = document.createElement('span'),
        sample = document.createElement('span')
      label.className = 'font-preview-name'
      label.textContent = option.textContent
      sample.className = 'font-preview-sample'
      sample.style.fontFamily = f ? '"' + f + '"' : 'Georgia, serif'
      sample.textContent = 'Aa Бб Її Єє Ґґ Ąą Łł Żż 123'
      b.append(label, sample)
      if (!available(f)) {
        const note = document.createElement('span')
        note.className = 'font-preview-fallback'
        note.textContent = pl.fontSubstitute
        b.append(note)
      }
      b.addEventListener('click', () => {
        const editor = getEditor()
        dialog.close()
        trigger.focus({ preventScroll: true })
        if (editor !== original || editor.isDestroyed) return
        if (
          selection &&
          !editor.state.selection.eq(selection) &&
          selection.from <= editor.state.doc.content.size &&
          selection.to <= editor.state.doc.content.size
        )
          editor.view.dispatch(editor.state.tr.setSelection(selection))
        select.value = f
        apply(f, trigger)
        syncFontPicker(editor)
      })
      list.append(b)
    }
    for (const child of select.children) {
      if (child instanceof HTMLOptGroupElement) {
        const heading = document.createElement('h3')
        heading.textContent = child.label
        list.append(heading)
        for (const option of child.children) if (option instanceof HTMLOptionElement) add(option)
      } else if (child instanceof HTMLOptionElement) add(child)
    }
    dialog.showModal()
    list.scrollTop = 0
    close.focus({ preventScroll: true })
  })
  close.addEventListener('click', () => dialog.close())
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) {
      const r = dialog.getBoundingClientRect()
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
        dialog.close()
    }
  })
}
export function syncFontPicker(editor: Editor) {
  const trigger = document.getElementById('fontPicker'),
    label = document.getElementById('fontPickerValue')
  if (!trigger || !label) return
  const f = chosenStyle(editor, 'fontFamily')
  label.textContent = f || pl.fontDefault
  label.style.fontFamily = f ? '"' + f + '"' : 'Georgia, serif'
  trigger.title = f || pl.fontDefault
}

function classifyInfo(draft: string | null, status: string | null, locale: typeof pl) {
  const state: 'unknown' | 'saved' | 'pending' | 'problem' = !draft
    ? 'unknown'
    : draft === locale.draftSaved
      ? 'saved'
      : draft === locale.draftPending
        ? 'pending'
        : 'problem'
  return { state, alert: !!status && ![locale.ready, locale.recovered, locale.unsaved].includes(status) }
}
export function setupCompactInfo() {
  const bar = element('infoBar'),
    toggle = element('infoToggle'),
    draft = element('draftStatus'),
    status = element('status'),
    summary = element('draftSummary')
  function refresh() {
    const next = classifyInfo(draft.textContent, status.textContent, pl)
    summary.dataset.state = next.state
    const key: keyof typeof pl = (
      {
        unknown: 'infoUnknown',
        saved: 'infoSaved',
        pending: 'infoPending',
        problem: 'infoProblem',
      } as const
    )[next.state]
    if (summary.textContent !== pl[key]) summary.textContent = pl[key]
    bar.classList.toggle('info-draft-alert', next.state === 'problem')
    bar.classList.toggle('info-status-alert', next.alert)
    toggle.title = pl.infoToggle
    toggle.setAttribute('aria-label', pl.infoToggle)
  }
  toggle.addEventListener('mousedown', (event) => event.preventDefault())
  toggle.addEventListener('click', () => {
    const expanded = bar.dataset.expanded !== 'true'
    bar.dataset.expanded = String(expanded)
    toggle.setAttribute('aria-expanded', String(expanded))
    toggle.textContent = expanded ? '⌄' : '⌃'
  })
  const observer = new MutationObserver(refresh)
  for (const target of [draft, status])
    observer.observe(target, { childList: true, characterData: true, subtree: true })
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] })
  refresh()
}
