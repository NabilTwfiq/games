/* Copyright (c) 2026 Nabil Twfiq. All rights reserved.
   ألعاب نبيل بلس · Nabil Games: the hub, الشطرنج and ميزان الشيفت, kept on the
   phone as one app.

   Scope is /games/, so this worker never sees a request for the rest of the
   site: a path outside /games/ is left to the network. Every page under /games/
   is served from here, which is why installing from /games/ covers both games
   and why ميزان الشيفت no longer needs a worker of its own.

   The cache name carries the version. Bumping GAMES_VERSION in main.py gives
   every installed copy a new worker, which fills a new cache, and the old caches
   are deleted when that worker takes over, so nobody stays on a stale build.
   A new worker never takes over by itself: it waits until the hub page says so,
   so a round in progress is never interrupted. */
var VERSION = "1.0.14";
var CACHE = "games-" + VERSION;
var SHELL = "/games/";

/* One entry per page that can be opened directly. A navigation is answered from
   here when there is no network. */
var PAGES = {
  "/games/": "/games/",
  "/games": "/games/",
  "/games/cars.html": "/games/cars.html",
  "/games/war.html": "/games/war.html",
  "/games/chess/": "/games/chess/",
  "/games/chess": "/games/chess/",
  "/games/shift-scale/": "/games/shift-scale/",
  "/games/shift-scale": "/games/shift-scale/"
};

var ASSETS = [
  "/games/",
  "/games/cars.html",
  "/games/cars-cover.svg",
  "/games/war.html",
  "/games/war-cover.svg",
  "/games/three.min.js",
  "/games/chess/",
  "/games/chess/engine.js",
  "/games/chess/three.min.js",
  "/games/chess/worker.js",
  "/games/chess/cover.svg",
  "/games/shift-scale/",
  "/games/shift-scale/hero.webp",
  "/games/shift-scale/intro.jpg",
  "/games/shift-scale/intro.mp4",
  "/games/shift-scale/icon-192.png",
  "/games/shift-scale/icon-512.png",
  "/games/shift-scale/icon-maskable-512.png",
  "/games/shift-scale/apple-touch-icon.png",
  "/games/manifest.json",
  "/games/icon-192.png",
  "/games/icon-512.png",
  "/games/icon-maskable-512.png",
  "/games/apple-touch-icon.png"
];

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches.open(CACHE).then(function (cache) {
      // One missing file must not stop the install: each is added on its own.
      return Promise.all(ASSETS.map(function (url) {
        return cache.add(new Request(url, { cache: "reload" })).catch(function () { return null; });
      }));
    })
  );
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(
        keys.filter(function (key) {
          // Old builds of this app, and the cache ميزان الشيفت used to keep for
          // itself before the hub took over.
          return (key.indexOf("games-") === 0 && key !== CACHE) || key.indexOf("shift-scale-") === 0;
        }).map(function (key) { return caches.delete(key); })
      );
    })
  );
});

self.addEventListener("message", function (event) {
  if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting();
});

function fromCache(page) {
  return caches.match(page, { ignoreSearch: true }).then(function (hit) {
    return hit || caches.match(SHELL, { ignoreSearch: true });
  }).then(function (hit) {
    return hit || Response.error();
  });
}

self.addEventListener("fetch", function (event) {
  var request = event.request;
  if (request.method !== "GET") return;
  var url;
  try { url = new URL(request.url); } catch (error) { return; }
  if (url.origin !== self.location.origin) return;
  if (url.pathname.indexOf("/games/") !== 0) return;   // the rest of the site is never seen here

  // Opening a page: the network first, so a new build arrives; the copy on the
  // phone when there is no network at all.
  if (request.mode === "navigate") {
    var page = PAGES[url.pathname] || SHELL;
    event.respondWith(
      fetch(request).then(function (response) {
        // A page that came back broken is no better than no network at all:
        // the copy on the phone is what a player wants then.
        if (response && response.ok) {
          var copy = response.clone();
          caches.open(CACHE).then(function (cache) { cache.put(page, copy); });
          return response;
        }
        return fromCache(page).then(function (hit) { return hit || response; });
      }).catch(function () { return fromCache(page); })
    );
    return;
  }

  event.respondWith(
    caches.match(request, { ignoreSearch: true }).then(function (hit) {
      if (hit) return hit;
      return fetch(request).then(function (response) {
        if (response && response.ok) {
          var copy = response.clone();
          caches.open(CACHE).then(function (cache) { cache.put(request, copy); });
        }
        return response;
      }).catch(function () {
        return Response.error();
      });
    })
  );
});
