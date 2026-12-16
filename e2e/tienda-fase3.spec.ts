import { expect, test, type Page } from "@playwright/test";
import { Prisma } from "@prisma/client";
import { db, loginAdmin } from "./helpers";
import { PUBLIC_PORT } from "../playwright.config";

// Tienda, Fase 3 (auditoría 15/12/2026): ficha del producto arriba de la
// descripción (ropa: talla, medidas, peso, razas y estado; juguetes:
// mordida y puntos clave), Guía de tallas editable, descripción con
// "Ver más" en el celular, tarjeta con "Pieza única" y tipo · talla
// completos, y aviso de precios con centavos en Productos.
const PUBLIC = `http://127.0.0.1:${PUBLIC_PORT}`;
const BRANCH = "branch-principal";
const STAMP = String(Date.now() % 100000000).padStart(8, "0");
const ROPA = `Ropa de segunda mano F3 ${STAMP}`;
const SUB = `Suéteres y sudaderas F3 ${STAMP}`;
const JUGUETES = `Juguetes F3 ${STAMP}`;
const NAMES = { sueter: `Suéter F3 ${STAMP}`, juguete: `Mordedor F3 ${STAMP}` };
const LONG =
  "Suéter tejido de punto suave, cálido y cómodo para los días fríos. " +
  "Tiene cuello alto que protege del viento y un corte que deja libres las patitas para caminar. " +
  "Se lava a mano con agua fría y jabón neutro; secar a la sombra para que conserve su forma. " +
  "Es una prenda de segunda mano revisada pieza por pieza antes de publicarla en la tienda.";
const ids: Record<keyof typeof NAMES, string> = { sueter: "", juguete: "" };
const variantIds: Record<keyof typeof NAMES, string> = { sueter: "", juguete: "" };

test.describe.configure({ mode: "serial" });

let originalGuide: unknown = null;
let originalStore = false;

test.beforeAll(async () => {
  const branch = await db.branch.findUniqueOrThrow({ where: { id: BRANCH } });
  originalGuide = branch.storeSizeGuide;
  originalStore = branch.onlineStoreEnabled;
  await db.branch.update({
    where: { id: BRANCH },
    data: {
      onlineStoreEnabled: true,
      storeSizeGuide: [
        { size: "S", neck: "22–26", chest: "34–38", back: "25", weight: "2 a 3" },
        { size: "M", neck: "27–30", chest: "39–43", back: "30", weight: "3 a 5" },
      ],
    },
  });
  const ropa = await db.productCategory.create({ data: { name: ROPA, businessUnit: "PET_SHOP" } });
  const sub = await db.productCategory.create({ data: { name: SUB, parentId: ropa.id, businessUnit: "PET_SHOP" } });
  const juguetes = await db.productCategory.create({ data: { name: JUGUETES, businessUnit: "PET_SHOP" } });
  const stockCategory = await db.ingredientCategory.upsert({ where: { name: "Pet Shop" }, update: {}, create: { name: "Pet Shop" } });

  const rows = [
    {
      key: "sueter" as const,
      qty: 1,
      product: {
        name: NAMES.sueter,
        categoryId: sub.id,
        onlineDescription: LONG,
        condition: "VERY_GOOD" as const,
        conditionNote: "Un hilo suelto en el puño",
        breedExamples: ["Pug", "Chihuahua"],
      },
      variant: { name: "Única", price: 180, size: "M", neckCm: 28, chestCm: 40, backCm: 30, weightMinKg: 3, weightMaxKg: 5 },
    },
    {
      key: "juguete" as const,
      qty: 3,
      product: {
        name: NAMES.juguete,
        categoryId: juguetes.id,
        onlineDescription: "Mordedor resistente.",
        chewLevel: "STRONG" as const,
        keyPoints: ["Madera natural libre de BPA", "Ayuda a limpiar los dientes", "No se astilla"],
        dogSizes: ["GRANDE" as const],
      },
      variant: { name: "Única", price: 228.81 },
    },
  ];
  for (const r of rows) {
    const product = await db.product.create({
      data: {
        ...r.product,
        type: "REVENTA_DIRECTA",
        isPerishable: false,
        variants: { create: [r.variant] },
        branchProducts: { create: { branchId: BRANCH } },
      },
      include: { variants: true },
    });
    ids[r.key] = product.id;
    variantIds[r.key] = product.variants[0].id;
    const item = await db.ingredient.create({
      data: { name: `${r.product.name} — Única`, categoryId: stockCategory.id, kind: "ATOMICO", baseUnit: "PIEZA", purchaseUnit: "PIEZA" },
    });
    await db.productVariant.update({ where: { id: product.variants[0].id }, data: { stockItemId: item.id } });
    await db.inventoryStock.create({ data: { ingredientId: item.id, stockLocationId: "stock-branch-principal", quantity: r.qty } });
  }
});

test.afterAll(async () => {
  await db.branch.update({
    where: { id: BRANCH },
    data: { onlineStoreEnabled: originalStore, storeSizeGuide: originalGuide === null ? Prisma.DbNull : (originalGuide as never) },
  });
  await db.product.updateMany({ where: { name: { in: Object.values(NAMES) } }, data: { isActive: false, showOnline: false } });
});

const noOverflow = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
const card = (page: Page, name: string) => page.getByTestId("tarjeta-producto").filter({ hasText: name });

test.describe("celular", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test("tarjeta: Pieza única, y tipo · talla completos", async ({ page }) => {
    await page.goto(`${PUBLIC}/tienda?q=${STAMP}`);
    const sueter = card(page, NAMES.sueter);
    await expect(sueter.getByText("Pieza única")).toBeVisible();
    const meta = sueter.getByText(`${SUB} · Talla M`);
    await expect(meta).toBeVisible();
    // Sin cortar: el texto completo cabe (puede ocupar 2 renglones).
    expect(await meta.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    const juguete = card(page, NAMES.juguete);
    await expect(juguete.getByText(JUGUETES, { exact: true })).toBeVisible();
    await expect(juguete.getByText(/Pieza única|Segunda mano/)).toHaveCount(0);
    await expect(juguete.getByText("$228.81")).toBeVisible();
    await noOverflow(page);
  });

  test("ficha de ropa: talla, medidas, peso, razas, estado, guía y Ver más", async ({ page }) => {
    await page.goto(`${PUBLIC}/tienda/producto/${ids.sueter}`);
    const sheet = page.getByRole("region", { name: "Ficha del producto" });
    await expect(sheet.locator("dt", { hasText: /^Talla$/ })).toBeVisible();
    await expect(sheet.locator("dd", { hasText: /^M$/ })).toBeVisible();
    await expect(sheet.getByText("Cuello 28 cm · Pecho 40 cm · Lomo 30 cm")).toBeVisible();
    await expect(sheet.getByText("3 a 5 kg")).toBeVisible();
    await expect(sheet.getByText("Pug, Chihuahua")).toBeVisible();
    await expect(sheet.getByText("Muy buena")).toBeVisible();
    await expect(sheet.getByText("Un hilo suelto en el puño")).toBeVisible();

    // La ficha va antes que la descripción.
    const sheetY = (await sheet.boundingBox())!.y;
    const descY = (await page.locator("#descripcion-producto").boundingBox())!.y;
    expect(sheetY).toBeLessThan(descY);

    // Descripción larga: recortada con "Ver más".
    const more = page.getByRole("button", { name: "Ver más" });
    await expect(more).toHaveAttribute("aria-expanded", "false");
    const collapsed = (await page.locator("#descripcion-producto").boundingBox())!.height;
    await more.click();
    await expect(page.getByRole("button", { name: "Ver menos" })).toHaveAttribute("aria-expanded", "true");
    expect((await page.locator("#descripcion-producto").boundingBox())!.height).toBeGreaterThan(collapsed);

    // Guía de tallas: la tabla de Configuración, con la talla de la prenda marcada.
    await sheet.getByRole("button", { name: "Guía de tallas" }).click();
    const guide = page.getByRole("dialog", { name: "Guía de tallas" });
    await expect(guide).toBeVisible();
    await expect(guide.getByRole("columnheader")).toHaveText(["Talla", "Cuello", "Pecho", "Lomo", "Peso"]);
    await expect(guide.getByRole("rowheader", { name: /M \(la de esta prenda\)/ })).toBeVisible();
    await noOverflow(page);
    await page.keyboard.press("Escape");
    await expect(guide).toBeHidden();
    await noOverflow(page);
  });

  test("ficha de juguete: mordida, tamaño de perro y puntos clave; sin guía", async ({ page }) => {
    await page.goto(`${PUBLIC}/tienda/producto/${ids.juguete}`);
    const sheet = page.getByRole("region", { name: "Ficha del producto" });
    await expect(sheet.getByText("Fuerte")).toBeVisible();
    await expect(sheet.getByText("Grande", { exact: true })).toBeVisible();
    await expect(sheet.getByRole("listitem")).toHaveText([
      "Madera natural libre de BPA",
      "Ayuda a limpiar los dientes",
      "No se astilla",
    ]);
    await expect(sheet.getByRole("button", { name: "Guía de tallas" })).toHaveCount(0);
    // Descripción corta: sin "Ver más".
    await expect(page.getByRole("button", { name: "Ver más" })).toHaveCount(0);
    await noOverflow(page);
  });
});

test.describe("administración", () => {
  async function openPetProduct(page: Page, name: string) {
    await page.goto("/productos");
    await page.getByRole("button", { name: "Pet Shop", exact: true }).click();
    await page.getByLabel("Buscar producto").fill(name);
    await page.getByText(name).first().click();
    await expect(page.getByRole("heading", { name })).toBeVisible();
  }

  test("Productos: ficha de la prenda y precio con centavos", async ({ page }) => {
    await loginAdmin(page);
    await openPetProduct(page, NAMES.juguete);
    await expect(page.getByText("Este precio tiene centavos")).toBeVisible();
    await page.getByRole("button", { name: "Redondear a $229.00" }).click();
    await expect
      .poll(async () => (await db.productVariant.findUniqueOrThrow({ where: { id: variantIds.juguete } })).price.toNumber())
      .toBe(229);
    await expect(page.getByText("Este precio tiene centavos")).toHaveCount(0);

    await openPetProduct(page, NAMES.sueter);
    await page.getByLabel("Estado", { exact: true }).selectOption("LIKE_NEW");
    await page.getByLabel(/^Cuello \(cm\) de/).fill("29,5");
    await page.getByLabel("Razas de ejemplo").fill("Pug, Chihuahua, Pug, Yorkie");
    await page.getByRole("button", { name: "Guardar tienda en línea" }).click();
    await expect
      .poll(async () => (await db.product.findUniqueOrThrow({ where: { id: ids.sueter } })).condition)
      .toBe("LIKE_NEW");
    const saved = await db.product.findUniqueOrThrow({ where: { id: ids.sueter }, include: { variants: true } });
    expect(saved.breedExamples).toEqual(["Pug", "Chihuahua", "Yorkie"]);
    expect(saved.variants[0].neckCm?.toNumber()).toBe(29.5);
    expect(saved.variants[0].weightMaxKg?.toNumber()).toBe(5);

    // Ya con lo guardado en pantalla ("29,5" → 29.5).
    await expect(page.getByLabel(/^Cuello \(cm\) de/)).toHaveValue("29.5");
    // Peso mínimo mayor que el máximo: error y no se guarda.
    await page.getByLabel(/^Peso mín\. \(kg\) de/).fill("9");
    await page.getByRole("button", { name: "Guardar tienda en línea" }).click();
    await expect(page.getByText("El peso mínimo no puede ser mayor que el máximo.")).toBeVisible();
  });

  test("Configuración → Sitio web: guía de tallas editable", async ({ page }) => {
    await loginAdmin(page);
    await page.goto("/configuracion/sitio-web");
    await expect(page.getByLabel("Talla, fila 2")).toHaveValue("M");
    await page.getByRole("button", { name: "Agregar talla" }).click();
    await page.getByLabel("Talla, fila 3").fill("L");
    await page.getByLabel("Pecho (cm), fila 3").fill("44–50");
    // La guía es la última tarjeta de la página.
    await page.getByRole("button", { name: "Guardar", exact: true }).last().click();
    await expect
      .poll(async () => (await db.branch.findUniqueOrThrow({ where: { id: BRANCH } })).storeSizeGuide)
      .toEqual([
        { size: "S", neck: "22–26", chest: "34–38", back: "25", weight: "2 a 3" },
        { size: "M", neck: "27–30", chest: "39–43", back: "30", weight: "3 a 5" },
        { size: "L", neck: "", chest: "44–50", back: "", weight: "" },
      ]);
  });
});
