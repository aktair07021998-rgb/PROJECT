import { test, expect } from '@playwright/test'
test('Міграція v1 з форматуванням і збереженням оригіналу', async ({ page }) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem('project-editor.draft.v1'))
      localStorage.setItem(
        'project-editor.draft.v1',
        JSON.stringify({
          schemaVersion: 1,
          id: 'old-draft',
          revision: 3,
          savedRevision: 0,
          title: 'Stara modlitwa',
          content: {
            type: 'doc',
            content: [
              {
                type: 'paragraph',
                content: [{ type: 'text', text: 'Stary tekst', marks: [{ type: 'bold' }] }],
              },
            ],
          },
        }),
      )
  })
  await page.goto('/')
  await expect(page.locator('.tiptap strong')).toHaveText('Stary tekst')
  await expect(page.locator('#name')).toHaveValue('Stara modlitwa')
  expect(await page.evaluate(() => localStorage.getItem('project-editor.draft.v1'))).not.toBeNull()
  await page.on('dialog', (d) => d.accept())
  await page.reload()
  await expect(page.locator('.tiptap strong')).toHaveText('Stary tekst')
})
test('Два документи в локальній базі, відкриття попередньої копії', async ({ page }) => {
  await page.goto('/')
  await page.locator('#name').fill('Pierwszy')
  await page.locator('.tiptap').fill('Pierwsza treść')
  await expect(page.locator('#draftStatus')).toContainText('Kopia robocza zapisana')
  await page.locator('#new').click()
  await page.locator('#replaceDiscard').click()
  await expect(page.locator('.tiptap')).toHaveText('')
  await page.locator('#name').fill('Drugi')
  await page.locator('.tiptap').fill('Druga treść')
  await expect(page.locator('#draftStatus')).toContainText('Kopia robocza zapisana')
  await page.locator('#recoveryOpen').click()
  await page.locator('#recoveryList button').filter({ hasText: 'Pierwszy' }).click()
  await page.locator('#replaceDiscard').click()
  await expect(page.locator('.tiptap')).toHaveText('Pierwsza treść')
  await page.locator('#recoveryOpen').click()
  await expect(page.locator('#recoveryList button').filter({ hasText: 'Drugi' })).toBeVisible()
})
test('Журнал: негайне перезавантаження до debounce', async ({ page }) => {
  await page.goto('/')
  await page.locator('.tiptap').fill('Natychmiast')
  page.on('dialog', (d) => d.accept())
  await page.reload()
  await expect(page.locator('.tiptap')).toHaveText('Natychmiast')
})
test('Недоступний IndexedDB не блокує введення або експорт', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'indexedDB', {
      get() {
        throw new Error('blocked')
      },
    })
  })
  await page.goto('/')
  await page.locator('.tiptap').fill('Treść')
  await expect(page.locator('#draftStatus')).toContainText('Nie można')
  await expect(page.locator('#fileState')).toContainText('niezapisane')
  await page.locator('#new').click()
  await page.locator('#replaceCancel').click()
  await expect(page.locator('.tiptap')).toHaveText('Treść')
})
test('Конкурентний запис не затирає підтверджений документ', async ({ page, context }) => {
  await page.goto('/')
  const second = await context.newPage()
  await second.goto('/')
  await expect(second.locator('.tiptap')).toBeVisible()
  await page.locator('.tiptap').fill('Pierwsza karta')
  await expect(page.locator('#draftStatus')).toContainText('Kopia robocza zapisana')
  await second.locator('.tiptap').fill('Druga karta')
  await expect(second.locator('#draftStatus')).toContainText('Inna karta')
  expect(await second.evaluate(() => localStorage.getItem('project-editor.journal.v2'))).toBeNull()
  await expect(second.locator('.tiptap')).toHaveText('Druga karta')
  await second.close()
  page.on('dialog', (d) => d.accept())
  await page.reload()
  await expect(page.locator('.tiptap')).toHaveText('Pierwsza karta')
  await page.locator('.tiptap').fill('Kontynuacja')
  await expect(page.locator('#draftStatus')).toContainText('Kopia robocza zapisana')
})
test('Підтверджений DOCX змінює статус файла, чернетка окремо', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => {
    ;(window as any).showSaveFilePicker = async () => ({
      createWritable: async () => ({ write: async () => {}, close: async () => {}, abort: async () => {} }),
    })
  })
  await page.locator('.tiptap').fill('Tekst')
  await expect(page.locator('#fileState')).toContainText('niezapisane')
  await page.locator('#save').click()
  await page.locator('#saveConfirm').click()
  await expect(page.locator('#fileState')).toContainText('brak nowych zmian')
  await expect(page.locator('#draftStatus')).toContainText('Kopia robocza zapisana')
})

test('Відновлення аварійного журналу за заблокованої IndexedDB без перезапису', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'indexedDB', {
      get() {
        throw new Error('blocked')
      },
    })
    const key = 'project-editor.journal.v2'
    if (!localStorage.getItem(key)) {
      const now = Date.now()
      localStorage.setItem(
        key,
        JSON.stringify({
          base: 'old',
          token: 'pending',
          snapshot: {
            schemaVersion: 2,
            id: 'emergency',
            revision: 4,
            savedRevision: 0,
            title: 'Awaria',
            createdAt: now,
            updatedAt: now,
            content: {
              type: 'doc',
              content: [
                {
                  type: 'paragraph',
                  content: [{ type: 'text', text: 'Ocalić tekst', marks: [{ type: 'bold' }] }],
                },
              ],
            },
          },
        }),
      )
    }
  })
  await page.goto('/')
  await expect(page.locator('.tiptap strong')).toHaveText('Ocalić tekst')
  await expect(page.locator('#name')).toHaveValue('Awaria')
  await expect(page.locator('#draftStatus')).toContainText('Problem z odzyskaniem')
  const raw = await page.evaluate(() => localStorage.getItem('project-editor.journal.v2'))
  await page.locator('.tiptap').fill('Nowy tekst')
  await expect(page.locator('#draftStatus')).toContainText('Nie można')
  expect(await page.evaluate(() => localStorage.getItem('project-editor.journal.v2'))).toBe(raw)
  await page.on('dialog', (d) => d.accept())
  await page.reload()
  await expect(page.locator('.tiptap strong')).toHaveText('Ocalić tekst')
})
test('Пошкоджена остання копія відновлює попередню без мовчазного підтвердження', async ({ page }) => {
  await page.goto('/')
  const e = page.locator('.tiptap')
  await e.fill('Poprzednia treść')
  await expect(page.locator('#draftStatus')).toContainText('Kopia robocza zapisana')
  await e.fill('Nowsza treść')
  await expect(page.locator('#draftStatus')).toContainText('Kopia robocza zapisana')
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const req = indexedDB.open('project-editor-local', 1)
        req.onerror = () => reject(req.error)
        req.onsuccess = () => {
          const db = req.result,
            tx = db.transaction(['documents', 'meta'], 'readwrite')
          const docs = tx.objectStore('documents'),
            head = tx.objectStore('meta').get('head')
          head.onsuccess = () => {
            const row = docs.get(head.result.id)
            row.onsuccess = () => {
              const value = row.result
              value.latest = { broken: true }
              docs.put(value)
            }
          }
          tx.oncomplete = () => {
            db.close()
            resolve()
          }
          tx.onerror = () => {
            db.close()
            reject(tx.error)
          }
        }
      }),
  )
  page.on('dialog', (d) => d.accept())
  await page.reload()
  await expect(e).toHaveText('Poprzednia treść')
  await expect(page.locator('#draftStatus')).toContainText('Problem z odzyskaniem')
})

test('Системний центр відображає недоступну IndexedDB та невдалу діагностику', async ({ page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(window, 'indexedDB', {
      get() {
        throw new Error('private storage error')
      },
    }),
  )
  await page.goto('/')
  await page.locator('#systemOpen').click()
  await expect(page.locator('#systemSummary')).toContainText('Uwaga')
  await expect(page.locator('#systemModules')).toContainText('Niedostępny')
  await page.locator('#systemRun').click()
  await expect(page.locator('#systemCheck')).toHaveText('Sprawdzenie wykryło problem.')
  await page.locator('#systemDialog summary').click()
  await expect(page.locator('#systemEvents')).toContainText('Problem w kontroli systemu')
  await expect(page.locator('#systemEvents')).not.toContainText('private storage error')
  await page.locator('#systemClose').click()
  await page.locator('.tiptap').fill('Nadal działa')
  await expect(page.locator('.tiptap')).toHaveText('Nadal działa')
})

test('Зміна мови не перезапускає редактор при відмові сховища', async ({ page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(window, 'indexedDB', {
      get() {
        throw new Error('blocked')
      },
    }),
  )
  await page.goto('/')
  await page.locator('.tiptap').fill('Nie utracić / Не втратити')
  await page.locator('#uiLanguage').selectOption('uk')
  await expect(page.locator('html')).toHaveAttribute('lang', 'uk')
  await expect(page.locator('#draftStatus')).toBeVisible()
  await expect(page.locator('#draftStatus')).toContainText('Не вдалося')
  await expect(page.locator('.tiptap')).toHaveText('Nie utracić / Не втратити')
  await expect(page.locator('#undo')).toBeEnabled()
})
