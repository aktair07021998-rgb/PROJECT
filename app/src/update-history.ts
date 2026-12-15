import journal from '../../management/CHANGELOG.md?raw'
import { element } from './element'
import { pl } from './locale'

export function historyMarkup() {
  return `<dialog id="historyDialog" aria-labelledby="historyTitle"><h2 id="historyTitle">${pl.historyTitle}</h2><p>${pl.historyOriginal}</p><pre id="historyContent"></pre><div class="save-actions"><button id="historyClose" type="button">${pl.close}</button></div></dialog>`
}

export function bindHistory() {
  const dialog = element<HTMLDialogElement>('historyDialog')
  element('historyContent').textContent = journal
  element('historyOpen').onclick = () => dialog.showModal()
  element('historyClose').onclick = () => dialog.close()
}
