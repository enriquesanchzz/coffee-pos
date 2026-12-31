import { test } from "node:test";
import assert from "node:assert/strict";
import { groupLinesByUnit, groupPosCategories, sortByTopSellers } from "@/lib/pos-catalog";
import { THEME_DEFAULTS, themeCssVars } from "@/lib/theme";
import type { CatalogCategory, CatalogProduct } from "@/lib/catalog";

// Rediseño del POS, fase 3: categorías, orden de "Todo" y cuenta por negocio.

const product = (id: string) => ({ id, name: id, variants: [] }) as unknown as CatalogProduct;
const category = (id: string, products: string[], parent?: [string, string]) =>
  ({
    id,
    name: id,
    icon: null,
    parentId: parent?.[0] ?? null,
    parentName: parent?.[1] ?? null,
    businessUnit: "CAFE",
    products: products.map(product),
  }) as unknown as CatalogCategory;
const ids = (products: { id: string }[]) => products.map((p) => p.id);

test("categorías: las hijas se agrupan aunque el padre no venga en la lista", () => {
  const groups = groupPosCategories([
    category("latte", ["l1", "l2"], ["cafe", "Café"]),
    category("Postres", ["pay"]),
    category("espresso", ["e1"], ["cafe", "Café"]),
  ]);
  assert.deepEqual(groups.map((g) => g.name), ["Café", "Postres"]);
  assert.deepEqual(ids(groups[0].children), ["latte", "espresso"]);
  assert.deepEqual(ids(groups[0].products), ["l1", "l2", "e1"]);
  assert.deepEqual(groups[1].children, []);
});

test("categorías: un padre con productos propios sale una vez, con los suyos y los de sus hijas", () => {
  const [group, ...rest] = groupPosCategories([
    category("pelotas", ["p1"], ["Juguetes", "Juguetes"]),
    category("Juguetes", ["cuerda"]),
  ]);
  assert.equal(rest.length, 0);
  assert.equal(group.name, "Juguetes");
  assert.deepEqual(ids(group.products), ["p1", "cuerda"]);
  assert.deepEqual(ids(group.children), ["pelotas"]);
});

test("Todo: primero los más vendidos y el resto en el orden del catálogo", () => {
  const products = ["a", "b", "c", "d"].map(product);
  assert.deepEqual(ids(sortByTopSellers(products, ["d", "ya-no-existe", "b"])), ["d", "b", "a", "c"]);
  assert.deepEqual(ids(sortByTopSellers(products, [])), ["a", "b", "c", "d"]);
  assert.deepEqual(ids(products), ["a", "b", "c", "d"], "no cambia la lista original");
});

test("cuenta: Cafetería, luego Pet Shop y al final las líneas sin negocio", () => {
  const lines = [
    { id: 1, businessUnit: "PET_SHOP" as const },
    { id: 2 },
    { id: 3, businessUnit: "CAFE" as const },
    { id: 4, businessUnit: "PET_SHOP" as const },
  ];
  assert.deepEqual(
    groupLinesByUnit(lines).map((g) => [g.unit, g.lines.map((l) => l.id)]),
    [
      ["CAFE", [3]],
      ["PET_SHOP", [1, 4]],
      [null, [2]],
    ]
  );
  assert.deepEqual(groupLinesByUnit([]), []);
});

test("tema: tarjetas blancas sobre fondo claro; sobre fondo oscuro no quedan blancas", () => {
  const vars = (backgroundColor: string | null) =>
    themeCssVars({ ...THEME_DEFAULTS, backgroundColor }) as unknown as Record<string, string>;
  assert.equal(vars("#F7F3ED")["--card"], "0 0% 100%");
  assert.equal(vars("#1A2B1E")["--card"], vars("#1A2B1E")["--background"]);
  assert.equal(vars(null)["--card"], undefined);
});

test("tema: Jost se puede elegir en Apariencia", () => {
  assert.match(String(themeCssVars({ ...THEME_DEFAULTS, fontFamily: "jost" }).fontFamily), /--font-jost/);
});

test("módulo activo de la barra: miel, o invertido si el acento se le parece", () => {
  const vars = (color: string) => themeCssVars({ ...THEME_DEFAULTS, color }) as unknown as Record<string, string>;
  assert.equal(vars("#1a2b1e")["--nav-active"], "36 69% 63%");
  assert.equal(vars("#1a2b1e")["--nav-active-foreground"], "24 10% 12%");
  const alike = vars("#e0b060");
  assert.equal(alike["--nav-active"], alike["--primary-foreground"]);
  assert.equal(alike["--nav-active-foreground"], alike["--primary"]);
});
