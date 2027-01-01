import { expect, test } from "@playwright/test";
import { addProduct, db, loginAdmin, loginPin, pickOption, PIN, stockOf, startNewProduct } from "./helpers";
// "Envíos" (zonas de envío) es de Pet Shop pero no se muestra en Productos ni en el POS.
import { DELIVERY_CATEGORY_ID } from "../lib/constants";

test.describe("QA-007 promociones con horario nocturno", () => {
  test("un paquete de horario que cruza la medianoche se aplica", async ({ page }) => {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Mexico_City",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(new Date());
    const minutes = Number(parts.find((p) => p.type === "hour")!.value) * 60 + Number(parts.find((p) => p.type === "minute")!.value);
    const hhmm = (m: number) => {
      const v = (m + 1440) % 1440;
      return `${String(Math.floor(v / 60)).padStart(2, "0")}:${String(v % 60).padStart(2, "0")}`;
    };
    const [latte, americano] = await Promise.all([
      db.productVariant.findFirstOrThrow({ where: { name: "Chico", temperature: "CALIENTE", product: { name: "Latte" } } }),
      db.productVariant.findFirstOrThrow({ where: { name: "Chico", temperature: "CALIENTE", product: { name: "Americano" } } }),
    ]);
    const name = `Nocturno E2E ${Date.now()}`;
    const combo = await db.combo.create({
      data: {
        name,
        price: 60,
        // Desde hace 1 h hasta "ayer" hace 2 h: cruza la medianoche y
        // contiene la hora actual.
        startTime: hhmm(minutes - 60),
        endTime: hhmm(minutes - 120),
        items: {
          create: [
            { productId: latte.productId, productVariantId: latte.id, quantity: 1 },
            { productId: americano.productId, productVariantId: americano.id, quantity: 1 },
          ],
        },
      },
    });
    try {
      await loginPin(page, PIN.ana);
      await addProduct(page, "Latte", ["Chico", "Caliente"]);
      await addProduct(page, "Americano", ["Chico", "Caliente"]);
      await page.getByRole("button", { name: "Cobrar" }).click();
      await expect(page.getByText(`Promoción: ${name}`)).toBeVisible();
    } finally {
      await db.combo.update({ where: { id: combo.id }, data: { isActive: false } });
    }
  });
});

test.describe("QA-008 códigos de descuento", () => {
  test("rechaza 200 % y normaliza el código; un cupón usado se ve como Usado", async ({ page }) => {
    await loginAdmin(page);
    await page.goto("/descuentos");
    await page.getByRole("button", { name: "+ Nuevo código" }).click();
    await page.fill("#discount-code", "PCT-E2E");
    await page.fill("#discount-value", "200");
    await page.getByRole("dialog").getByRole("button", { name: /Crear|Guardar/ }).click();
    await expect(page.getByText("no puede ser mayor a 100 %")).toBeVisible();

    const code = `e2e ${Date.now() % 100000}`;
    await page.fill("#discount-code", code);
    await page.fill("#discount-value", "10");
    await page.getByRole("dialog").getByRole("button", { name: /Crear|Guardar/ }).click();
    await expect(page.getByRole("dialog")).toBeHidden();
    await expect(page.getByText(code.toUpperCase().replace(/\s+/g, ""), { exact: true })).toBeVisible();

    const customer = await db.customer.create({ data: { name: `Cupón E2E ${Date.now()}` } });
    await db.discountCode.create({
      data: { code: `USADO-${Date.now() % 100000}`, type: "PORCENTAJE", value: 10, customerId: customer.id, usedAt: new Date() },
    });
    await page.reload();
    await page.getByRole("group", { name: "Estado del código" }).getByRole("button", { name: "Usados" }).click();
    await expect(page.getByRole("region", { name: "De clientes" }).getByRole("button", { name: new RegExp(`${customer.name}.*Usado`) })).toBeVisible();
  });
});

test.describe("QA-009/010 validación de datos", () => {
  test("proveedor con teléfono y email inválidos se rechaza", async ({ page }) => {
    await loginAdmin(page);
    await page.goto("/compras/proveedores/nuevo");
    const inputs = page.locator("main input:not([type=checkbox])");
    await inputs.nth(0).fill(`Proveedor E2E ${Date.now()}`);
    await inputs.nth(2).fill("abc");
    await page.getByRole("button", { name: "Crear proveedor" }).click();
    await expect(page.getByText("El teléfono debe tener 10 dígitos")).toBeVisible();
    await inputs.nth(2).fill("341 123 4567");
    await inputs.nth(3).fill("no-email");
    await page.getByRole("button", { name: "Crear proveedor" }).click();
    await expect(page.getByText("El email no es válido.")).toBeVisible();
  });

  // Antes la foto era un link https:// tecleado; ahora se sube un archivo
  // (lib/uploads.ts). Lo que no es imagen se rechaza sin tocar el producto.
  test("subir como foto algo que no es imagen se rechaza", async ({ page }) => {
    await loginAdmin(page);
    const category = await db.productCategory.findFirstOrThrow({ where: { businessUnit: "PET_SHOP", parentId: null, id: { not: DELIVERY_CATEGORY_ID } } });
    await startNewProduct(page, "Pet Shop", category.name);
    await page.setInputFiles("#product-photos", {
      name: "no-es-foto.jpg",
      mimeType: "image/jpeg",
      buffer: Buffer.from("esto no es una imagen"),
    });
    await expect(page.getByText("No se pudo leer la imagen. Usa una foto JPG, PNG o WebP.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Subir fotos" })).toBeVisible();
  });

  test("el login de Administración no distingue mayúsculas en el email", async ({ page }) => {
    await loginAdmin(page, "ANA@Nomada.Cafe");
    await expect(page).toHaveURL(/\/administracion$/);
  });
});

test.describe("QA-012 domicilio", () => {
  test("no se cobra un pedido a domicilio sin dirección", async ({ page }) => {
    const customer = await db.customer.create({ data: { name: `Domicilio E2E ${Date.now()}`, phone: `33${Date.now() % 100000000}`.padEnd(10, "0").slice(0, 10) } });
    await loginPin(page, PIN.ana);
    await page.getByRole("button", { name: "A domicilio" }).click();
    await pickOption(page.locator("#customer"), customer.name, new RegExp(`^${customer.name}`));
    await addProduct(page, "Latte", ["Chico", "Caliente"]);
    // Desde la auditoría dic 2026 se avisa al pulsar Cobrar, junto al
    // campo Cliente, sin abrir el cobro.
    await page.getByRole("button", { name: "Cobrar" }).click();
    await expect(page.locator("#domicilio-error")).toContainText(/captura el domicilio de entrega/i);
    await expect(page.getByRole("button", { name: "Exacto" })).toHaveCount(0);
  });
});

test.describe("D6 compras por presentación", () => {
  test("se pide en litros y se recibe al inventario en ml", async ({ page }) => {
    const supplier = await db.supplier.findFirstOrThrow({ where: { isActive: true } });
    const milkBefore = await stockOf("ing-leche");
    await loginAdmin(page);
    await page.goto("/compras/nueva");
    await page.locator("main select").first().selectOption(supplier.id);
    await pickOption(page.getByRole("combobox", { name: "Insumo" }).first(), "Leche entera", /^Leche entera$/);
    await expect(page.getByText("= 1000 ml")).toBeVisible();
    const numbers = page.locator("main input[type=number]");
    await numbers.nth(0).fill("2");
    await numbers.nth(1).fill("30");
    await page.getByRole("button", { name: "Crear orden" }).click();
    await page.waitForURL(/\/compras\/c/);
    await page.getByRole("button", { name: "Recibir orden" }).click();
    await expect(page.getByText("pedido: 2 L")).toBeVisible();

    const item = await db.purchaseOrderItem.findFirstOrThrow({
      where: { purchaseOrderId: page.url().split("/").pop()! },
    });
    expect(item.orderedQuantity.toNumber()).toBe(2000);
    expect(item.estimatedUnitCost.toNumber()).toBeCloseTo(0.03);

    // Perecedero: caducidad y lote de la entrada.
    await page.getByLabel("Caducidad (opcional)").fill("2027-01-20");
    await page.getByLabel("Lote (opcional)").fill("LCH-0112");
    await page.getByRole("button", { name: "Registrar recepción" }).click();
    await expect(page.getByRole("complementary", { name: "Orden de compra" })).toContainText("2 L · 2 recibido");
    expect(await stockOf("ing-leche")).toBe(milkBefore + 2000);
    const batch = await db.ingredientBatch.findFirstOrThrow({ where: { purchaseOrderItemId: item.id } });
    expect([batch.lotNumber, batch.expirationDate?.toISOString().slice(0, 10)]).toEqual(["LCH-0112", "2027-01-20"]);
  });
});

test.afterAll(async () => {
  // Datos de prueba de esta fase que no deben afectar a otras corridas.
  await db.discountCode.updateMany({ where: { code: { startsWith: "E2E" } }, data: { isActive: false } });
});
