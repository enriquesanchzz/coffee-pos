import { expect, test } from "@playwright/test";
import { db, loginAdmin, loginPin, payExactCash, PIN } from "./helpers";
// "Envíos" (zonas de envío) es de Pet Shop pero no se muestra en Productos ni en el POS.
import { DELIVERY_CATEGORY_ID } from "../lib/constants";

// Pet Shop: código de barras por variante, existencias con caducidad,
// etiquetas y escaneo en el POS (dic 2026).
test.describe.serial("Pet Shop: códigos, existencias y caducidad", () => {
  const stamp = Date.now() % 100000;
  const productName = `Premio E2E ${stamp}`;
  let variantId = "";

  test.beforeAll(async () => {
    const category =
      (await db.productCategory.findFirst({ where: { businessUnit: "PET_SHOP", parentId: null, id: { not: DELIVERY_CATEGORY_ID } } })) ??
      (await db.productCategory.create({ data: { name: `Pet E2E ${stamp}`, businessUnit: "PET_SHOP" } }));
    const product = await db.product.create({
      data: {
        name: productName,
        categoryId: category.id,
        type: "REVENTA_DIRECTA",
        variants: { create: { name: "Bolsa 100 g", price: 85 } },
        branchProducts: { create: { branchId: "branch-principal" } },
      },
      include: { variants: true },
    });
    variantId = product.variants[0].id;
  });

  test("Productos abre en Todos y separa Cafetería; la variante genera su código, es comestible y recibe existencias con caducidad", async ({ page }) => {
    await loginAdmin(page);
    await page.goto("/productos");
    const filters = page.getByRole("navigation", { name: "Categorías", exact: true });
    await expect(filters.getByRole("button", { name: "Todos" })).toHaveAttribute("aria-pressed", "true");
    const card = page.getByTestId("tarjeta-admin").filter({ hasText: productName });
    await expect(card).toContainText("Agotado");
    await expect(card).toContainText("$85.00");
    await filters.getByRole("button", { name: "Cafetería" }).click();
    await expect(page.getByTestId("tarjeta-admin").filter({ hasText: "Latte" }).first()).toContainText("Con receta");
    await expect(card).toHaveCount(0);
    await filters.getByRole("button", { name: "Todos" }).click();
    await page.getByLabel("Buscar producto").fill(productName);
    await page.getByText(productName).first().click();

    // El inventario de la variante se creó solo.
    const variant = await db.productVariant.findUniqueOrThrow({ where: { id: variantId } });
    expect(variant.stockItemId).not.toBeNull();

    await page.getByLabel("Comestible (snacks, premios)").check();
    await expect.poll(async () => (await db.product.findFirstOrThrow({ where: { name: productName } })).tracksExpiration).toBe(true);

    await page.getByRole("button", { name: "Abrir Bolsa 100 g" }).click();
    await page.getByRole("button", { name: "Generar código interno" }).click();
    await expect
      .poll(async () => (await db.productVariant.findUniqueOrThrow({ where: { id: variantId } })).barcode)
      .toMatch(/^20\d{11}$/);

    // Comestible: sin caducidad no deja agregar.
    await page.fill("#stock-quantity", "5");
    await expect(page.getByRole("button", { name: "Agregar existencias" })).toBeDisabled();
    await page.fill("#stock-expiration", "2027-03-15");
    // El lote queda ligado a esa caducidad.
    await page.getByLabel("Lote (opcional)").fill("  L-2403  A ");
    await page.getByRole("button", { name: "Agregar existencias" }).click();
    await expect(page.getByText("5 piezas · lote L-2403 A · caduca")).toBeVisible();
    const batch = await db.ingredientBatch.findFirstOrThrow({ where: { ingredientId: variant.stockItemId! }, orderBy: { receivedAt: "desc" } });
    expect(batch.lotNumber).toBe("L-2403 A");
    expect(batch.expirationDate?.toISOString().slice(0, 10)).toBe("2027-03-15");
  });

  test("la etiqueta de una variante se imprime a demanda, una a la vez", async ({ page }) => {
    await loginAdmin(page);
    // A demanda: el botón de la variante imprime una sola.
    await page.goto("/productos");
    await page.getByLabel("Buscar producto").fill(productName);
    await page.getByText(productName).first().click();
    await page.getByRole("button", { name: "Abrir Bolsa 100 g" }).click();
    const href = await page.getByRole("link", { name: "Imprimir etiqueta" }).getAttribute("href");
    await page.goto(href!);
    await expect(page.getByText("1 etiqueta de 50 × 25 mm")).toBeVisible();
    await expect(page.locator("[data-label] svg")).toHaveCount(1);
    // Pata de perro: 4 deditos arriba del código, que cabe completo en cada medida.
    await expect(page.locator("[data-label] svg [data-toe]")).toHaveCount(4);
    for (const size of ["50x25", "40x30", "58x40", "62x29"]) {
      await page.goto(href!.replace(/size=[^&]+/, `size=${size}`));
      const label = (await page.locator("[data-label]").boundingBox())!;
      const code = (await page.locator("[data-label] svg").boundingBox())!;
      expect(code.y).toBeGreaterThanOrEqual(label.y);
      expect(code.y + code.height).toBeLessThanOrEqual(label.y + label.height + 0.5);
      expect(code.width).toBeLessThanOrEqual(label.width);
      if (process.env.LABEL_SHOTS) await page.locator("[data-label]").screenshot({ path: `${process.env.LABEL_SHOTS}/pata-${size}.png` });
    }
  });

  test("escanear el código en el POS agrega la variante y venderla descuenta la pieza", async ({ page }) => {
    const { barcode, stockItemId } = await db.productVariant.findUniqueOrThrow({ where: { id: variantId } });
    await loginPin(page, PIN.ana);
    await page.locator("body").click({ position: { x: 5, y: 5 } });
    await page.keyboard.type(barcode!, { delay: 5 });
    await page.keyboard.press("Enter");
    await expect(page.getByText(`${productName} · Bolsa 100 g agregado.`)).toBeVisible();
    await payExactCash(page);
    const stock = await db.inventoryStock.findFirstOrThrow({ where: { ingredientId: stockItemId! } });
    expect(stock.quantity.toNumber()).toBe(4);

    // Un código desconocido avisa.
    await page.locator("body").click({ position: { x: 5, y: 5 } });
    await page.keyboard.type("2099999999999", { delay: 5 });
    await page.keyboard.press("Enter");
    await expect(page.getByText("No hay ningún producto con el código 2099999999999.")).toBeVisible();
  });

  test.afterAll(async () => {
    await db.product.updateMany({ where: { name: productName }, data: { isActive: false } });
  });
});
