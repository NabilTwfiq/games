/* Copyright (c) 2026 Nabil Twfiq. All rights reserved.
   ألعاب نبيل بلس · Nabil Games: the hub, الشطرنج and ميزان الشيفت, kept on the
   phone as one app.

   Scope is /games/, so this worker never sees a request for the rest of the
   site: a path outside /games/ is left to the network.

   Two rules keep the app opening fast on a phone:
   1. A page is answered from the phone first and refreshed in the background,
      so the hub paints as soon as the tap lands, with no round trip to wait
      for. The copy on the phone is always replaced by the newer one.
   2. The install only keeps the hub's own small files. The games' heavy files
      (three.js, the intro video) are fetched later, one at a time, when the
      hub asks for them and the phone is idle, and each game is kept as soon as
      it is played. Nothing heavy competes with the first paint.

   The cache name carries the version. Bumping VERSION gives every installed
   copy a new worker, which fills a new cache, and the old caches are deleted
   when that worker takes over, so nobody stays on a stale build. A new worker
   never takes over by itself: it waits until the hub page says so, so a round
   in progress is never interrupted. */
var VERSION = "1.1.0";
var CACHE = "games-" + VERSION;
var SHELL = "/games/";

/* One entry per page that can be opened directly. */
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

/* Everything the hub needs to paint: small, and fetched during install. */
var CORE = [
  "/games/",
  "/games/war-cover.svg",
  "/games/cars-cover.svg",
  "/games/chess/cover.svg",
  "/games/cover-shift.webp",
  "/games/manifest.json",
  "/games/favicon-64.png"
];

/* Everything that makes the games work with no network. Fetched after the hub
   is on screen, one file at a time, so it never competes with a page. */
var REST = [
  "/games/three.min.js",
  "/games/war.html",
  "/games/cars.html",
  "/games/chess/",
  "/games/chess/engine.js",
  "/games/chess/worker.js",
  "/games/chess/cover.svg",
  "/games/shift-scale/",
  "/games/shift-scale/hero.webp",
  "/games/shift-scale/intro.jpg",
  "/games/shift-scale/intro.mp4",
  "/games/shift-scale/icon-192.png",
  "/games/privacy.html"
];

function put(key, response) {
  caches.open(CACHE).then(function (cache) { cache.put(key, response); }).catch(function () {});
}

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches.open(CACHE).then(function (cache) {
      // One missing file must not stop the install: each is added on its own.
      return Promise.all(CORE.map(function (url) {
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
  var data = event.data || {};
  if (data.type === "SKIP_WAITING") self.skipWaiting();
  if (data.type === "FILL") event.waitUntil(fill());
});

/* Fetch the games' heavy files one at a time, only the ones not held yet. */
function fill() {
  var net = self.navigator && self.navigator.connection;
  // On a metered or very slow connection the games are fetched when played,
  // never in the background.
  if (net && (net.saveData || /(^|-)2g$/.test(net.effectiveType || ""))) return Promise.resolve();
  return caches.open(CACHE).then(function (cache) {
    return REST.reduce(function (chain, url) {
      return chain.then(function () {
        return cache.match(url, { ignoreSearch: true }).then(function (hit) {
          if (hit) return null;
          return fetch(new Request(url, { cache: "reload" })).then(function (response) {
            if (response && response.ok) return cache.put(url, response);
          }).catch(function () { return null; });
        });
      });
    }, Promise.resolve());
  });
}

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

  // Opening a page: the copy on the phone at once, so the tap paints now; the
  // newer copy replaces it in the background for the next open.
  if (request.mode === "navigate") {
    var page = PAGES[url.pathname] || SHELL;
    event.respondWith(
      caches.match(page, { ignoreSearch: true }).then(function (hit) {
        if (!hit) {
          return fetch(request).then(function (response) {
            if (response && response.ok) put(page, response.clone());
            return response;
          }).catch(function () { return fromCache(page); });
        }
        fetch(request).then(function (response) {
          if (response && response.ok) put(page, response.clone());
        }).catch(function () {});
        return hit;
      })
    );
    return;
  }

  event.respondWith(
    caches.match(request, { ignoreSearch: true }).then(function (hit) {
      if (hit) return hit;
      return fetch(request).then(function (response) {
        if (response && response.ok) put(request, response.clone());
        return response;
      }).catch(function () {
        return Response.error();
      });
    })
  );
});
