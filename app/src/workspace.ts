import { icon } from './icons'
import type { Editor } from '@tiptap/core'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { pageDecorationKey } from './editor'
import { pl } from './locale'
import { pageEdges, pageSizes, pageDimensions, parsePage, type PageSettings } from './document'
import { element } from './element'
type BreakSpec = { pos: number; height: number }
type MeasuredLine = { pos: number; top: number; bottom: number; center: number; start: number; end: number }
export function pageOptions() {
  return (
    Object.entries(pageSizes)
      .map(
        ([k, [w, h]]) => `<option value="${k}">${k === 'LETTER' ? 'Letter' : k} · ${w} × ${h} mm</option>`,
      )
      .join('') + `<option value="CUSTOM">${pl.pageCustom}</option>`
  )
}
export function workspaceMarkup() {
  return `<section class="workspace" aria-label="${pl.workspace}">
  <div class="workspace-tools page-tools">
    <div class="page-tool-group page-format-group"><div class="page-choice"><span id="pageChoiceLabel" aria-hidden="true"></span>${icon('down')}<select id="quickPageSize" aria-label="${pl.pageSize}" title="${pl.pageSize}">${pageOptions()}</select></div>
    <button id="pageText" type="button" aria-label="${pl.pageTextMode}" title="${pl.pageTextMode}" aria-pressed="false">${icon('text')}<span class="long-label">${pl.pageTextShort}</span></button><button id="pageFit" type="button" aria-pressed="true" aria-label="${pl.pageFit}">${icon('fit')}<span class="long-label">${pl.pageFit}</span></button></div>
    <div class="page-tool-group page-zoom-group"><button id="pageMinus" type="button" title="${pl.pageZoomOut}" aria-label="${pl.pageZoomOut}">−</button><output id="pageScale" aria-label="${pl.pageScaleLabel}" aria-live="off">100%</output><button id="pagePlus" type="button" title="${pl.pageZoomIn}" aria-label="${pl.pageZoomIn}">+</button><button id="pageActual" type="button" aria-label="${pl.pageActual}" title="${pl.pageActual}" aria-pressed="false">1:1</button>
    <button id="paperTheme" type="button" aria-pressed="false" aria-label="${pl.lightPaper}" title="${pl.lightPaper}">${icon('sun')}${icon('moon')}</button>
    <details class="page-info"><summary aria-label="${pl.pageInfo}" title="${pl.pageInfo}">${icon('info')}</summary><p id="pageModeNote" class="page-flow-note">${pl.pageFlow}</p></details></div>
  </div>
  <div id="paperTrack" class="paper-track"><div id="paperStage" class="paper-stage"><div id="paperShell" class="paper-shell"><div id="pageSheets" aria-hidden="true"></div><div id="editor" class="paper"></div></div></div></div>
</section>`
}
export function bindWorkspace(
  getPage: () => PageSettings,
  setPage: (p: PageSettings) => void,
  getEditor: () => Editor,
) {
  const track = element('paperTrack'),
    stage = element('paperStage'),
    shell = element('paperShell'),
    select = element<HTMLSelectElement>('quickPageSize'),
    fit = element('pageFit'),
    actual = element('pageActual'),
    scaleLabel = element('pageScale'),
    sheets = element('pageSheets'),
    textMode = element('pageText'),
    note = element('pageModeNote')
  let writing = matchMedia('(max-width: 600px)').matches,
    readingScale = 1,
    fitMode = true,
    zoom = 1,
    scale = 1,
    frame = 0,
    lastDoc: Editor['state']['doc'] | null = null,
    lastEditor: Editor | null = null,
    lastLayout = '',
    lastCount = 1,
    approx = false,
    lastDecor = ''
  const px = 96 / 25.4,
    gap = 24
  function updateCount() {
    element('pageCount').textContent = pl.pageCount + ' ≈ ' + lastCount
    element('pageCount').title = approx ? pl.pageApprox : pl.pageFlow
  }
  let sheetKey = ''
  function renderSheets(p: PageSettings, h: number, count: number) {
    const signature = [h, count, p.guides, p.numbers].join(':')
    if (signature === sheetKey) return
    sheetKey = signature
    const frag = document.createDocumentFragment()
    for (let i = 0; i < count; i++) {
      const sheet = document.createElement('div')
      sheet.className = 'plc-sheet'
      sheet.style.top = i * (h + gap) + 'px'
      sheet.style.height = h + 'px'
      if (p.guides) {
        const guide = document.createElement('div')
        guide.className = 'plc-guide'
        sheet.append(guide)
      }
      if (p.numbers) {
        const num = document.createElement('span')
        num.className = 'plc-number'
        num.textContent = String(i + 1)
        sheet.append(num)
      }
      frag.append(sheet)
    }
    sheets.replaceChildren(frag)
  }
  function decorations(editor: Editor, specs: BreakSpec[]) {
    const key = specs.map((x) => x.pos + ':' + Math.round(x.height * 100)).join(';')
    if (
      lastEditor === editor &&
      lastDoc === editor.state.doc &&
      key === lastDecor &&
      pageDecorationKey.getState(editor.state)?.find().length === specs.length
    )
      return
    if (!specs.length && !pageDecorationKey.getState(editor.state)?.find().length) {
      lastDecor = key
      return
    }
    lastDecor = key
    const set = DecorationSet.create(
      editor.state.doc,
      specs.map((x) =>
        Decoration.widget(
          x.pos,
          () => {
            const el = document.createElement('span')
            el.className = 'plc-break'
            el.style.height = x.height + 'px'
            el.contentEditable = 'false'
            el.setAttribute('aria-hidden', 'true')
            return el
          },
          { key: 'plc-' + x.pos + '-' + x.height.toFixed(2), side: -1, ignoreSelection: true },
        ),
      ),
    )
    editor.view.dispatch(editor.state.tr.setMeta(pageDecorationKey, set).setMeta('addToHistory', false))
  }
  // Вимірюємо рядки у копії без візуальних розривів, незалежно від масштабу.

  function measure(editor: Editor, p: PageSettings, w: number, h: number) {
    const original = editor.view.dom,
      clone = original.cloneNode(true) as HTMLElement,
      pairs = new WeakMap()
    function pair(a: Node, b: Node) {
      pairs.set(b, a)
      for (let i = 0; i < a.childNodes.length; i++) pair(a.childNodes[i], b.childNodes[i])
    }
    pair(original, clone)
    clone.querySelectorAll('.plc-break').forEach((el) => el.remove())
    clone.removeAttribute('contenteditable')
    clone.removeAttribute('id')
    clone.classList.add('plc-measure')
    Object.assign(clone.style, {
      width: w + 'px',
      padding: `${p.top * px}px ${p.right * px}px ${p.bottom * px}px ${p.left * px}px`,
      minHeight: '0px',
      height: 'auto',
    })
    document.body.append(clone)
    const base = clone.getBoundingClientRect().top,
      top = p.top * px,
      bottom = p.bottom * px,
      usable = h - top - bottom,
      step = h + gap
    let shift = 0,
      page = 0,
      warning = false
    const specs: BreakSpec[] = [],
      range = document.createRange()
    function endOfPage() {
      return page * step + h - bottom
    }
    function advance(pos: number, y: number) {
      const amount = (page + 1) * step + top - y
      if (amount <= 0) {
        warning = true
        return
      }
      specs.push({ pos, height: amount })
      shift += amount
      page++
    }
    function posAt(n: Node, i: number) {
      return editor.view.posAtDOM(pairs.get(n), i, 1)
    }
    function lineRects(el: HTMLElement) {
      const lines: MeasuredLine[] = []
      const cs = getComputedStyle(el),
        lineHeight = parseFloat(cs.lineHeight) || 28
      let line: MeasuredLine | null = null
      function add(rect: DOMRect, pos: number) {
        if (!rect.height) return
        const y = rect.top - base,
          b = rect.bottom - base,
          center = (y + b) / 2
        if (!line || center >= line.center + Math.max(3, Math.min(lineHeight * 0.52, (b - y) * 0.65))) {
          line = { pos, top: y, bottom: b, center, start: y, end: b }
          lines.push(line)
        } else {
          line.top = Math.min(line.top, y)
          line.bottom = Math.max(line.bottom, b)
          line.center = (line.top + line.bottom) / 2
        }
      }
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT)
      let n
      while ((n = walker.nextNode())) {
        if (n instanceof Element) {
          if (n.tagName === 'BR' && !n.classList.contains('ProseMirror-trailingBreak')) {
            range.selectNode(n)
            add(
              range.getBoundingClientRect(),
              editor.view.posAtDOM(
                pairs.get(n.parentNode!),
                Array.prototype.indexOf.call(pairs.get(n.parentNode!).childNodes, pairs.get(n)),
                1,
              ),
            )
          }
          continue
        }
        if (!(n instanceof Text)) continue
        const len = n.length
        let i = 0
        while (i < len) {
          range.setStart(n, i)
          range.setEnd(n, i + 1)
          const r = range.getBoundingClientRect()
          add(r, posAt(n, i))
          let lo = i + 1,
            hi = len
          while (lo < hi) {
            const mid = (lo + hi) >> 1
            range.setStart(n, mid)
            range.setEnd(n, mid + 1)
            const rr = range.getBoundingClientRect()
            if (Math.abs(rr.top - r.top) < 0.6) lo = mid + 1
            else hi = mid
          }
          i = Math.max(i + 1, lo)
        }
      }
      const rect = el.getBoundingClientRect(),
        start = rect.top - base,
        end = rect.bottom - base
      if (!lines.length)
        lines.push({
          pos: posAt(el, 0),
          start,
          end,
          top: start,
          bottom: start + lineHeight,
          center: start + lineHeight / 2,
        })
      // Межа між сусідніми рядками проходить посередині проміжку.

      for (let j = 0; j < lines.length; j++) {
        const ln = lines[j],
          prev = lines[j - 1],
          next = lines[j + 1]
        ln.start = prev ? (prev.bottom + ln.top) / 2 : start
        ln.end = next
          ? (ln.bottom + next.top) / 2
          : Math.min(end, Math.max(ln.bottom, ln.top + Math.max(0, lineHeight - (ln.bottom - ln.top)) / 2))
      }
      return { lines, start, end }
    }
    try {
      for (const el of clone.querySelectorAll('p')) {
        // Для абзацу, що повністю вміщується, межі окремих рядків не потрібні.
        if (el.getBoundingClientRect().bottom - base + shift <= endOfPage() + 0.25) continue
        const { lines } = lineRects(el)
        let firstPos = posAt(el, 0) - 1
        // Маркер списку залишається з першим абзацом.
        if (el.parentElement?.tagName === 'LI' && el.parentElement.firstElementChild === el)
          firstPos = posAt(el.parentElement, 0) - 1
        for (let j = 0; j < lines.length; j++) {
          const ln = lines[j]
          const y = ln.start + shift
          const lineEnd = ln.end + shift
          if (lineEnd <= endOfPage() + 0.25) continue
          if (ln.end - ln.start > usable) {
            warning = true
            continue
          }
          const pos = j === 0 ? firstPos : ln.pos
          if (
            y > page * step + top + 0.25 &&
            pos >= 0 &&
            (!specs.length || pos > specs[specs.length - 1].pos)
          )
            advance(pos, y)
          else if (lineEnd > endOfPage() + 0.25) warning = true
        }
      }
      return { specs, count: Math.max(1, page + 1), warning }
    } finally {
      clone.remove()
    }
  }
  function sync(force = false) {
    const p = getPage(),
      [wm, hm] = pageDimensions(p),
      width = wm * px,
      height = hm * px
    if (select.value !== p.size) select.value = p.size
    const label = element('pageChoiceLabel')
    const short = p.size === 'CUSTOM' ? pl.shortCustom : p.size === 'LETTER' ? 'Letter' : p.size
    if (label.textContent !== short) label.textContent = short
    select.title = pl.pageSize + ' · ' + wm + ' × ' + hm + ' mm'
    shell.style.width = writing ? '100%' : width + 'px'
    shell.style.setProperty('--sheet-height', height + 'px')
    for (const edge of pageEdges) shell.style.setProperty('--sheet-' + edge, p[edge] * px + 'px')
    const editor = getEditor()
    if (editor.view.composing) return
    const layout = JSON.stringify(p) + ':' + writing
    if (
      editor &&
      !editor.isDestroyed &&
      (force || lastDoc !== editor.state.doc || layout !== lastLayout || editor !== lastEditor)
    ) {
      const result = measure(editor, p, width, height)
      decorations(editor, writing ? [] : result.specs)
      lastDoc = editor.state.doc
      lastEditor = editor
      lastLayout = layout
      lastCount = result.count
      approx = result.warning
      renderSheets(p, height, lastCount)
    }
    track.classList.toggle('writing-mode', writing)
    textMode.setAttribute('aria-pressed', String(writing))
    note.textContent = (writing ? pl.pageTextNote : pl.pageFlow) + ' ' + pl.paperHint
    if (writing) {
      scale = 1
      shell.style.width = '100%'
      shell.style.height = 'auto'
      shell.style.transform = 'none'
      stage.style.width = '100%'
      stage.style.height = 'auto'
      track.style.setProperty('--reading-scale', String(readingScale))
      track.classList.toggle('reading-zoom', readingScale !== 1)
      scaleLabel.textContent = Math.round(readingScale * 100) + '%'
      fit.setAttribute('aria-pressed', 'false')
      actual.setAttribute('aria-pressed', 'false')
      updateCount()
      return
    }
    const desired = fitMode ? Math.min(1, Math.max(1, track.clientWidth - 2) / width) : zoom
    scale = desired
    const total = lastCount * height + (lastCount - 1) * gap
    shell.style.setProperty('--stack-height', total + 'px')
    shell.style.height = Math.max(total, element('editor').scrollHeight) + 'px'
    shell.style.transform = 'scale(' + scale + ')'
    stage.style.width = width * scale + 'px'
    stage.style.height = Math.max(total, element('editor').scrollHeight) * scale + 'px'
    scaleLabel.textContent = Math.round(scale * 100) + '%'
    fit.setAttribute('aria-pressed', String(fitMode))
    actual.setAttribute('aria-pressed', String(!fitMode && zoom === 1))
    updateCount()
  }
  function schedule() {
    if (!frame)
      frame = requestAnimationFrame(() => {
        frame = 0
        sync()
      })
  }
  select.onchange = () => {
    const requested = select.value
    if (select.value === 'CUSTOM') {
      select.value = getPage().size
      element('pageOpen').click()
      element<HTMLSelectElement>('pageSize').value = 'CUSTOM'
      element('pageSize').dispatchEvent(new Event('change'))
      return
    }
    try {
      setPage(parsePage({ ...getPage(), size: select.value }))
    } catch {
      select.value = getPage().size
      element('pageOpen').click()
      element<HTMLSelectElement>('pageSize').value = requested
      element('pageSize').dispatchEvent(new Event('change'))
    }
    sync()
  }
  textMode.onclick = () => {
    if (writing) readingScale = 1
    writing = true
    sync()
    track.scrollLeft = 0
  }
  fit.onclick = () => {
    writing = false
    fitMode = true
    sync()
    track.scrollLeft = 0
  }
  actual.onclick = () => {
    writing = false
    fitMode = false
    zoom = 1
    sync()
  }
  function adjust(n: number) {
    if (writing) {
      readingScale = Math.max(.8, Math.min(2, Math.round((readingScale + n) * 10) / 10))
      sync()
      return
    }
    zoom = Math.max(0.15, Math.min(2, Math.round((scale + n) * 100) / 100))
    fitMode = false
    sync()
  }
  element('pageMinus').onclick = () => adjust(-0.1)
  element('pagePlus').onclick = () => adjust(0.1)
  element('editor').addEventListener('compositionend', schedule)
  new ResizeObserver(schedule).observe(track)
  new ResizeObserver(schedule).observe(element('editor'))
  new MutationObserver(schedule).observe(element('editor'), {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: ['style', 'class'],
  })
  document.fonts?.ready.then(() => sync(true))
  sync()
  return sync
}
