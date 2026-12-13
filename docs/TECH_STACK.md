# TF-02 — Technical Stack 1.0

Власник дозволив спробувати створити прототип на основі обраного стеку, поетапно. Це дозвіл на обмежений експеримент у dev/editor-prototype, не на стабільний випуск або завершення TF-06.

| Компонент | Рішення | Стан |
|---|---|---|
| Мова/інтерфейс | TypeScript, HTML, CSS без React | для прототипу |
| Збірка | Vite | для прототипу |
| Editor | Tiptap 3 / ProseMirror, відкриті розширення | для прототипу |
| Модель | JSON Tiptap; обгортка з ID, схемою, ревізією після TF-03 | напрямок |
| Storage | IndexedDB + Dexie | наступний етап |
| Формати | TXT браузером; Mammoth, docx.js — кандидати для DOCX; друк/PDF через браузер | потребують тестів |
| PWA | manifest, service worker, локальні ресурси | пізніше |
| CI | GitHub Actions | після першої збірки |
| Сервер | не обрано | відкладено |

Джерела: https://tiptap.dev/docs/editor/getting-started/install/vanilla-javascript ; https://tiptap.dev/docs/editor/extensions/text-styling ; https://vite.dev/guide/ ; https://dexie.org/docs ; https://github.com/mwilliamson/mammoth.js . Tiptap має відкриту MIT-основу й окремі платні розширення, які не використовуємо. Mammoth не відтворює повністю форматування та потребує безпечної обробки імпорту. Перевірка повного дерева ліцензій та фіксація lockfile відкриті.

Прототип 0.1.0 перевіряє оболонку, базовий редактор, локалізацію й TXT; не використовувати для реальної роботи. Розробка в окремій гілці; main залишається документаційною базою. Наступний крок — збірка та smoke-test, потім TF-03/04 й Storage Core.
