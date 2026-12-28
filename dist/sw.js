const cacheName = 'cheongla-radio-v82';
const shell = [
  './', './index.html', './app.js?v=82', './post-links.js?v=2', './home-weather.js?v=54', './stereo-meter.js?v=46', './hls-levels.js?v=46', './catalog.js?v=69', './style.css?v=32',
  './manifest.webmanifest?v=30', './media/icheong-radio-180.png?v=3', './media/icheong-radio-mark.png?v=1',
  './media/icheong-radio-192.png?v=3', './media/icheong-radio-512.png?v=3',
  './media/cheongla-home-192.png', './media/cheongla-home-512.png', './media/studio.webp', './media/ridge.webp',
  './media/cl-icon-192.png', './media/cl-icon-512.png', './media/lounge.webp',
  './media/lounge-light.webp', './media/lounge-ivy.webp',
  './media/instagram-logo.png', './media/naver-blog-logo.png'
];
self.addEventListener('install', event => event.waitUntil(
  caches.open(cacheName).then(cache => cache.addAll(shell)).then(()=>self.skipWaiting())
));
self.addEventListener('activate', event => event.waitUntil(
  caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith('cheongla-radio-') && key !== cacheName)
    .map(key => caches.delete(key)))).then(() => self.clients.claim())
));
self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || request.headers.has('range')) return;
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request, {cache:'no-cache'}).catch(() => caches.open(cacheName).then(cache => cache.match('./index.html'))));
    return;
  }
  if (!shell.some(path => new URL(path, self.registration.scope).href === url.href)) return;
  event.respondWith(caches.match(request).then(response => response || fetch(request)));
});
