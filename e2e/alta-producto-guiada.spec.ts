import { expect, test } from "@playwright/test";
import { addTestPhoto, db, loginAdmin, startNewProduct } from "./helpers";

// Alta guiada (components/productos/new-product-form.tsx): negocio →
// categoría (solo las del negocio) → producto con lo que pide la categoría →
// costo y precio → existencias → código de barras.
const STAMP = String(Date.now() % 100000000).padStart(8, "0");
const ROPA = `Ropa Alta ${STAMP}`;
const LIMPIEZA = `Limpieza Alta ${STAMP}`;
const PREMIOS = `Comestibles Alta ${STAMP}`;
const BEBIDAS = `Bebidas Alta ${STAMP}`;
const POSTRES = `Postres Alta ${STAMP}`;
const CAMAS = `Camas Alta ${STAMP}`;
const SOLO_TALLA = `Collares Alta ${STAMP}`;

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  await db.productCategory.createMany({
    data: [
      { name: ROPA, businessUnit: "PET_SHOP", traits: ["TALLA", "MEDIDAS", "COLOR", "CONDICION"] },
      { name: LIMPIEZA, businessUnit: "PET_SHOP", traits: [] },
      { name: PREMIOS, businessUnit: "PET_SHOP", traits: ["COMESTIBLE", "TAMANO_PERRO"] },
      { name: BEBIDAS, businessUnit: "CAFE", traits: ["PREPARADO"] },
      { name: POSTRES, businessUnit: "CAFE", traits: [] },
      { name: CAMAS, businessUnit: "PET_SHOP", traits: ["TAMANO", "COLOR"] },
      { name: SOLO_TALLA, businessUnit: "PET_SHOP", traits: ["TALLA"] },
    ],
  });
});

// Lo creado aquí no debe quedar a la vista en la tienda de las otras pruebas.
test.afterAll(async () => {
  await db.product.updateMany({ where: { name: { contains: `Alta ${STAMP}` } }, data: { isActive: false } });
  await db.productVariant.updateMany({ where: { product: { name: { contains: `Alta ${STAMP}` } } }, data: { isActive: false } });
});

test("ropa con tallas: medidas, costo con proveedor nuevo, existencias y códigos", async ({ page }) => {
  const name = `Suéter Alta ${STAMP}`;
  // Único por corrida (12 dígitos + verificador).
  const factoryCode = `75${STAMP}12`;
  await loginAdmin(page);
  await page.goto("/productos");
  await page.getByRole("button", { name: "+ Nuevo producto" }).click();
  // Solo se ve el paso 1 hasta elegir negocio.
  await expect(page.getByRole("group", { name: "Categoría", exact: true })).toHaveCount(0);
  await page.getByRole("group", { name: "Negocio" }).getByRole("button", { name: "Pet Shop", exact: true }).click();
  const chips = page.getByRole("group", { name: "Categoría", exact: true });
  await expect(chips.getByRole("button", { name: ROPA, exact: true })).toBeVisible();
  // Solo las categorías de Pet Shop.
  await expect(chips.getByRole("button", { name: BEBIDAS, exact: true })).toHaveCount(0);
  await chips.getByRole("button", { name: ROPA, exact: true }).click();
  await expect(page.getByText("Esta categoría pide: Talla · Medidas de ropa · Color · Estado de la pieza.")).toBeVisible();

  await page.getByLabel("Nombre", { exact: true }).fill(name);
  await addTestPhoto(page);
  await page.getByLabel("Características (hasta 4, opcional)").fill("Lavable en lavadora");
  await page.getByLabel("Características (hasta 4, opcional)").press("Enter");
  await page.getByLabel("Estado de la pieza").selectOption("LIKE_NEW");
  // Lo que no pide la ropa no aparece.
  await expect(page.getByText(/Ingredientes que pueden dar alergia/)).toHaveCount(0);
  await expect(page.getByLabel("Nivel de mordida (opcional)")).toHaveCount(0);
  await expect(page.getByText("Temperatura", { exact: true })).toHaveCount(0);

  await page.getByRole("group", { name: "¿Tiene variantes?" }).getByRole("button", { name: /^Sí/ }).click();
  // La ropa sugiere Talla y Color como propiedades; el nombre se arma solo.
  const props = page.getByRole("group", { name: "Propiedades de las variantes" });
  await expect(props.getByRole("button", { name: "Talla", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(props.getByRole("button", { name: "Color", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "+ Agregar variante" }).click();
  const talla = page.getByLabel("Talla", { exact: true });
  await talla.nth(0).fill("S");
  await talla.nth(1).fill("M");
  await page.getByLabel("Color", { exact: true }).nth(0).fill("Rojo");
  await page.getByLabel("Color", { exact: true }).nth(1).fill("Rojo");
  await page.getByLabel("Pecho (cm)").nth(0).fill("40");
  await page.getByLabel("Pecho (cm)").nth(1).fill("46");

  // 4. Costo y precio
  await page.getByLabel("Costo", { exact: true }).nth(0).fill("80");
  await page.getByLabel("Costo", { exact: true }).nth(1).fill("90");
  await page.getByLabel("Precio", { exact: true }).nth(0).fill("200");
  await expect(page.getByText("Margen 60%")).toBeVisible();
  await page.getByLabel("Precio", { exact: true }).nth(1).fill("220");
  await page.getByLabel("Proveedor (opcional)").selectOption("__nuevo__");
  await page.getByLabel("Nombre del proveedor").fill(`Bazar Alta ${STAMP}`);

  // 5. Existencias y 6. Código
  await page.getByLabel("S · Rojo", { exact: true }).fill("2");
  await page.getByLabel("M · Rojo", { exact: true }).fill("1");
  await page
    .getByRole("group", { name: "Código de M · Rojo" })
    .getByRole("button", { name: "Usar el del producto" })
    .click();
  await page.getByLabel("Código del fabricante").fill(`${factoryCode}${checkDigit(factoryCode)}`);
  await page.getByRole("button", { name: "Crear producto" }).click();

  await expect.poll(async () => (await db.product.findFirst({ where: { name } }))?.id ?? null).not.toBeNull();
  const product = await db.product.findFirstOrThrow({
    where: { name },
    include: { variants: { orderBy: { name: "asc" }, include: { stockItem: { include: { suppliers: { include: { supplier: true } } } } } } },
  });
  expect(product).toMatchObject({
    type: "REVENTA_DIRECTA",
    condition: "LIKE_NEW",
    keyPoints: ["Lavable en lavadora"],
    variantProperties: ["Talla", "Color"],
  });
  const s = product.variants.find((v) => v.name === "S · Rojo")!;
  const m = product.variants.find((v) => v.name === "M · Rojo")!;
  expect([s.name, s.size, s.color, s.chestCm?.toNumber(), s.propertyValues]).toEqual(["S · Rojo", "S", "Rojo", 40, ["S", "Rojo"]]);
  expect([m.name, m.size, m.chestCm?.toNumber()]).toEqual(["M · Rojo", "M", 46]);
  expect(s.barcode).toMatch(/^20\d{11}$/);
  expect(m.barcode).toBe(`${factoryCode}${checkDigit(factoryCode)}`);
  const [cost] = s.stockItem!.suppliers;
  expect([cost.cost.toNumber(), cost.costUnit, cost.isSelected, cost.supplier.name]).toEqual([80, "PIEZA", true, `Bazar Alta ${STAMP}`]);
  expect(m.stockItem!.suppliers[0].supplierId).toBe(cost.supplierId);
  const stock = await db.inventoryStock.findMany({ where: { ingredientId: { in: [s.stockItemId!, m.stockItemId!] } } });
  expect(stock.map((x) => x.quantity.toNumber()).sort()).toEqual([1, 2]);
});

test("categoría sin características: solo nombre, precio, existencias y código; el código repetido se avisa", async ({ page }) => {
  const taken = await db.productVariant.findFirstOrThrow({ where: { barcode: { not: null } }, include: { product: true } });
  await loginAdmin(page);
  await startNewProduct(page, "Pet Shop", LIMPIEZA);
  await expect(page.getByText("Esta categoría pide: Solo nombre, precio y existencias.")).toBeVisible();
  await page.getByLabel("Nombre", { exact: true }).fill(`Desengrasante Alta ${STAMP}`);
  await expect(page.getByLabel("Talla", { exact: true })).toHaveCount(0);
  await expect(page.getByLabel("Color", { exact: true })).toHaveCount(0);
  await expect(page.getByText(/Ingredientes que pueden dar alergia/)).toHaveCount(0);
  await addTestPhoto(page);
  await page.getByLabel("Costo", { exact: true }).fill("50");
  await page.getByLabel("Precio", { exact: true }).fill("95");
  await page.getByLabel("Piezas").fill("3");
  await page.getByRole("group", { name: "Código del producto" }).getByRole("button", { name: "Usar el del producto" }).click();
  await page.getByLabel("Código del fabricante").fill(taken.barcode!);
  await page.getByRole("button", { name: "Crear producto" }).click();
  await expect(page.getByText(`El código ${taken.barcode} ya es de ${taken.product.name}`)).toBeVisible();

  await page.getByRole("group", { name: "Código del producto" }).getByRole("button", { name: "Sin código" }).click();
  await page.getByRole("button", { name: "Crear producto" }).click();
  await expect.poll(async () => (await db.product.findFirst({ where: { name: `Desengrasante Alta ${STAMP}` } }))?.id ?? null).not.toBeNull();
  const product = await db.product.findFirstOrThrow({ where: { name: `Desengrasante Alta ${STAMP}` }, include: { variants: true } });
  expect(product.variants[0]).toMatchObject({ name: "Única", barcode: null });
});

test("comestible: ingredientes y caducidad obligatoria con existencias", async ({ page }) => {
  const name = `Premio Alta ${STAMP}`;
  await loginAdmin(page);
  await startNewProduct(page, "Pet Shop", PREMIOS);
  await page.getByLabel("Nombre", { exact: true }).fill(name);
  await page.getByLabel("Ingredientes que pueden dar alergia (opcional)").fill("pollo");
  await page.getByLabel("Ingredientes que pueden dar alergia (opcional)").press("Enter");
  await page.getByRole("group", { name: /Tamaño de perro/ }).getByRole("button", { name: "Chico" }).click();
  await addTestPhoto(page);
  await page.getByLabel("Costo", { exact: true }).fill("30");
  await page.getByLabel("Precio", { exact: true }).fill("60");
  await page.getByLabel("Piezas").fill("10");
  await page.getByRole("button", { name: "Crear producto" }).click();
  await expect(page.getByText(/es comestible, captura la caducidad/)).toBeVisible();
  await page.getByLabel("Caducidad").fill("2027-06-30");
  await page.getByLabel("Lote (opcional)").fill("P-77");
  await page.getByRole("button", { name: "Crear producto" }).click();
  await expect.poll(async () => (await db.product.findFirst({ where: { name } }))?.id ?? null).not.toBeNull();
  const product = await db.product.findFirstOrThrow({ where: { name }, include: { variants: true } });
  expect(product).toMatchObject({ allergenTags: ["pollo"], tracksExpiration: true, dogSizes: ["CHICO"] });
  const batch = await db.ingredientBatch.findFirstOrThrow({ where: { ingredientId: product.variants[0].stockItemId! } });
  expect([batch.lotNumber, batch.expirationDate?.toISOString().slice(0, 10)]).toEqual(["P-77", "2027-06-30"]);
});

test("Cafetería: bebidas piden receta sin existencias ni código; postres solo precio y código", async ({ page }) => {
  await loginAdmin(page);
  await startNewProduct(page, "Cafetería", BEBIDAS);
  // Solo categorías de Cafetería.
  await expect(page.getByRole("group", { name: "Categoría", exact: true }).getByRole("button", { name: ROPA })).toHaveCount(0);
  await page.getByLabel("Nombre", { exact: true }).fill(`Bebida Alta ${STAMP}`);
  await expect(page.getByText("Temperatura", { exact: true })).toBeVisible();
  await expect(page.getByText("Receta", { exact: true })).toBeVisible();
  await page.getByLabel("Precio", { exact: true }).fill("55");
  await expect(page.getByText(/Costo de receta/)).toBeVisible();
  await expect(page.getByRole("heading", { name: /Existencias/ })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: /Código de barras/ })).toHaveCount(0);

  await startNewProduct(page, "Cafetería", POSTRES);
  const name = `Pay Alta ${STAMP}`;
  await page.getByLabel("Nombre", { exact: true }).fill(name);
  // Café: la foto sí es obligatoria; el costo no se pide.
  await addTestPhoto(page);
  await expect(page.getByLabel("Costo", { exact: true })).toHaveCount(0);
  await page.getByLabel("Precio", { exact: true }).fill("70");
  await expect(page.getByRole("heading", { name: /Existencias/ })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: /Código de barras/ })).toBeVisible();
  await page.getByRole("button", { name: "Crear producto" }).click();
  await expect.poll(async () => (await db.product.findFirst({ where: { name } }))?.id ?? null).not.toBeNull();
  const product = await db.product.findFirstOrThrow({ where: { name }, include: { variants: true, category: true } });
  expect(product.type).toBe("REVENTA_DIRECTA");
  expect(product.category.businessUnit).toBe("CAFE");
  expect(product.variants[0].barcode).toMatch(/^20\d{11}$/);
});

test("categoría nueva dentro de otra: hereda lo que pide y queda guardada", async ({ page }) => {
  const sub = `Chamarras Alta ${STAMP}`;
  const name = `Chamarra Alta ${STAMP}`;
  await loginAdmin(page);
  await page.goto("/productos");
  await page.getByRole("button", { name: "+ Nuevo producto" }).click();
  await page.getByRole("group", { name: "Negocio" }).getByRole("button", { name: "Pet Shop", exact: true }).click();
  await page.getByRole("group", { name: "Categoría", exact: true }).getByRole("button", { name: "Nueva categoría" }).click();
  await page.getByLabel("Nombre de la categoría").fill(sub);
  await page.getByLabel("Dentro de").selectOption({ label: ROPA });
  await expect(page.getByLabel(`Pide lo mismo que ${ROPA}`)).toBeChecked();
  await expect(page.getByText("Esta categoría pide: Talla · Medidas de ropa · Color · Estado de la pieza.")).toBeVisible();
  await page.getByLabel("Nombre", { exact: true }).fill(name);
  await page.getByLabel("Talla", { exact: true }).fill("L");
  await addTestPhoto(page);
  await page.getByLabel("Costo", { exact: true }).fill("70");
  await page.getByLabel("Precio", { exact: true }).fill("150");
  await page.getByRole("button", { name: "Crear producto" }).click();
  await expect.poll(async () => (await db.product.findFirst({ where: { name } }))?.id ?? null).not.toBeNull();
  const category = await db.productCategory.findUniqueOrThrow({ where: { name: sub }, include: { parent: true } });
  expect(category).toMatchObject({ businessUnit: "PET_SHOP", inheritTraits: true, traits: [] });
  expect(category.parent?.name).toBe(ROPA);
  const product = await db.product.findFirstOrThrow({ where: { name }, include: { variants: true } });
  expect(product.variants[0].size).toBe("L");
});

function checkDigit(body: string) {
  let sum = 0;
  body
    .split("")
    .reverse()
    .forEach((d, i) => (sum += Number(d) * (i % 2 === 0 ? 3 : 1)));
  return String((10 - (sum % 10)) % 10);
}

test("foto y costo obligatorios; oculto en la tienda, alerta de stock bajo y ubicación", async ({ page }) => {
  const name = `Shampoo Alta ${STAMP}`;
  await loginAdmin(page);
  await startNewProduct(page, "Pet Shop", LIMPIEZA);
  await page.getByLabel("Nombre", { exact: true }).fill(name);
  await page.getByLabel("Precio", { exact: true }).fill("120");
  await page.getByLabel("Piezas").fill("3");
  await page.getByRole("group", { name: "Código del producto" }).getByRole("button", { name: "Sin código" }).click();
  await page.getByRole("button", { name: "Crear producto" }).click();
  await expect(page.getByText("Sube al menos una foto del producto (paso 3).")).toBeVisible();
  await addTestPhoto(page);
  await page.getByRole("button", { name: "Crear producto" }).click();
  await expect(page.getByText("Captura el costo por pieza.")).toBeVisible();
  await page.getByLabel("Costo", { exact: true }).fill("60");
  await page.getByLabel("Ocultar en la tienda en línea").check();
  await page.getByLabel("Avisar cuando queden (opcional)").fill("3");
  await page.getByLabel("Ubicación en almacén (opcional)").fill("  Estante   B2 ");
  await page.getByRole("button", { name: "Crear producto" }).click();

  await expect.poll(async () => (await db.product.findFirst({ where: { name } }))?.id ?? null).not.toBeNull();
  const product = await db.product.findFirstOrThrow({ where: { name }, include: { variants: { include: { stockItem: true } } } });
  expect(product.showOnline).toBe(false);
  expect(product.imageUrl).toBeTruthy();
  const item = product.variants[0].stockItem!;
  expect(item.storageLocation).toBe("Estante B2");
  const alert = await db.reorderPoint.findFirstOrThrow({ where: { ingredientId: item.id } });
  expect(alert.manualThreshold.toNumber()).toBe(3);

  // 3 piezas con alerta en 3: sale como stock bajo en el Resumen y en Compras, con su ubicación.
  await page.goto("/administracion");
  await page.getByTestId("stock-resumen").getByRole("link", { name: "Pedir lo que falta" }).click();
  await page.waitForURL("**/compras");
  const low = page.getByTestId("stock-bajo");
  await expect(low.getByText(item.name, { exact: true })).toBeVisible();
  await expect(low.getByText("📍 Estante B2")).toBeVisible();

  // Se cambian desde la variante del producto; vacío quita la alerta.
  await page.goto("/productos");
  await page.getByRole("group", { name: "Negocio" }).getByRole("button", { name: "Pet Shop", exact: true }).click();
  await page.getByRole("navigation", { name: "Categorías" }).getByRole("button", { name: LIMPIEZA, exact: true }).click();
  await page.getByText(name, { exact: true }).click();
  await page.getByRole("button", { name: /Única/ }).first().click();
  await expect(page.getByLabel("Avisar cuando queden", { exact: true })).toHaveValue("3");
  await page.getByLabel("Avisar cuando queden", { exact: true }).fill("");
  await page.getByLabel("Ubicación en almacén", { exact: true }).fill("Bodega");
  await page.getByRole("button", { name: "Guardar" }).nth(1).click();
  await expect(page.getByText("Alerta y ubicación guardadas.")).toBeVisible();
  await expect.poll(async () => (await db.ingredient.findUniqueOrThrow({ where: { id: item.id } })).storageLocation).toBe("Bodega");
  expect(await db.reorderPoint.count({ where: { ingredientId: item.id } })).toBe(0);
});

test("propiedades libres: aroma y tamaño, sin repetir; se editan y se agregan variantes con ellas", async ({ page }) => {
  const name = `Vela Alta ${STAMP}`;
  await loginAdmin(page);
  await startNewProduct(page, "Pet Shop", LIMPIEZA);
  await page.getByLabel("Nombre", { exact: true }).fill(name);
  await addTestPhoto(page);
  await page.getByRole("group", { name: "¿Tiene variantes?" }).getByRole("button", { name: /^Sí/ }).click();
  // Sin talla ni color en la categoría: ninguna propiedad elegida, nombre libre.
  await expect(page.getByLabel("Variante 1")).toBeVisible();
  const props = page.getByRole("group", { name: "Propiedades de las variantes" });
  await props.getByRole("button", { name: "Aroma", exact: true }).click();
  await page.getByLabel("Otra").fill("tamaño de frasco");
  await page.getByRole("group", { name: /En qué cambian/ }).getByRole("button", { name: "Agregar", exact: true }).click();
  await expect(props.getByRole("button", { name: "Tamaño de frasco" })).toHaveAttribute("aria-pressed", "true");
  // Con 2 elegidas no se puede una tercera.
  await expect(props.getByRole("button", { name: "Color", exact: true })).toBeDisabled();

  await page.getByRole("button", { name: "+ Agregar variante" }).click();
  await page.getByLabel("Aroma", { exact: true }).nth(0).fill("Lavanda");
  await page.getByLabel("Tamaño de frasco", { exact: true }).nth(0).fill("Chico");
  await page.getByLabel("Aroma", { exact: true }).nth(1).fill("lavanda");
  await page.getByLabel("Tamaño de frasco", { exact: true }).nth(1).fill("chico");
  for (const i of [0, 1]) {
    await page.getByLabel("Costo", { exact: true }).nth(i).fill("40");
    await page.getByLabel("Precio", { exact: true }).nth(i).fill("90");
  }
  await page.getByRole("button", { name: "Crear producto" }).click();
  await expect(page.getByText("Hay dos variantes lavanda · chico: cambia alguna.")).toBeVisible();
  await page.getByLabel("Tamaño de frasco", { exact: true }).nth(1).fill("Grande");
  await page.getByRole("button", { name: "Crear producto" }).click();
  await expect.poll(async () => (await db.product.findFirst({ where: { name } }))?.id ?? null).not.toBeNull();
  const product = await db.product.findFirstOrThrow({ where: { name }, include: { variants: { orderBy: { name: "asc" } } } });
  expect(product.variantProperties).toEqual(["Aroma", "Tamaño de frasco"]);
  expect(product.variants.map((v) => v.name)).toEqual(["Lavanda · Chico", "lavanda · Grande"]);
  expect(product.variants[0].color).toBeNull();

  // Agregar otra variante al producto: pide aroma y tamaño, no talla ni color.
  await page.goto("/productos");
  await page.getByRole("group", { name: "Negocio" }).getByRole("button", { name: "Pet Shop", exact: true }).click();
  await page.getByLabel("Buscar producto").fill(name);
  await page.getByText(name, { exact: true }).first().click();
  await page.getByRole("button", { name: "Agregar variante", exact: true }).click();
  await expect(page.getByLabel("Talla (opcional)")).toHaveCount(0);
  await page.getByLabel("Aroma", { exact: true }).fill("Coco");
  await page.getByLabel("Tamaño de frasco", { exact: true }).fill("Chico");
  await page.getByLabel("Precio", { exact: true }).fill("95");
  await page.getByRole("button", { name: "Agregar variante", exact: true }).click();
  await expect.poll(async () => (await db.productVariant.findFirst({ where: { productId: product.id, name: "Coco · Chico" } }))?.propertyValues ?? null).toEqual([
    "Coco",
    "Chico",
  ]);
});

test("producto ya creado: se cambian sus propiedades y los nombres se arman solos", async ({ page }) => {
  const name = `Collar Alta ${STAMP}`;
  const category = await db.productCategory.findFirstOrThrow({ where: { name: ROPA } });
  // Como quedaron los productos viejos: solo talla y color sueltos.
  const product = await db.product.create({
    data: {
      name,
      categoryId: category.id,
      type: "REVENTA_DIRECTA",
      variants: {
        create: [
          { name: "Chico", price: 120, size: "S", color: "Rojo" },
          { name: "Grande", price: 150, size: "L", color: "Rojo" },
        ],
      },
      branchProducts: { create: { branchId: "branch-principal" } },
    },
  });
  await loginAdmin(page);
  await page.goto("/productos");
  await page.getByRole("group", { name: "Negocio" }).getByRole("button", { name: "Pet Shop", exact: true }).click();
  await page.getByLabel("Buscar producto").fill(name);
  await page.getByText(name, { exact: true }).first().click();
  await expect(page.getByText("Sin propiedades: cada variante lleva un nombre libre.")).toBeVisible();
  await page.getByRole("button", { name: "Cambiar propiedades" }).click();

  const props = page.getByRole("group", { name: "Propiedades del producto" });
  // Talla y Color arrancan con lo que ya tenían las variantes.
  await props.getByRole("button", { name: "Talla", exact: true }).click();
  await props.getByRole("button", { name: "Color", exact: true }).click();
  await expect(page.getByLabel("Talla de Chico")).toHaveValue("S");
  await expect(page.getByLabel("Color de Grande")).toHaveValue("Rojo");
  await expect(props.getByRole("button", { name: "Aroma", exact: true })).toBeDisabled();
  // Cambiar Talla por una propia: el color se queda.
  await props.getByRole("button", { name: "Talla", exact: true }).click();
  await page.getByLabel("Otra").fill("largo de correa");
  await page.getByRole("button", { name: "Agregar", exact: true }).click();
  await page.getByRole("button", { name: "Invertir orden" }).click();
  await page.getByLabel("Largo de correa de Chico").fill("1 m");
  await page.getByLabel("Largo de correa de Grande").fill("1 m");
  await expect(page.getByText("Dos variantes quedarían iguales: 1 m · Rojo.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Guardar propiedades" })).toBeDisabled();
  await page.getByLabel("Largo de correa de Grande").fill("2 m");
  await page.getByRole("button", { name: "Guardar propiedades" }).click();
  await expect(page.getByText("Cambian en Largo de correa y Color.")).toBeVisible();

  const saved = await db.product.findUniqueOrThrow({ where: { id: product.id }, include: { variants: { orderBy: { price: "asc" } } } });
  expect(saved.variantProperties).toEqual(["Largo de correa", "Color"]);
  expect(saved.variants.map((v) => [v.name, v.propertyValues, v.size, v.color])).toEqual([
    ["1 m · Rojo", ["1 m", "Rojo"], null, "Rojo"],
    ["2 m · Rojo", ["2 m", "Rojo"], null, "Rojo"],
  ]);
  // La tabla de variantes ya muestra los nombres nuevos.
  await expect(page.getByRole("button", { name: "Abrir 2 m · Rojo" })).toBeVisible();
});

test("Talla, Medidas de ropa y Tamaño son casillas separadas", async ({ page }) => {
  await loginAdmin(page);
  // Solo Talla: pide la talla, sin medidas de ropa ni razas.
  await startNewProduct(page, "Pet Shop", SOLO_TALLA);
  await expect(page.getByText("Esta categoría pide: Talla.")).toBeVisible();
  await page.getByLabel("Nombre", { exact: true }).fill(`Collar Alta ${STAMP}`);
  await expect(page.getByLabel("Talla", { exact: true })).toBeVisible();
  await expect(page.getByText("Medidas (opcional)")).toHaveCount(0);
  await expect(page.getByLabel("Razas de ejemplo (opcional)")).toHaveCount(0);

  // Tamaño sin variantes: se captura y queda como su propiedad.
  const cama = `Cama Alta ${STAMP}`;
  await startNewProduct(page, "Pet Shop", CAMAS);
  await expect(page.getByText("Esta categoría pide: Tamaño · Color.")).toBeVisible();
  await page.getByLabel("Nombre", { exact: true }).fill(cama);
  await addTestPhoto(page);
  await expect(page.getByLabel("Talla", { exact: true })).toHaveCount(0);
  await page.getByLabel("Tamaño (opcional)").fill("Mediano");
  await page.getByLabel("Color", { exact: true }).fill("Gris");
  await page.getByLabel("Costo", { exact: true }).fill("300");
  await page.getByLabel("Precio", { exact: true }).fill("650");
  await page.getByRole("button", { name: "Crear producto" }).click();
  await expect.poll(async () => (await db.product.findFirst({ where: { name: cama } }))?.id ?? null).not.toBeNull();
  const single = await db.product.findFirstOrThrow({ where: { name: cama }, include: { variants: true } });
  expect(single.variantProperties).toEqual(["Tamaño"]);
  expect(single.variants[0]).toMatchObject({ name: "Única", propertyValues: ["Mediano"], color: "Gris" });

  // Con variantes, la categoría sugiere Tamaño y Color como propiedades.
  await startNewProduct(page, "Pet Shop", CAMAS);
  await page.getByLabel("Nombre", { exact: true }).fill(`Cama doble Alta ${STAMP}`);
  await page.getByRole("group", { name: "¿Tiene variantes?" }).getByRole("button", { name: /^Sí/ }).click();
  const props = page.getByRole("group", { name: "Propiedades de las variantes" });
  await expect(props.getByRole("button", { name: "Tamaño", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(props.getByRole("button", { name: "Color", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(props.getByRole("button", { name: "Talla", exact: true })).toHaveAttribute("aria-pressed", "false");

  // En la categoría son 3 casillas.
  await page.goto("/productos");
  await page.getByRole("group", { name: "Negocio" }).getByRole("button", { name: "Pet Shop", exact: true }).click();
  await page.getByRole("navigation", { name: "Categorías" }).getByRole("button", { name: `Editar categoría ${CAMAS}` }).click();
  const dialog = page.getByRole("dialog", { name: "Editar categoría" });
  await expect(dialog.getByRole("checkbox", { name: /^Talla/ })).not.toBeChecked();
  await expect(dialog.getByRole("checkbox", { name: /^Medidas de ropa/ })).not.toBeChecked();
  await expect(dialog.getByRole("checkbox", { name: /^Tamaño Tamaño de cada variante/ })).toBeChecked();
  await dialog.getByRole("checkbox", { name: /^Medidas de ropa/ }).check();
  await dialog.getByRole("button", { name: "Guardar" }).click();
  await expect(page.getByText("Categoría actualizada.")).toBeVisible();
  expect((await db.productCategory.findUniqueOrThrow({ where: { name: CAMAS } })).traits).toEqual(["MEDIDAS", "TAMANO", "COLOR"]);
});
