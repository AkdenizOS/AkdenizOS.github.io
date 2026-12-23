const cacheName = "akdenizos-odak";
const files = [
  "./", "./index.html", "./style.css", "./app.js", "./timer.js", "./room.js", "./audio.js", "./engine-worklet.js", "./powertrain.js", "./horns.js",
  "./cove.css", "./minimap.css", "./cove.js", "./contribute.js", "./issue-format.js", "./fleet.js", "./world.js", "./campus.js", "./campus-data.js", "./campus-trees.js", "./campus-geometry.js",
  "./campus-models.js", "./roofs.js", "./promenade.js", "./campus-map.js", "./gates.js", "./students.js", "./vehicles.js", "./bus.js", "./bus-routes.js", "./olbia.js", "./teknokent.js", "./classrooms.js", "./interior.js", "./faculty.js", "./game.js", "./title.js", "./flight.js", "./explore.js", "./appearance.js",
  "./assets/mark.svg", "./assets/lora.woff2", "./assets/manrope.woff2", "./assets/yelken.svg",
  "./assets/kiyi.webp", "./assets/gece.webp", "./assets/kiyi-dikey.webp", "./assets/gece-dikey.webp"
];
const urls = new Set(files.map(file => new URL(file, self.location).href));

self.addEventListener("install", event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(files)));
});

self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));

async function load(request) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached && new URL(request.url).pathname.includes("/assets/")) return cached;
  // Refresh the small app files on visits, keeping the last successful copy offline.
  try {
    const response = await fetch(request);
    if (!response.ok) return cached || response;
    await cache.put(request, response.clone());
    return response;
  } catch (error) {
    if (cached) return cached;
    throw error;
  }
}

self.addEventListener("fetch", event => {
  if (event.request.method === "GET" && urls.has(event.request.url.split("#", 1)[0])) event.respondWith(load(event.request));
});
