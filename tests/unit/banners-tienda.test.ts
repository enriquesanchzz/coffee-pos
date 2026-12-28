import { test } from "node:test";
import assert from "node:assert/strict";
import { bannerLive, normalizeBannerLink, validBannerSeconds } from "../../lib/store-banners-shared";

test("link del banner: página de la tienda o https", () => {
  assert.equal(normalizeBannerLink(""), null);
  assert.equal(normalizeBannerLink("  /tienda/producto/abc "), "/tienda/producto/abc");
  assert.equal(normalizeBannerLink("/tienda?coleccion=navidad"), "/tienda?coleccion=navidad");
  assert.equal(normalizeBannerLink("https://instagram.com/patadeperro"), "https://instagram.com/patadeperro");
  assert.throws(() => normalizeBannerLink("http://ejemplo.com"));
  assert.throws(() => normalizeBannerLink("javascript:alert(1)"));
  assert.throws(() => normalizeBannerLink("/pos"));
  assert.throws(() => normalizeBannerLink("/tiendas-falsas"));
});

test("segundos por banner: enteros de 2 a 30", () => {
  assert.ok(validBannerSeconds(5));
  assert.ok(!validBannerSeconds(1));
  assert.ok(!validBannerSeconds(31));
  assert.ok(!validBannerSeconds(4.5));
});

test("banner vigente: encendido y dentro de fechas", () => {
  const b = { isActive: true, startsOn: "2027-01-04", endsOn: "2027-01-10" };
  assert.ok(!bannerLive(b, "2027-01-03"));
  assert.ok(bannerLive(b, "2027-01-04"));
  assert.ok(bannerLive(b, "2027-01-10"));
  assert.ok(!bannerLive(b, "2027-01-11"));
  assert.ok(!bannerLive({ ...b, isActive: false }, "2027-01-05"));
  assert.ok(bannerLive({ isActive: true, startsOn: null, endsOn: null }, "2030-01-01"));
});
