import { pl } from './locale'

export function workspaceMarkup() {
  return `<section class="workspace" aria-label="${pl.workspace}">
    <div class="workspace-tools">
      <label for="paperWidth" class="width-caption" title="${pl.paperWidth}">↔</label>
      <input id="paperWidth" type="range" min="320" max="1600" step="1" value="794" aria-label="${pl.paperWidth}">
      <output id="paperWidthValue" for="paperWidth">794 px</output>
      <button id="paperDefault" type="button" aria-pressed="true" aria-label="${pl.paperDefault}" title="${pl.paperDefault}">↺</button>
      <button id="paperFull" type="button" aria-pressed="false" aria-label="${pl.paperFull}" title="${pl.paperFull}">⛶</button>
    </div>
    <div id="paperTrack" class="paper-track"><div id="paperShell" class="paper-shell">
      <div id="editor" class="paper"></div>
      <div class="paper-grip left" data-side="-1" aria-hidden="true" title="${pl.resizePaper}"></div>
      <div class="paper-grip right" data-side="1" aria-hidden="true" title="${pl.resizePaper}"></div>
    </div></div>
  </section>`
}

export function bindWorkspace() {
  const track = document.getElementById('paperTrack')!
  const shell = document.getElementById('paperShell')!
  const slider = document.getElementById('paperWidth') as HTMLInputElement
  const output = document.getElementById('paperWidthValue')!
  const standard = document.getElementById('paperDefault') as HTMLButtonElement
  const full = document.getElementById('paperFull') as HTMLButtonElement
  let mode: 'standard' | 'full' | 'custom' = 'standard'
  let requested = 794
  const maxWidth = () => {
    const css = getComputedStyle(track)
    return Math.max(1, Math.floor(track.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight)))
  }
  const minWidth = () => Math.min(440, maxWidth())
  const clamp = (n: number) => Math.round(Math.max(minWidth(), Math.min(maxWidth(), n)))
  function render() {
    const max = maxWidth(), min = minWidth()
    const width = clamp(mode === 'full' ? max : mode === 'standard' ? 794 : requested)
    shell.style.width = width + 'px'
    slider.min = String(min)
    slider.max = String(max)
    slider.value = String(width)
    slider.disabled = min === max
    output.textContent = width + ' px'
    standard.setAttribute('aria-pressed', String(mode === 'standard'))
    full.setAttribute('aria-pressed', String(mode === 'full'))
  }
  slider.addEventListener('input', () => { mode = 'custom'; requested = Number(slider.value); render() })
  standard.onclick = () => { mode = 'standard'; render() }
  full.onclick = () => { mode = 'full'; render() }
  for (const grip of shell.querySelectorAll<HTMLElement>('.paper-grip')) {
    let drag: { id: number; x: number; width: number } | null = null
    grip.addEventListener('pointerdown', event => {
      if (event.button !== 0 || !event.isPrimary) return
      event.preventDefault()
      drag = { id: event.pointerId, x: event.clientX, width: shell.getBoundingClientRect().width }
      grip.setPointerCapture(event.pointerId)
      shell.classList.add('resizing')
    })
    grip.addEventListener('pointermove', event => {
      if (!drag || drag.id !== event.pointerId) return
      requested = clamp(drag.width + 2 * Number(grip.dataset.side) * (event.clientX - drag.x))
      mode = 'custom'
      render()
    })
    const stop = () => { drag = null; shell.classList.remove('resizing') }
    grip.addEventListener('pointerup', stop)
    grip.addEventListener('pointercancel', stop)
    grip.addEventListener('lostpointercapture', stop)
  }
  // Налаштування лише вигляду, без зміни документа або його історії.
  new ResizeObserver(render).observe(track)
  render()
}
