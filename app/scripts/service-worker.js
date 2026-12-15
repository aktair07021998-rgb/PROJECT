// Генерується з app/scripts/service-worker.js. Випуск активується після закриття попередніх сеансів.
const SCOPE = self.registration.scope
const PREFIX = 'monastery-editor-mobile-print-' + encodeURIComponent(SCOPE) + '-'
const CACHE = PREFIX + '__VERSION__'
const FILES = '__FILES__'
const ICONS = '__ICONS__'
const icons = new Map(Object.entries(ICONS).map(([path, data]) => [new URL(path, SCOPE).href, data]))
const assets = new Map(Object.entries(FILES).map(([path, digest]) => [new URL(path, SCOPE).href, digest]))
const index = new URL('index.html', SCOPE).href

async function verified(url, expected) {
  const embedded = icons.get(url)
  const response = embedded
    ? new Response(Uint8Array.from(atob(embedded), c => c.charCodeAt(0)), { headers: { 'Content-Type': 'image/png' } })
    : await fetch(url, { cache: 'reload', redirect: 'follow' })
  if (!response.ok || (!embedded && new URL(response.url).origin !== self.location.origin))
    throw Error('Asset unavailable')
  const bytes = await response.arrayBuffer()
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  const actual = Array.from(new Uint8Array(digest), (n) => n.toString(16).padStart(2, '0')).join('')
  if (actual !== expected) throw Error('Release mismatch')
  // Після декодування тіла довжина й кодування мережевої відповіді вже не актуальні.
  const headers = new Headers(response.headers)
  for (const name of ['content-length', 'content-encoding', 'transfer-encoding', 'vary'])
    headers.delete(name)
  return new Response(bytes, { headers })
}
self.addEventListener('install', (event) =>
  event.waitUntil(
    (async () => {
      const ready = await Promise.all(
        [...assets].map(async ([url, hash]) => [url, await verified(url, hash)]),
      )
      const cache = await caches.open(CACHE)
      try {
        for (const [url, response] of ready) await cache.put(url, response)
      } catch (error) {
        await caches.delete(CACHE)
        throw error
      }
    })(),
  ),
)
self.addEventListener('activate', (event) =>
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith(PREFIX) && key !== CACHE) await caches.delete(key)
      await self.clients.claim()
    })(),
  ),
)
self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET' || !req.url.startsWith(SCOPE)) return
  const path = new URL(req.url)
  path.hash = ''
  path.search = ''
  const navigation = req.mode === 'navigate' && (path.href === SCOPE || path.href === index)
  const url = navigation || req.url === index ? SCOPE : req.url
  if (!assets.has(url)) return
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE)
      const hit = await cache.match(url)
      if (hit) return hit
      // Відновити відсутній ресурс можна лише з того самого випуску.
      try {
        const response = await verified(url, assets.get(url))
        await cache.put(url, response.clone()).catch(() => {})
        return response
      } catch {
        // Якщо кеш очищено, повна навігація онлайн дозволяє заново підготувати весь застосунок.
        if (navigation) return fetch(req)
        return Response.error()
      }
    })(),
  )
})
