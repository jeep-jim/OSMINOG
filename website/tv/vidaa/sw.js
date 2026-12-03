/* This diagnostic worker owns only /tv/vidaa/ and never opens a cache. */
(function () {
  'use strict';
  var expectedScope = self.location.origin + '/tv/vidaa/';
  var expectedScript = expectedScope + 'sw.js';
  var ownScope = self.registration.scope === expectedScope && self.location.href === expectedScript;

  self.addEventListener('install', function (event) {
    if (ownScope) event.waitUntil(self.skipWaiting());
  });

  self.addEventListener('activate', function (event) {
    if (ownScope) event.waitUntil(self.clients.claim());
  });

  self.addEventListener('fetch', function (event) {
    if (!ownScope || event.request.method !== 'GET') return;
    var target = new URL(event.request.url);
    if (target.origin !== self.location.origin || target.pathname !== '/tv/vidaa/probe.txt') return;
    event.respondWith(Promise.resolve(new Response('mouse-tv-vidaa-worker/v1\n', {
      status: 200,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }
    })));
  });
}());
