/*
 * Farm Manager service worker: lets the web app open without a connection.
 *
 * Network first, always: when online you get the latest deploy, exactly as
 * without this file. Each successful response is copied into a cache, and when
 * the network fails the cached copy is served instead. Page loads fall back to
 * the cached app shell (index.html), since every route is the same single page.
 * API calls (/api/...) are never cached here; the app keeps its own copy of
 * farm records and an outbox for changes made offline (src/lib/offline.ts).
 */
const CACHE = 'farm-shell-v1'
const scope = new URL(self.registration.scope)
const SHELL = new URL('index.html', scope).href

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.add(SHELL)).catch(() => {}).then(() => self.skipWaiting()))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== scope.origin || url.pathname.includes('/api/')) return

  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok && res.type === 'basic') {
          const copy = res.clone()
          caches.open(CACHE).then((c) => c.put(req.mode === 'navigate' ? SHELL : req, copy)).catch(() => {})
        }
        return res
      })
      .catch(async () => (await caches.match(req.mode === 'navigate' ? SHELL : req)) ?? Response.error()),
  )
})
