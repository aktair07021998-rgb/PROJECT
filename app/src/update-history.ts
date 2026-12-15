import journal from '../../management/CHANGELOG.md?raw'
import { element } from './element'
import { pl } from './locale'

export function historyMarkup() {
  return `<dialog id="historyDialog" aria-labelledby="historyTitle"><h2 id="historyTitle">${pl.historyTitle}</h2><p>${pl.historyOriginal}</p><div id="historyContent" lang="uk"></div><div class="save-actions"><button id="historyClose" type="button">${pl.close}</button></div></dialog>`
}

export function bindHistory() {
  const dialog = element<HTMLDialogElement>('historyDialog')
  const content = element('historyContent')
  element('historyOpen').onclick = () => {
    // Готуємо довгий журнал лише на запит, останній запис відкрито першим.
    if (!content.childElementCount) {
      for (const section of journal.split(/^## /m).slice(1).reverse()) {
        const [heading, ...lines] = section.trim().split('\n')
        const item = document.createElement('details')
        const title = document.createElement('summary')
        const notes = document.createElement('div')
        title.textContent = heading
        notes.className = 'notes'
        notes.textContent = lines.join('\n').trim().replace(/^- /gm, '• ').replace(/^### /gm, '')
        item.open = !content.childElementCount
        item.append(title, notes)
        content.append(item)
      }
    }
    dialog.showModal()
  }
  element('historyClose').onclick = () => dialog.close()
}
