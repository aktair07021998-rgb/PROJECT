// Генерується з app/scripts/service-worker.js. Випуск активується після закриття попередніх сеансів.
const SCOPE = self.registration.scope
const PREFIX = 'monastery-editor-mobile-print-' + encodeURIComponent(SCOPE) + '-'
const CACHE = PREFIX + "0.1.33-ba303c8d8ba96523"
const FILES = {
  "./": "2541f1d9b531cda168e3d11ef13f056125591ec6e979d3980a48a5561a86a1a3",
  "./manifest-0130.webmanifest": "115a522268c2d94942c268a51dabce4ca293a501aeb10204a7c5e7225cdaf8d2",
  "./pwa-0130.js": "fcaf062edc86ca929771678b78969fce11506d117b72cb19320771ee49291158",
  "./icon-192-0130.png": "1afb30fcc9a85bdcc205776e712f4c6a4391444332d2425cda0ad773067de504",
  "./icon-512-0130.png": "0542533791aaa296abebabe563be5f74f3162cc91623d7d9f6c35600938acf4e"
}
const assets = new Map(Object.entries(FILES).map(([path, digest]) => [new URL(path, SCOPE).href, digest]))
const index = new URL('index.html', SCOPE).href

async function verified(url, expected) {
  const response = await fetch(url, { cache: 'reload', redirect: 'follow' })
  if (!response.ok || new URL(response.url).origin !== self.location.origin)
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
