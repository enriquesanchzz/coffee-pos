// Service worker de la tarjeta de lealtad instalada (scope /lealtad/):
// red primero y, sin señal, la última copia guardada — así el QR se puede
// mostrar en caja aunque el celular no tenga datos. Solo guarda la página
// de la tarjeta, su CSS y las imágenes de /media/; nada más pasa por aquí.
const SCRIPT = `
const CACHE = "tarjeta-v1";
const CARD = /^\\/lealtad\\/[A-Za-z0-9_-]+\\/?$/;
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (req.mode === "navigate" && CARD.test(url.pathname)) {
    const key = url.pathname.replace(/\\/$/, "");
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(key, copy));
          }
          return res;
        })
        .catch(() => caches.match(key).then((hit) => hit || Response.error()))
    );
    return;
  }
  const isStyle = req.destination === "style" && url.pathname.startsWith("/_next/static/");
  const isMedia = req.destination === "image" && url.pathname.startsWith("/media/");
  if (isStyle || isMedia) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(CACHE).then((c) => c.put(req, copy));
            }
            return res;
          })
      )
    );
  }
});
`;

export function GET() {
  return new Response(SCRIPT, {
    headers: {
      "Content-Type": "text/javascript; charset=utf-8",
      "Cache-Control": "no-cache",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
