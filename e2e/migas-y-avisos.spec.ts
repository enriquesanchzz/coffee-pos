import { expect, test, type Page } from "@playwright/test";
import { addProduct, db, expectSaleRegistered, loginAdmin, loginPin, PIN, addFromProduct } from "./helpers";
import { PUBLIC_PORT } from "../playwright.config";

// Auditoría "Breadcrumbs y avisos de todo el sistema" (15/12/2026): avisos
// (A1–A5; A3 está en whatsapp.spec.ts) y migas de pan (B1–B6).
const PUBLIC = `http://127.0.0.1:${PUBLIC_PORT}`;
const STAMP = String(Date.now() % 100000000).padStart(8, "0");

const crumbs = (page: Page) => page.getByRole("navigation", { name: "Migas de pan" });

test.describe("Avisos", () => {
  test("A1/A2: los errores del POS salen como alerta, se cierran con × y esperan si el mouse está encima", async ({ page }) => {
    await loginPin(page, PIN.ana);
    // Las regiones vivas existen desde el primer render (si no, el lector
    // de pantalla no anuncia el primer aviso).
    await expect(page.locator('[aria-live="polite"]').first()).toBeAttached();
    await expect(page.locator('[aria-live="assertive"]').first()).toBeAttached();

    // Pedido que no existe: error al cargarlo.
    await page.goto("/pos?pedido=no-existe-e2e");
    const loadError = page.getByRole("alert").filter({ has: page.getByRole("button", { name: "Cerrar aviso" }) });
    await expect(loadError).toBeVisible();
    expect(await loadError.evaluate((el) => el.closest("[aria-live]")?.getAttribute("aria-live"))).toBe("assertive");

    // Con el mouse encima no se va (los errores duran 7 s).
    await loadError.hover();
    await page.waitForTimeout(8000);
    await expect(loadError).toBeVisible();
    await loadError.getByRole("button", { name: "Cerrar aviso" }).click();
    await expect(loadError).toBeHidden();

    // Con la cuenta a medias no deja cargar un pedido en línea: también es error.
    await addProduct(page, "Latte", ["Chico", "Caliente"]);
    await page.goto("/pos?pedido=otro-e2e");
    await expect(page.getByRole("alert").filter({ hasText: "Termina o deja en espera la cuenta actual" })).toBeVisible();
  });

  test("A2: un aviso de éxito se va solo y es status, no alerta", async ({ page }) => {
    await loginPin(page, PIN.ana);
    await addProduct(page, "Latte", ["Chico", "Caliente"]);
    const toast = page.locator('[data-toast-placement="catalogo"]').filter({ hasText: "agregado" }).last();
    await expect(toast).toHaveAttribute("role", "status");
    await expect(toast).toBeHidden({ timeout: 9000 });
  });

  test("A5: agregar desde el diálogo avisa con Deshacer, como el agregado directo", async ({ page }) => {
    await loginPin(page, PIN.ana);
    await addProduct(page, "Latte", ["Grande", "Frío"]);
    const toast = page.locator('[data-toast-placement="catalogo"]').filter({ hasText: /Latte · Grande.* agregado\./ });
    await expect(toast).toBeVisible();
    await expect(page.getByLabel("Cantidad: 1")).toHaveCount(1);
    await toast.getByRole("button", { name: "Deshacer" }).click();
    await expect(page.getByLabel(/^Cantidad: /)).toHaveCount(0);
  });

  test("A4: cambiar la cantidad de algo ya registrado en una cuenta avisa", async ({ page }) => {
    await loginPin(page, PIN.ana);
    const table = `MA-${STAMP.slice(-5)}`;
    await page.getByRole("button", { name: "Mesa", exact: true }).click();
    await addProduct(page, "Latte", ["Chico", "Caliente"]);
    await page.fill("#table-number", table);
    await page.getByRole("button", { name: "Dejar en espera" }).click();
    await expectSaleRegistered(page, "Pedido dejado en espera");

    await page.getByRole("button", { name: /Cuentas en espera/ }).click();
    await page.getByRole("dialog").locator("li", { hasText: `Mesa ${table}` }).getByRole("button", { name: "Retomar" }).click();
    await page.getByRole("button", { name: "Agregar uno de Latte Chico" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Latte: cantidad actualizada a 2." })).toBeVisible();

    const sale = await db.sale.findFirstOrThrow({ where: { tableNumber: table } });
    await db.sale.update({ where: { id: sale.id }, data: { status: "CANCELADA", cancelReason: "e2e" } });
  });
});

test.describe("Migas de pan en Administración", () => {
  test("B2/B3/B4/B5: secciones bajo Ajustes, nombres del menú y 'Nuevo …' con su sección", async ({ page }) => {
    await loginAdmin(page);

    await page.goto("/configuracion");
    await expect(crumbs(page).getByRole("link", { name: "Volver a Ajustes" })).toHaveAttribute("href", "/administracion/ajustes");
    await expect(crumbs(page).locator('[aria-current="page"]')).toHaveText("Datos del negocio");

    await page.goto("/configuracion/caja");
    await expect(crumbs(page).locator('[aria-current="page"]')).toHaveText("Caja y turnos");

    for (const [path, label, parent] of [
      ["/clientes/nuevo", "Nuevo cliente", "Clientes"],
      ["/empleados/nuevo", "Nuevo empleado", "Empleados"],
      ["/compras/proveedores/nuevo", "Nuevo proveedor", "Proveedores"],
      ["/compras/nueva", "Nueva orden de compra", "Compras"],
      ["/compras/conteos/nuevo", "Nuevo conteo", "Conteos físicos"],
      ["/compras/transferencias/nueva", "Nueva transferencia", "Transferencias"],
    ] as const) {
      await page.goto(path);
      await expect(crumbs(page).locator('[aria-current="page"]'), path).toHaveText(label);
      await expect(crumbs(page).getByRole("link", { name: parent, exact: true }), path).toBeVisible();
    }

    // B5: los links de las migas miden al menos 44 px de alto.
    const box = await crumbs(page).getByRole("link").first().boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(44);
  });

  test("B1: el detalle de orden, conteo y transferencia dice cuál es", async ({ page }) => {
    const supplier = await db.supplier.create({ data: { name: `Proveedor Migas ${STAMP}` } });
    const order = await db.purchaseOrder.create({
      data: { branchId: "branch-principal", supplierId: supplier.id, employeeId: "emp-ana" },
    });
    const count = await db.physicalCount.create({ data: { branchId: "branch-principal", performedById: "emp-ana" } });
    const transfer = await db.transferManifest.create({
      data: { fromStockLocationId: "bodega-central", toStockLocationId: "stock-branch-principal", initiatedById: "emp-ana" },
    });
    try {
      await loginAdmin(page);

      await page.goto(`/compras/${order.id}`);
      // La orden se abre junto a su lista: el panel dice de quién es.
      await expect(page.getByRole("complementary", { name: "Orden de compra" }).getByRole("heading", { name: `Proveedor Migas ${STAMP}` })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Compras", level: 1 })).toBeVisible();

      await page.goto(`/compras/conteos/${count.id}`);
      await expect(crumbs(page).locator('[aria-current="page"]')).toHaveText(/^Conteo del /);

      await page.goto(`/compras/transferencias/${transfer.id}`);
      await expect(crumbs(page).locator('[aria-current="page"]')).toHaveText("Bodega Central → Inventario - Sucursal Principal");
    } finally {
      await db.transferManifest.delete({ where: { id: transfer.id } });
      await db.physicalCount.delete({ where: { id: count.id } });
      await db.purchaseOrder.delete({ where: { id: order.id } });
      await db.supplier.delete({ where: { id: supplier.id } });
    }
  });
});

test.describe("Migas de pan en la tienda", () => {
  const CATEGORY = `Migas E2E ${STAMP}`;
  const NAME = `Pelota Migas ${STAMP}`;
  let productId = "";

  test.beforeAll(async () => {
    const category = await db.productCategory.create({ data: { name: CATEGORY, businessUnit: "PET_SHOP" } });
    const stockCategory = await db.ingredientCategory.upsert({ where: { name: "Pet Shop" }, update: {}, create: { name: "Pet Shop" } });
    const product = await db.product.create({
      data: {
        name: NAME,
        categoryId: category.id,
        type: "REVENTA_DIRECTA",
        isPerishable: false,
        variants: { create: [{ name: "Única", price: 90 }] },
        branchProducts: { create: { branchId: "branch-principal" } },
      },
      include: { variants: true },
    });
    const item = await db.ingredient.create({
      data: { name: `${NAME} — Única`, categoryId: stockCategory.id, kind: "ATOMICO", baseUnit: "PIEZA", purchaseUnit: "PIEZA" },
    });
    await db.productVariant.update({ where: { id: product.variants[0].id }, data: { stockItemId: item.id } });
    await db.inventoryStock.create({ data: { ingredientId: item.id, stockLocationId: "stock-branch-principal", quantity: 5 } });
    await db.branch.updateMany({ data: { onlineStoreEnabled: true } });
    productId = product.id;
  });

  test.afterAll(async () => {
    await db.product.updateMany({ where: { name: NAME }, data: { isActive: false } });
    await db.branch.updateMany({ data: { onlineStoreEnabled: false } });
  });

  test("B6: Tienda › Categoría › Producto y Tienda › Carrito", async ({ page }) => {
    await page.goto(`${PUBLIC}/tienda/producto/${productId}`);
    const nav = crumbs(page);
    await expect(nav.getByRole("link", { name: "Tienda" })).toHaveAttribute("href", "/tienda");
    await expect(nav.locator('[aria-current="page"]')).toHaveText(NAME);

    // La categoría lleva a la tienda ya filtrada.
    await addFromProduct(page);
    await page.keyboard.press("Escape");
    await nav.getByRole("link", { name: CATEGORY }).click();
    await page.waitForURL(/\/tienda\?categoria=/);
    await expect(page.getByRole("link", { name: new RegExp(NAME) }).first()).toBeVisible();

    await page.goto(`${PUBLIC}/tienda/carrito`);
    await expect(crumbs(page).getByRole("link", { name: "Tienda" })).toHaveAttribute("href", "/tienda");
    await expect(crumbs(page).locator('[aria-current="page"]')).toHaveText("Carrito");
  });
});
