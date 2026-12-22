'use strict';

// Меняй версию вместе с файлами тренажёра. Новая версия начинает работать
// после закрытия предыдущей, чтобы не прерывать занятие во время обновления.
const PREFIX = 'guitar-diary:' + self.registration.scope + ':';
const CACHE = PREFIX + 'v10';
const shell = [
  'index.html', 'trainer.html', 'manifest.webmanifest', 'assets/studio.css',
  'assets/guitar.svg', 'assets/pick.svg', 'assets/icon-192.png', 'assets/icon-512.png',
  'js/base.js', 'js/fields.js', 'js/exercises.js', 'js/picking.js', 'js/diagram.js', 'js/audio.js',
  'js/tuner.js', 'js/diary.js', 'js/plan.js', 'js/player.js', 'js/record.js',
  'js/offline.js', 'js/app.js'
].map(path => new URL(path, self.registration.scope).href);

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache =>
    cache.addAll(shell.map(url => new Request(url, {cache:'reload'})))));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(n => n.startsWith(PREFIX) && n !== CACHE).map(n => caches.delete(n)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (!url.href.startsWith(self.registration.scope)) return;
  url.search = '';
  const key = url.href === self.registration.scope ? shell[0] : url.href;
  // Запросы дневника и сторонние ресурсы никогда не попадают в кэш приложения.
  if (!shell.includes(key)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const saved = await cache.match(key);
    if (saved) return saved;
    const res = await fetch(req);
    if (res.ok && !res.redirected) await cache.put(key, res.clone()).catch(() => {});
    return res;
  })());
});
