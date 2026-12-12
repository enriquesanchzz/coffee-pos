import { expect, test } from "@playwright/test";
import { deflateSync } from "node:zlib";
import { db, loginAdmin } from "./helpers";
import { PUBLIC_PORT } from "../playwright.config";

// Galería de fotos y descripción de un producto de Pet Shop: se editan en
// la ficha del producto y se ven en la tienda en línea.
const PUBLIC = `http://127.0.0.1:${PUBLIC_PORT}`;
const STAMP = String(Date.now() % 100000000);
const PRODUCT = `Juguete Fotos ${STAMP}`;

// PNG de 2×2 de un color (suficiente para /api/uploads).
function png(r: number, g: number, b: number) {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf: Buffer) => {
    let c = 0xffffffff;
    for (const byte of buf) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc(body));
    return Buffer.concat([len, body, sum]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(2, 0);
  ihdr.writeUInt32BE(2, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const row = Buffer.from([0, r, g, b, r, g, b]);
  const raw = Buffer.concat([row, row]);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

test("varias fotos y descripción en la ficha, y la galería en la tienda", async ({ page }) => {
  const category = await db.productCategory.create({ data: { name: `Juguetes Fotos ${STAMP}`, businessUnit: "PET_SHOP" } });
  const product = await db.product.create({
    data: {
      name: PRODUCT,
      categoryId: category.id,
      type: "REVENTA_DIRECTA",
      isPerishable: false,
      variants: { create: { name: "Única", price: 99 } },
      branchProducts: { create: { branchId: "branch-principal" } },
    },
    include: { variants: true },
  });

  await loginAdmin(page);
  await page.goto("/productos");
  await page.getByRole("button", { name: "Pet Shop", exact: true }).click();
  await page.getByLabel("Buscar producto").fill(PRODUCT);
  await page.getByText(PRODUCT).first().click();

  await page.locator(`#product-photos-${product.id}`).setInputFiles([
    { name: "roja.png", mimeType: "image/png", buffer: png(220, 40, 40) },
    { name: "azul.png", mimeType: "image/png", buffer: png(40, 40, 220) },
  ]);
  await expect(page.getByRole("img", { name: "Foto principal" })).toBeVisible();
  await expect(page.getByRole("img", { name: "Foto 2" })).toBeVisible();
  await page.getByLabel("Descripción (opcional)").fill("Mordedera de hule natural.");
  await page.getByRole("button", { name: "Guardar fotos y descripción" }).click();
  await expect
    .poll(async () => (await db.product.findUniqueOrThrow({ where: { id: product.id } })).imageUrls.length)
    .toBe(1);
  const saved = await db.product.findUniqueOrThrow({ where: { id: product.id } });
  expect(saved.imageUrl).toMatch(/^\/media\/.+\.webp$/);
  expect(saved.onlineDescription).toBe("Mordedera de hule natural.");

  // La segunda pasa a ser la principal (después de que la ficha se recarga).
  await expect(page.getByRole("button", { name: "Guardar fotos y descripción" })).toBeDisabled();
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Hacer principal la foto 2" }).click();
  await page.getByRole("button", { name: "Guardar fotos y descripción" }).click();
  await expect
    .poll(async () => (await db.product.findUniqueOrThrow({ where: { id: product.id } })).imageUrl)
    .toBe(saved.imageUrls[0]);

  // En la tienda: galería con las dos fotos.
  const stockCategory = await db.ingredientCategory.upsert({ where: { name: "Pet Shop" }, update: {}, create: { name: "Pet Shop" } });
  const item = await db.ingredient.create({
    data: { name: `${PRODUCT} — Única`, categoryId: stockCategory.id, kind: "ATOMICO", baseUnit: "PIEZA", purchaseUnit: "PIEZA" },
  });
  await db.productVariant.update({ where: { id: product.variants[0].id }, data: { stockItemId: item.id } });
  await db.inventoryStock.create({ data: { ingredientId: item.id, stockLocationId: "stock-branch-principal", quantity: 5 } });
  await db.branch.updateMany({ data: { onlineStoreEnabled: true } });
  try {
    await page.goto(`${PUBLIC}/tienda/producto/${product.id}`);
    await expect(page.getByText("Mordedera de hule natural.")).toBeVisible();
    await expect(page.getByRole("button", { name: /^Ver foto/ })).toHaveCount(2);
    await page.getByRole("button", { name: "Ver foto 2" }).click();
    await expect(page.getByRole("img", { name: `${PRODUCT}, foto 2 de 2` })).toBeInViewport();
    await expect(page.getByRole("button", { name: "Ver foto 2" })).toHaveAttribute("aria-current", "true");
    // Deslizar (scroll horizontal) también cambia de foto.
    await page.getByRole("group", { name: `Fotos de ${PRODUCT}` }).evaluate((el) => el.scrollTo({ left: 0 }));
    await expect(page.getByRole("button", { name: "Ver foto 1" })).toHaveAttribute("aria-current", "true");
  } finally {
    await db.branch.updateMany({ data: { onlineStoreEnabled: false } });
  }
});

test("el alta de un producto de reventa pide fotos (varias) y descripción", async ({ page }) => {
  await loginAdmin(page);
  await page.goto("/productos");
  await page.getByRole("link", { name: /Nuevo producto/ }).or(page.getByRole("button", { name: /Nuevo producto/ })).first().click();
  await page.getByRole("button", { name: /Reventa directa/ }).click();
  await expect(page.locator("#product-photos")).toHaveAttribute("multiple", "");
  await expect(page.getByLabel("Descripción (opcional)")).toBeVisible();
});

test("alta de Pet Shop con una sola presentación: solo precio, existencias y fotos", async ({ page }) => {
  const name = `Pelota Alta ${STAMP}`;
  const category =
    (await db.productCategory.findFirst({ where: { businessUnit: "PET_SHOP", parentId: null } })) ??
    (await db.productCategory.create({ data: { name: `Pet Alta ${STAMP}`, businessUnit: "PET_SHOP" } }));
  await loginAdmin(page);
  await page.goto("/productos");
  await page.getByRole("button", { name: "+ Nuevo producto" }).click();
  await page.getByRole("button", { name: /Reventa directa/ }).click();
  await page.getByLabel("Nombre", { exact: true }).fill(name);
  await page.locator("#product-photos").setInputFiles([
    { name: "a.png", mimeType: "image/png", buffer: png(10, 200, 10) },
    { name: "b.png", mimeType: "image/png", buffer: png(200, 200, 10) },
  ]);
  await expect(page.getByRole("img", { name: "Foto 2" })).toBeVisible();
  await page.getByLabel("Descripción (opcional)").fill("Pelota que rebota.");
  await page.locator("#product-category").selectOption(category.id);
  // Una sola presentación (por defecto): no hay "Variante 1" ni nombre de variante.
  await expect(page.getByText("Variante 1")).toHaveCount(0);
  await page.getByLabel("Precio", { exact: true }).fill("85");
  await page.getByLabel("Existencias iniciales").fill("5");
  await page.getByRole("button", { name: "Crear producto" }).click();

  await expect.poll(async () => (await db.product.findFirst({ where: { name } }))?.id ?? null).not.toBeNull();
  const product = await db.product.findFirstOrThrow({ where: { name }, include: { variants: { include: { stockItem: true } } } });
  expect(product.onlineDescription).toBe("Pelota que rebota.");
  expect(product.imageUrls).toHaveLength(1);
  expect(product.variants).toHaveLength(1);
  expect(product.variants[0].name).toBe("Única");
  expect(product.variants[0].price.toNumber()).toBe(85);
  const stock = await db.inventoryStock.findFirstOrThrow({ where: { ingredientId: product.variants[0].stockItemId! } });
  expect(stock.quantity.toNumber()).toBe(5);
});
