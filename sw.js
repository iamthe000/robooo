// Space Voxel service worker.
// The previous version cached '/apps/pwa/' template paths that do not exist
// on this site, so installation always failed and nothing was ever cached.
var CACHE_NAME = 'robooo-v1';
var urlsToCache = [
    './',
    './index.html',
    './src/style.css',
    './src/script.js',
    './manifest.json',
    './icon192x192.png'
];

self.addEventListener('install', function(event) {
    event.waitUntil(
        caches
            .open(CACHE_NAME)
            .then(function(cache) {
                return cache.addAll(urlsToCache);
            })
            .then(function() {
                return self.skipWaiting();
            })
    );
});

self.addEventListener('activate', function(event) {
    event.waitUntil(
        caches.keys().then(function(keys) {
            return Promise.all(keys.map(function(key) {
                return key === CACHE_NAME ? null : caches.delete(key);
            }));
        }).then(function() {
            return self.clients.claim();
        })
    );
});

self.addEventListener('fetch', function(event) {
    if (event.request.method !== 'GET') return;

    var url = new URL(event.request.url);

    if (url.origin === self.location.origin) {
        // Stale-while-revalidate: serve the cached copy immediately and
        // refresh it in the background, so updates still arrive.
        event.respondWith(
            caches.open(CACHE_NAME).then(function(cache) {
                return cache.match(event.request).then(function(cached) {
                    var fetched = fetch(event.request).then(function(response) {
                        if (response && response.ok) {
                            cache.put(event.request, response.clone());
                        }
                        return response;
                    }).catch(function() {
                        return cached;
                    });
                    return cached || fetched;
                });
            })
        );
    } else {
        // Versioned CDN libraries (three.js etc.) never change at their URL,
        // so cache-first is safe and makes repeat visits much lighter.
        event.respondWith(
            caches.open(CACHE_NAME).then(function(cache) {
                return cache.match(event.request).then(function(cached) {
                    if (cached) return cached;
                    return fetch(event.request).then(function(response) {
                        if (response && (response.ok || response.type === 'opaque')) {
                            cache.put(event.request, response.clone());
                        }
                        return response;
                    });
                });
            })
        );
    }
});
