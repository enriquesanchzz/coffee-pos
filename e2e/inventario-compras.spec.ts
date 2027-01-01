import { expect, test } from "@playwright/test";
import { db, loginAdmin } from "./helpers";

// Inventario con el conteo a la mano y Compras con lo que falta por recibir
// primero (fase 11 del rediseño).
const STAMP = String(Date.now() % 100000000).padStart(8, "0");
const NAME = `Jarabe F11 ${STAMP}`;
const SUPPLIER = `Proveedor F11 ${STAMP}`;
const LOCATION = "stock-branch-principal";
let ingredientId = "";
let supplierId = "";

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  const category = await db.ingredientCategory.findFirstOrThrow();
  const ingredient = await db.ingredient.create({
    data: {
      name: NAME,
      categoryId: category.id,
      kind: "ATOMICO",
      baseUnit: "ML",
      purchaseUnit: "L",
      purchasePresentationName: "Botella 1 L",
      purchasePresentationSize: 1000,
      tracksExpiration: true,
      stocks: { create: { stockLocationId: LOCATION, quantity: -101 } },
    },
  });
  ingredientId = ingredient.id;
  supplierId = (await db.supplier.create({ data: { name: SUPPLIER } })).id;
  // Seis ventas: en el panel salen las últimas cinco.
  await db.inventoryMovement.createMany({
    data: Array.from({ length: 6 }, (_, i) => ({
      type: "VENTA" as const,
      ingredientId,
      stockLocationId: LOCATION,
      quantity: -(10 + i),
      unit: "ML" as const,
      employeeId: "emp-ana",
      notes: `Venta prueba-${i}`,
      createdAt: new Date(Date.now() - (10 - i) * 86_400_000),
    })),
  });
});

test.afterAll(async () => {
  await db.ingredient.update({ where: { id: ingredientId }, data: { isActive: false } });
  await db.supplier.update({ where: { id: supplierId }, data: { isActive: false } });
});

test("Inventario: primero lo que hay que resurtir y el conteo se guarda desde el panel", async ({ page }) => {
  await loginAdmin(page);
  await page.goto("/inventario");
  const list = page.locator("#contenido");
  await expect(list.getByRole("heading", { level: 2 }).first()).toHaveText("Por resurtir");
  await page.getByLabel("Buscar insumo").fill(NAME);
  await page.waitForURL(/q=/);
  const row = page.getByRole("region", { name: "Por resurtir" }).getByRole("link", { name: NAME });
  await expect(row).toContainText("-101 ml");
  await expect(row).toContainText("Negativo");
  await row.click();
  await page.waitForURL(new RegExp(`insumo=${ingredientId}`));

  const panel = page.getByRole("complementary", { name: "Insumo" });
  await expect(panel.getByTestId("existencia-sistema")).toHaveText("-101 ml");
  const moves = panel.getByTestId("ultimos-movimientos").getByRole("listitem");
  await expect(moves).toHaveCount(5);
  await expect(moves.first()).toContainText("-15");
  await expect(panel).not.toContainText("prueba-");

  // Empieza vacío y, sin contar o sin motivo, no se guarda nada.
  const counted = panel.getByLabel(/¿Cuánto contaste\?/);
  await expect(counted).toHaveValue("");
  await panel.getByRole("button", { name: "Guardar conteo" }).click();
  await expect(panel.getByRole("alert")).toHaveText("Escribe cuánto contaste.");
  await counted.fill("1800");
  await panel.getByRole("button", { name: "Guardar conteo" }).click();
  await expect(panel.getByRole("alert")).toHaveText("Captura el motivo del ajuste.");
  await panel.getByLabel("Motivo").fill("conteo físico");
  await panel.getByRole("button", { name: "Guardar conteo" }).click();
  await expect(page.getByText("Conteo guardado.")).toBeVisible();

  // Ya está en orden y el panel sigue en el mismo insumo.
  await expect(panel.getByTestId("existencia-sistema")).toHaveText("1,800 ml");
  await expect(moves.first()).toContainText("Ajuste");
  await expect(moves.first()).toContainText("conteo físico");
  await expect(moves.first()).toContainText("+1,901");
  await expect(counted).toHaveValue("");
  await expect(page.getByRole("region", { name: "En orden" }).getByRole("link", { name: NAME })).toBeVisible();
  const stock = await db.inventoryStock.findFirstOrThrow({ where: { ingredientId, stockLocationId: LOCATION } });
  expect(stock.quantity.toNumber()).toBe(1800);

  await page.goBack();
  await expect(page).not.toHaveURL(/insumo=/);
  await expect(page).toHaveURL(/q=/);
});

test("Inventario en celular: la lista abre el insumo y Volver regresa", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await loginAdmin(page);
  await page.goto("/inventario");
  const panel = page.getByRole("complementary", { name: "Insumo" });
  await expect(panel).toBeHidden();
  await page.getByLabel("Buscar insumo").fill(NAME);
  await page.getByRole("link", { name: NAME }).click();
  await expect(panel.getByRole("button", { name: "Guardar conteo" })).toBeVisible();
  await panel.getByRole("button", { name: "Volver" }).click();
  await expect(panel).toBeHidden();
  await expect(page.getByLabel("Buscar insumo")).toHaveValue(NAME);
});

test("Compras: por recibir primero, se recibe por partes con caducidad y lote, y cambia su etiqueta", async ({ page }) => {
  const order = await db.purchaseOrder.create({
    data: {
      branchId: "branch-principal",
      supplierId,
      employeeId: "emp-ana",
      // Vieja, pero pendiente: va antes que las ya recibidas.
      createdAt: new Date("2024-03-05T18:00:00Z"),
      items: {
        create: {
          ingredientId,
          orderedQuantity: 3000,
          unit: "ML",
          estimatedUnitCost: 0.035,
          presentationName: "Botella 1 L",
          unitsPerPresentation: 1000,
        },
      },
    },
  });
  await db.purchaseOrder.create({
    data: { branchId: "branch-principal", supplierId, employeeId: "emp-ana", status: "PROVEIDA", receivedAt: new Date() },
  });
  const stockBefore = (await db.inventoryStock.findFirstOrThrow({ where: { ingredientId, stockLocationId: LOCATION } })).quantity.toNumber();

  await loginAdmin(page);
  await page.goto("/compras");
  const list = page.getByRole("region", { name: "Órdenes" });
  const labels = await list.getByRole("listitem").allInnerTexts();
  const firstClosed = labels.findIndex((t) => /Recibida(?! en parte)|Cancelada/.test(t));
  expect(firstClosed).toBeGreaterThan(0);
  expect(labels.slice(firstClosed).some((t) => /Por recibir|Recibida en parte/.test(t))).toBe(false);

  const row = list.getByRole("link", { name: new RegExp(`${SUPPLIER}.*5 mar 2024`) });
  await expect(row).toContainText("Por recibir");
  await expect(row).toContainText("$105.00");
  await row.click();
  await page.waitForURL(new RegExp(`orden=${order.id}`));
  const panel = page.getByRole("complementary", { name: "Orden de compra" });
  await expect(panel.getByRole("button", { name: "Editar" })).toBeVisible();
  await expect(panel.getByRole("region", { name: "Pedido" })).toContainText("3 Botella 1 L");

  await panel.getByRole("button", { name: "Recibir orden" }).click();
  const dialog = page.getByRole("dialog", { name: `Recibir orden de ${SUPPLIER}` });
  await expect(dialog.getByLabel("Cantidad recibida (esta pasada)")).toHaveValue("3");
  await dialog.getByLabel("Cantidad recibida (esta pasada)").fill("1");
  await dialog.getByLabel("Caducidad (opcional)").fill("2028-05-10");
  await dialog.getByLabel("Lote (opcional)").fill("L-11");
  await dialog.getByRole("button", { name: "Registrar recepción" }).click();
  await expect(page.getByText("Recepción registrada.")).toBeVisible();
  await expect(dialog).toHaveCount(0);

  await expect(row).toContainText("Recibida en parte");
  await expect(panel.getByRole("region", { name: "Pedido" })).toContainText("1 recibido");
  // Con algo recibido ya no se edita ni se cancela.
  await expect(panel.getByRole("button", { name: "Editar" })).toHaveCount(0);
  await expect(panel.getByRole("button", { name: "Cancelar orden" })).toHaveCount(0);
  const saved = await db.purchaseOrder.findUniqueOrThrow({ where: { id: order.id } });
  expect(saved.status).toBe("PROVEIDA_PARCIALMENTE");
  const batch = await db.ingredientBatch.findFirstOrThrow({ where: { ingredientId } });
  expect(batch.lotNumber).toBe("L-11");
  const stock = await db.inventoryStock.findFirstOrThrow({ where: { ingredientId, stockLocationId: LOCATION } });
  expect(stock.quantity.toNumber()).toBe(stockBefore + 1000);

  await panel.getByRole("button", { name: "Recibir orden" }).click();
  await expect(dialog.getByLabel("Cantidad recibida (esta pasada)")).toHaveValue("2");
  await dialog.getByRole("button", { name: "Registrar recepción" }).click();
  await expect.poll(async () => (await db.purchaseOrder.findUniqueOrThrow({ where: { id: order.id } })).status).toBe("PROVEIDA");
  await expect(panel.getByRole("button", { name: "Recibir orden" })).toHaveCount(0);
});

test("Compras: una orden por recibir se edita y se cancela desde su panel", async ({ page }) => {
  const order = await db.purchaseOrder.create({
    data: {
      branchId: "branch-principal",
      supplierId,
      employeeId: "emp-ana",
      items: { create: { ingredientId, orderedQuantity: 1000, unit: "ML", estimatedUnitCost: 0.05, presentationName: "Botella 1 L", unitsPerPresentation: 1000 } },
    },
  });
  await loginAdmin(page);
  await page.goto(`/compras/${order.id}`);
  const panel = page.getByRole("complementary", { name: "Orden de compra" });
  await panel.getByRole("button", { name: "Editar" }).click();
  const dialog = page.getByRole("dialog", { name: "Editar orden" });
  await dialog.getByLabel("Cantidad en Botella 1 L").fill("4");
  await dialog.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(page.getByText("Orden actualizada.")).toBeVisible();
  await expect(panel).toContainText("$200.00");

  await panel.getByRole("button", { name: "Cancelar orden" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Sí, cancelar" }).click();
  await expect(page.getByText("Orden cancelada.")).toBeVisible();
  expect((await db.purchaseOrder.findUniqueOrThrow({ where: { id: order.id } })).status).toBe("CANCELADA");
});

test("Productos: el abierto va en la dirección, Atrás regresa con los filtros y las etiquetas se buscan", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await loginAdmin(page);
  await page.goto("/productos");
  await page.getByLabel("Buscar producto").fill("Latte");
  await page.getByText("Latte", { exact: true }).first().click();
  await page.waitForURL(/producto=/);
  await expect(page.getByRole("heading", { name: "Latte", level: 1 })).toBeVisible();
  await page.goBack();
  await expect(page.getByLabel("Buscar producto")).toHaveValue("Latte");

  // En celular "Cambiar precios" va en Más opciones.
  await expect(page.getByRole("link", { name: "Cambiar precios" })).toBeHidden();
  await page.getByRole("button", { name: "Más opciones" }).click();
  const menu = page.getByRole("dialog", { name: "Más opciones" });
  await expect(menu.getByRole("link", { name: "Cambiar precios" })).toBeVisible();
  const variant = await db.productVariant.findFirst({ where: { isActive: true, barcode: { not: null }, product: { isActive: true, deletedAt: null } } });
  await menu.getByRole("button", { name: "Etiquetas" }).click();
  const labels = page.getByRole("dialog", { name: "Etiquetas" });
  if (variant) {
    await labels.getByLabel("Buscar etiqueta").fill(variant.barcode!);
    await expect(labels.getByRole("link")).toHaveAttribute("href", new RegExp(variant.id));
  }
});

test("Productos: si la página se vuelve a pedir al abrir un producto, no se pierde lo que se escribe", async ({ page }) => {
  const category = await db.productCategory.create({ data: { name: `Categoría F11 ${STAMP}`, businessUnit: "PET_SHOP" } });
  const name = `Correa F11 ${STAMP}`;
  const product = await db.product.create({
    data: {
      name,
      categoryId: category.id,
      type: "REVENTA_DIRECTA",
      variants: { create: [{ name: "Chica", price: 120 }, { name: "Grande", price: 150 }] },
      branchProducts: { create: { branchId: "branch-principal" } },
    },
  });
  try {
    await loginAdmin(page);
    // Con el contador de pedidos a medio preguntar, buscar hace que Next pida
    // otra vez la página, y abrir el producto después la pide de nuevo. Esa
    // última respuesta llega aquí cuando ya se escribió.
    const signal = () => {
      let done = () => {};
      const promise = new Promise<void>((resolve) => (done = resolve));
      return { promise, done: () => done() };
    };
    const [asking, searched, written, reloaded] = [signal(), signal(), signal(), signal()];
    await page.route("**/productos*", async (route) => {
      const request = route.request();
      const headers = request.headers();
      if (headers["next-action"]) {
        asking.done();
        await written.promise;
        return route.continue();
      }
      if (!headers["rsc"] || headers["next-router-prefetch"]) return route.continue();
      // Se entrega ya completa: así se sabe cuándo la recibió la página.
      const response = await route.fetch();
      const opened = request.url().includes(product.id);
      if (opened) await written.promise;
      await route.fulfill({ response });
      (opened ? reloaded : searched).done();
    });
    await page.goto("/productos");
    await asking.promise;
    await page.getByLabel("Buscar producto").fill(name);
    await searched.promise;
    // Lo que tarda Next en tomar la respuesta.
    await page.waitForTimeout(1000);
    await page.getByText(name, { exact: true }).first().click();
    await page.getByRole("button", { name: "Cambiar propiedades" }).click();
    await page.getByRole("group", { name: "Propiedades del producto" }).getByRole("button", { name: "Talla", exact: true }).click();
    await page.getByLabel("Talla de Chica").fill("S");

    written.done();
    await reloaded.promise;
    // Lo que tarda en pintarse la respuesta.
    await page.waitForTimeout(1000);
    await expect(page.getByLabel("Talla de Chica")).toHaveValue("S");
  } finally {
    await db.productVariant.deleteMany({ where: { productId: product.id } });
    await db.branchProduct.deleteMany({ where: { productId: product.id } });
    await db.product.delete({ where: { id: product.id } });
    await db.productCategory.delete({ where: { id: category.id } });
  }
});
