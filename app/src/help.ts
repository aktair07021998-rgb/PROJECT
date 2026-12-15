import { pl } from './locale'
// Короткі підказки не змінюють підписи кнопок і доступні також через довідку на сенсорному екрані.
const hints: Record<string, string> = pl.toolHints
export function helpMarkup() {
  return `<dialog id="helpDialog" aria-labelledby="helpTitle"><h2 id="helpTitle">${pl.helpTitle}</h2><dl id="helpList"></dl><div class="save-actions"><button id="helpClose">${pl.close}</button></div></dialog>`
}
export function bindHelp() {
  const dialog = document.getElementById('helpDialog') as HTMLDialogElement
  const list = document.getElementById('helpList')!
  for (const [id, hint] of Object.entries(hints)) {
    const control = document.getElementById(id)
    if (!control) continue
    control.title = hint
    const term = document.createElement('dt'),
      desc = document.createElement('dd')
    term.textContent =
      control.getAttribute('aria-label') ||
      control.closest('label')?.firstChild?.textContent?.trim() ||
      control.textContent?.trim() ||
      id
    // Select.textContent містить усі варіанти, тому використовуємо явний підпис.
    if (id === 'font') term.textContent = pl.font
    if (id === 'size') term.textContent = pl.size
    if (id === 'align') term.textContent = pl.alignment
    desc.textContent = hint
    list.append(term, desc)
  }
  document.getElementById('helpOpen')!.onclick = () => dialog.showModal()
  document.getElementById('helpClose')!.onclick = () => dialog.close()
}
