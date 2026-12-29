import { test } from "node:test";
import assert from "node:assert/strict";
import { brandList, normalizeBrand } from "../../lib/product-brand";
import { normalizeSocial, socialLinks } from "../../lib/social-links";
import { breadcrumbJsonLd, categoryPageFor, categoryPages, gtinOf } from "../../lib/store-seo";
import { brandsIn, catalogQueryString, effectiveFilters, filterAndSortCatalog, NO_FILTERS, parseCatalogParams } from "../../lib/store-look";
import { productQuestionHref, returnsPhrase } from "../../lib/store-text";
import type { StoreProduct } from "../../lib/online-store";

function item(id: string, category: string, subcategory: string | null, brand: string | null, price: number, available = 1): StoreProduct {
  return {
    id, name: id, imageUrl: null, images: [], description: null, brand, category, categoryShort: category, subcategory,
    tint: 0, dogSizes: [], collections: [], secondHand: false, featured: false, sold: 0, createdAt: 0, condition: null,
    conditionNote: null, breedExamples: [], chewLevel: null, allergens: [], keyPoints: [],
    variants: [{ id: `${id}v`, name: "Única", price, available, size: null }],
  } as unknown as StoreProduct;
}

const products = [
  item("a", "Juguetes", "Pelotas", "KONG", 120),
  item("b", "Juguetes", null, "Nylabone", 80),
  item("c", "Ropa & más", "Suéteres", null, 200),
  item("d", "Camas", null, "KONG", 500, 0),
  item("e", "Juguetes", null, null, 10, 0),
];

test("página de categoría: nombre, dirección y precio desde lo disponible", () => {
  assert.deepEqual(categoryPageFor(products, { categoria: "juguetes", talla: "M" }), {
    category: "Juguetes", subcategory: null, name: "Juguetes", href: "/tienda?categoria=Juguetes", fromPrice: 80,
  });
  assert.equal(categoryPageFor(products, { categoria: "Juguetes", sub: "Pelotas" })?.name, "Pelotas");
  assert.equal(categoryPageFor(products, { categoria: "Juguetes", sub: "No existe" })?.subcategory, null);
});

test("sin categoría, inexistente o sin nada disponible: es la portada", () => {
  assert.equal(categoryPageFor(products, {}), null);
  assert.equal(categoryPageFor(products, { q: "pelota" }), null);
  assert.equal(categoryPageFor(products, { categoria: "Zapatos" }), null);
  assert.equal(categoryPageFor(products, { categoria: "Camas" }), null);
});

test("el sitemap trae categorías y subcategorías con algo disponible", () => {
  assert.deepEqual(categoryPages(products).map((p) => p.href), [
    "/tienda?categoria=Juguetes",
    "/tienda?categoria=Juguetes&sub=Pelotas",
    "/tienda?categoria=Ropa+%26+m%C3%A1s",
    "/tienda?categoria=Ropa+%26+m%C3%A1s&sub=Su%C3%A9teres",
  ]);
});

test("marca: filtro, link y limpieza", () => {
  assert.deepEqual(brandsIn(products), ["KONG", "Nylabone"]);
  const filters = parseCatalogParams({ marca: "kong" }).filters;
  const applied = effectiveFilters(products, filters);
  assert.equal(applied.brand, "KONG");
  assert.deepEqual(filterAndSortCatalog(products, applied, "destacados", new Set()).map((p) => p.id), ["a"]);
  assert.equal(catalogQueryString({ query: "", sort: "destacados", filters: applied }), "?marca=KONG");
  // Una marca que no está en la vista se ignora en vez de dejarla vacía.
  assert.equal(effectiveFilters(products, { ...NO_FILTERS, category: "Ropa & más", brand: "KONG" }).brand, null);
  assert.equal(normalizeBrand("  Oh   My Dog "), "Oh My Dog");
  assert.equal(normalizeBrand("  "), null);
  assert.throws(() => normalizeBrand("x".repeat(61)));
  assert.deepEqual(brandList(["b", null, "A", "b"]), ["A", "b"]);
});

test("GTIN: solo códigos de fabricante válidos", () => {
  assert.equal(gtinOf("7503028549757"), "7503028549757");
  assert.equal(gtinOf("7503028549758"), undefined);
  assert.equal(gtinOf("2012345678900"), undefined);
  assert.equal(gtinOf("ABC-123"), undefined);
  assert.equal(gtinOf(null), undefined);
});

test("migas para Google: solo con dominio público", () => {
  assert.equal(breadcrumbJsonLd(null, [{ label: "Tienda", href: "/tienda" }]), null);
  assert.equal(breadcrumbJsonLd("https://x.mx", [{ label: "Tienda", href: "/tienda" }])?.itemListElement[0].item, "https://x.mx/tienda");
});

test("redes: usuario o link, siempre a la red correcta", () => {
  assert.equal(normalizeSocial("publicInstagram", "@pata.de.perro"), "https://instagram.com/pata.de.perro");
  assert.equal(normalizeSocial("publicInstagram", "https://www.instagram.com/pata/?igsh=abc"), "https://instagram.com/pata");
  assert.equal(normalizeSocial("publicTiktok", "tiktok.com/@pata"), "https://tiktok.com/@pata");
  assert.equal(normalizeSocial("publicFacebook", "https://www.facebook.com/profile.php?id=123"), "https://facebook.com/profile.php?id=123");
  assert.equal(normalizeSocial("publicFacebook", "https://facebook.com/share/1AbC/"), "https://facebook.com/share/1AbC");
  assert.equal(normalizeSocial("publicInstagram", " "), null);
  for (const bad of ["https://otro.com/pata", "https://instagram.com.otro.com/x", "javascript:alert(1)//", "dos palabras", "https://instagram.com/"]) {
    assert.throws(() => normalizeSocial("publicInstagram", bad), /Instagram/, bad);
  }
  assert.deepEqual(socialLinks({ publicInstagram: "https://instagram.com/a", publicFacebook: null, publicTiktok: null }), [
    { label: "Instagram", href: "https://instagram.com/a" },
  ]);
});

test("ficha: cambios y pregunta por WhatsApp", () => {
  const s = { storePickupEnabled: false, storeDeliveryEnabled: true };
  assert.equal(returnsPhrase(7, false, s), "Cambios dentro de 7 días, sin uso y en su empaque original.");
  assert.match(returnsPhrase(7, true, s), /no tiene cambios ni devoluciones\. Revísala al recibir\./);
  assert.equal(
    productQuestionHref("333 111 2222", "Pelota & más", "https://x.mx/p"),
    `https://wa.me/523331112222?text=${encodeURIComponent("Hola, tengo una pregunta sobre Pelota & más: https://x.mx/p")}`
  );
  assert.equal(productQuestionHref(null, "Pelota", undefined), null);
});
