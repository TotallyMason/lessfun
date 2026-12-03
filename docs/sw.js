/* LessFun — no caching: network-only, keep RAM clear. */
'use strict';

self.addEventListener('install', function (event) {
    self.skipWaiting();
});

self.addEventListener('activate', function (event) {
    event.waitUntil(
        caches.keys().then(function (keys) {
            return Promise.all(keys.map(function (key) { return caches.delete(key); }));
        }).then(function () {
            if (self.registration.navigationPreload) {
                return self.registration.navigationPreload.enable().catch(function () {});
            }
        }).then(function () {
            return self.clients.claim();
        }).then(function () {
            return self.clients.matchAll({ type: 'window' }).then(function (clients) {
                clients.forEach(function (client) {
                    client.postMessage({ type: 'lessfun-sw-updated' });
                });
            });
        })
    );
});

self.addEventListener('fetch', function (event) {
    // Network only — nothing cached in RAM.
    return;
});
