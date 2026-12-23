import { test } from "node:test";
import assert from "node:assert/strict";
import { buildFunnel, classifySource, isBotUserAgent, normalizeQuery, rate } from "../../lib/store-analytics-shared";

test("fuente de la visita", () => {
  assert.equal(classifySource({ referrer: "https://www.google.com/search?q=croquetas" }), "Google");
  assert.equal(classifySource({ referrer: "https://l.instagram.com/?u=x" }), "Instagram");
  assert.equal(classifySource({ referrer: "https://lm.facebook.com/l.php" }), "Facebook");
  assert.equal(classifySource({ referrer: "" }), "Directo");
  assert.equal(classifySource({ referrer: "https://patadeperro.club/tienda", ownHost: "patadeperro.club" }), "Directo");
  assert.equal(classifySource({ referrer: "https://blog.ejemplo.mx/perros" }), "blog.ejemplo.mx");
  assert.equal(classifySource({ referrer: "https://www.google.com/", utmSource: "WhatsApp" }), "WhatsApp");
  assert.equal(classifySource({ utmSource: "volante" }), "Volante");
  assert.equal(classifySource({ referrer: "no es url" }), "Directo");
});

test("búsquedas y robots", () => {
  assert.equal(normalizeQuery("  Croquetas   Cachorro "), "croquetas cachorro");
  assert.equal(isBotUserAgent("Mozilla/5.0 (compatible; Googlebot/2.1)"), true);
  assert.equal(isBotUserAgent("WhatsApp/2.23.20.0"), true);
  assert.equal(isBotUserAgent(""), true);
  assert.equal(isBotUserAgent("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148"), false);
  assert.equal(isBotUserAgent("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 HeadlessChrome/131.0 Safari/537.36"), false);
});

test("embudo por producto", () => {
  const rows = buildFunnel([
    { productId: "a", name: "Cama", views: 40, carts: 0, orders: 0 },
    { productId: "b", name: "Croquetas", views: 20, carts: 5, orders: 0 },
    { productId: "c", name: "Collar", views: 20, carts: 4, orders: 2 },
    { productId: "d", name: "Plato", views: 3, carts: 0, orders: 0 },
  ]);
  assert.deepEqual(rows.map((r) => [r.productId, r.flag]), [
    ["a", "no-se-agrega"],
    ["c", null],
    ["b", "no-convierte"],
    ["d", null],
  ]);
  assert.equal(rows[1].cartRate, 0.2);
  assert.equal(rows[1].orderRate, 0.5);
  assert.equal(rate(1, 3), 33.3);
  assert.equal(rate(1, 0), null);
});
