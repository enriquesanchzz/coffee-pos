import { execFileSync } from "node:child_process";
import { expect, test, type Page } from "@playwright/test";
import { db, loginAdmin, chooseDelivery, continueOrder } from "./helpers";
import { PUBLIC_PORT, E2E_DATABASE_URL } from "../playwright.config";
import { DEFAULT_BRANCH_ID, DEFAULT_STOCK_LOCATION_ID } from "../lib/constants";
import { archiveQaData, findQaData, QA_CANCEL_REASON } from "../lib/qa-data";

// Auditoría del sistema 10/12/2026 — prioridad media (S2–S5).
const PUBLIC = `http://127.0.0.1:${PUBLIC_PORT}`;
const RUN = String(Date.now() % 100_000_000).padStart(8, "0");

// S2: el campo queda marcado y ligado a su mensaje.
async function expectFieldError(page: Page, id: string, message: string | RegExp) {
  const field = page.locator(`#${id}`);
  await expect(field).toHaveAttribute("aria-invalid", "true");
  await expect(field).toHaveAttribute("aria-describedby", new RegExp(`${id}-error`));
  await expect(page.locator(`#${id}-error`)).toHaveText(message);
}

test.describe("S2 formularios: todos los errores a la vez", () => {
  test("Clientes → Nuevo", async ({ page }) => {
    await loginAdmin(page);
    await page.goto("/clientes/nuevo");
    await page.locator("#phone").fill("123");
    await page.locator("#email").fill("correo@");
    await page.locator("#birthDate").fill("2099-01-01");
    await page.getByRole("button", { name: "Crear cliente" }).click();

    await expect(page.getByRole("alert").filter({ hasText: "Revisa" })).toHaveText("Revisa los 4 campos marcados.");
    await expectFieldError(page, "name", "El nombre del cliente es obligatorio.");
    await expectFieldError(page, "phone", /10 dígitos/);
    await expectFieldError(page, "email", "El email no es válido.");
    await expectFieldError(page, "birthDate", "La fecha de nacimiento no puede ser futura.");
    await expect(page.locator("#name")).toBeFocused();
    // S8: el calendario no ofrece fechas futuras.
    await expect(page.locator("#birthDate")).toHaveAttribute("max", /^\d{4}-\d{2}-\d{2}$/);

    // Al corregir un campo se le quita su error; los demás siguen.
    await page.locator("#name").fill("Cliente S2");
    await expect(page.locator("#name")).not.toHaveAttribute("aria-invalid", "true");
    await expect(page.locator("#phone")).toHaveAttribute("aria-invalid", "true");
  });

  test("registro en línea, paso por paso", async ({ page }) => {
    await db.branch.updateMany({ data: { webSignupEnabled: true } });
    await page.goto(`${PUBLIC}/registro`);
    // El botón siempre está activo; al tocarlo se marca lo que falta.
    await page.getByRole("button", { name: "Quiero mi tarjeta" }).click();
    await expectFieldError(page, "signup-name", "Escribe tu nombre para empezar.");
    await expect(page.locator("#signup-name")).toBeFocused();
    await page.getByLabel("¿Cómo te llamas?").fill("Tutor S2");
    await expect(page.getByTestId("tarjeta-registro")).toContainText("Tutor S2");
    await page.getByRole("button", { name: "Quiero mi tarjeta" }).click();
    await expect(page.getByRole("heading", { name: "Ya casi es tuya, Tutor" })).toBeFocused();

    await page.getByLabel("Tu WhatsApp").fill("55 12");
    await expect(page.locator("#signup-phone-hint")).toHaveText("Faltan 6 dígitos");
    await expect(page.locator("#signup-phone")).toHaveAttribute("aria-describedby", /signup-phone-hint/);
    await expect(page.getByLabel(/Acepto el/)).not.toBeChecked();
    await expect(page.getByLabel("Quiero promociones por WhatsApp")).not.toBeChecked();
    await page.getByRole("button", { name: "Obtener mi tarjeta" }).click();
    await expectFieldError(page, "signup-phone", "Faltan 6 dígitos");
    await expectFieldError(page, "signup-password", "Usa 8 caracteres o más.");
    await expectFieldError(page, "signup-privacy", "Acéptalo para obtener tu tarjeta.");
    await expect(page.locator("#signup-phone")).toBeFocused();
    // Al corregir un campo se le quita su error; los demás siguen.
    await page.getByLabel("Tu WhatsApp").fill("5512345678");
    await expect(page.locator("#signup-phone")).not.toHaveAttribute("aria-invalid", "true");
    await expect(page.locator("#signup-password")).toHaveAttribute("aria-invalid", "true");
  });

  test.describe("carrito de la tienda", () => {
    const PRODUCT = `Correa S2 ${RUN}`;
    let variantId = "";

    test.beforeAll(async () => {
      await db.branch.updateMany({ data: { onlineStoreEnabled: true, storeDeliveryEnabled: true, storePickupEnabled: true } });
      const category = await db.productCategory.create({ data: { name: `Tienda S2 ${RUN}`, businessUnit: "PET_SHOP" } });
      const product = await db.product.create({
        data: {
          name: PRODUCT,
          categoryId: category.id,
          type: "REVENTA_DIRECTA",
          variants: { create: { name: "Única", price: 99 } },
          branchProducts: { create: { branchId: DEFAULT_BRANCH_ID } },
        },
        include: { variants: true },
      });
      variantId = product.variants[0].id;
      const stockCategory = await db.ingredientCategory.upsert({ where: { name: "Pet Shop" }, update: {}, create: { name: "Pet Shop" } });
      const item = await db.ingredient.create({
        data: { name: `${PRODUCT} — Única`, categoryId: stockCategory.id, kind: "ATOMICO", baseUnit: "PIEZA", purchaseUnit: "PIEZA" },
      });
      await db.productVariant.update({ where: { id: variantId }, data: { stockItemId: item.id } });
      await db.inventoryStock.create({ data: { ingredientId: item.id, stockLocationId: DEFAULT_STOCK_LOCATION_ID, quantity: 5 } });
    });

    test.afterAll(async () => {
      await db.product.updateMany({ where: { name: PRODUCT }, data: { isActive: false } });
      await db.branch.updateMany({ data: { onlineStoreEnabled: false } });
    });

    test("pedido con envío", async ({ page }) => {
      await page.addInitScript((id) => {
        localStorage.setItem("pata-de-perro-carrito", JSON.stringify({ state: { lines: [{ variantId: id, quantity: 1 }] }, version: 0 }));
      }, variantId);
      await page.goto(`${PUBLIC}/tienda/carrito?pedir=1`);
      await expect(page.getByTestId("pasos-pedido")).toBeVisible();
      await chooseDelivery(page, /Envío a domicilio/);
      await continueOrder(page);

      await expect(page.getByRole("alert").filter({ hasText: "Revisa" })).toHaveText("Revisa los 3 campos marcados.");
      await expectFieldError(page, "order-name", "Tu nombre es obligatorio.");
      await expectFieldError(page, "order-phone", "Tu teléfono es obligatorio.");
      await expectFieldError(page, "order-address", "La dirección de entrega es obligatoria.");
      // El foco va al primero, en el orden de la página.
      await expect(page.locator("#order-phone")).toBeFocused();

      await page.locator("#order-phone").fill("5512345678");
      await page.locator("#order-name").fill("Ana");
      await page.locator("#order-address").fill("Calle 1");
      await continueOrder(page);
      await page.getByRole("button", { name: /^Hacer pedido/ }).click();
      await expectFieldError(page, "order-privacy", "Acéptalos para pedir.");
    });
  });
});

test.describe("S3 404 de clientes", () => {
  // Con la tienda cerrada /tienda/* lleva al registro (no a una 404).
  test.beforeAll(async () => {
    await db.branch.updateMany({ data: { onlineStoreEnabled: true } });
  });
  test.afterAll(async () => {
    await db.branch.updateMany({ data: { onlineStoreEnabled: false } });
  });

  for (const path of ["/tienda/no-existe", "/tienda/producto/no-existe", "/registro/otra-cosa", "/lealtad/no-existe"]) {
    test(`${path} regresa a la tienda, también desde la red del café`, async ({ page }) => {
      const res = await page.goto(path);
      expect(res?.status()).toBe(404);
      await expect(page.getByTestId("404-publica")).toBeVisible();
      await expect(page.getByRole("link", { name: "Volver a la tienda" })).toHaveAttribute("href", "/tienda");
      await expect(page.getByText("Volver al Punto de Venta")).toHaveCount(0);
    });
  }
});

test.describe("S4 Administración: turno abierto", () => {
  test("con fecha si no es de hoy y aviso si pasa del límite", async ({ page }) => {
    const shift = await db.shift.findFirstOrThrow({ where: { status: "ABIERTO" }, include: { cashier: true } });
    const openedAt = shift.openedAt;
    try {
      await db.shift.update({ where: { id: shift.id }, data: { openedAt: new Date(Date.now() - 50 * 3_600_000) } });
      await loginAdmin(page);
      const late = page.getByTestId("turno-largo");
      await expect(late).toContainText("La caja lleva 2 días abierta");
      await expect(late).toContainText(/Desde el \d{1,2} de \w+/);
      await expect(late).toContainText(shift.cashier.name);
      await expect(late.getByRole("link", { name: "Hacer corte de caja" })).toHaveAttribute("href", "/caja");
      // Es lo primero de la lista.
      await expect(page.getByRole("region", { name: "Por atender" }).getByRole("listitem").first()).toContainText("La caja lleva");

      await db.shift.update({ where: { id: shift.id }, data: { openedAt: new Date(Date.now() - 60_000) } });
      await page.reload();
      await expect(page.getByTestId("vendido-hoy")).toBeVisible();
      await expect(late).toHaveCount(0);
    } finally {
      await db.shift.update({ where: { id: shift.id }, data: { openedAt } });
    }
  });
});

test.describe("S5 datos QA", () => {
  test("el script solo lista sin --aplicar; archivar desactiva, borra y cancela", async () => {
    const shift = await db.shift.findFirstOrThrow({ where: { status: "ABIERTO" } });
    const supplier = await db.supplier.findFirstOrThrow();
    const ingredient = await db.ingredient.findFirstOrThrow({ where: { kind: "ATOMICO" } });
    const unused = await db.discountCode.create({ data: { code: `QA-S5-${RUN}`, type: "PORCENTAJE", value: 10 } });
    const used = await db.discountCode.create({ data: { code: `QA-USADO-${RUN}`, type: "PORCENTAJE", value: 10 } });
    const keep = await db.discountCode.create({ data: { code: `QAX${RUN}`, type: "PORCENTAJE", value: 10 } });
    const promo = await db.promotion.create({ data: { name: `QA S5 ${RUN}`, category: "DOS_POR_UNO" } });
    const order = await db.purchaseOrder.create({
      data: {
        branchId: DEFAULT_BRANCH_ID,
        supplierId: supplier.id,
        employeeId: shift.cashierId,
        items: { create: { ingredientId: ingredient.id, orderedQuantity: 1, unit: ingredient.baseUnit, estimatedUnitCost: 0.01 } },
      },
    });
    const sale = await db.sale.create({
      data: {
        branchId: DEFAULT_BRANCH_ID,
        shiftId: shift.id,
        employeeId: shift.cashierId,
        tableNumber: `QA-${RUN}`,
        subtotal: 27,
        total: 27,
        discountCodeId: used.id,
      },
    });

    // Sin --aplicar: lista y no cambia nada.
    const out = execFileSync("npx", ["tsx", "scripts/archivar-datos-qa.ts"], {
      env: { ...process.env, DATABASE_URL: E2E_DATABASE_URL },
      encoding: "utf8",
    });
    expect(out).toMatch(new RegExp(`QA-S5-${RUN} \\(activo\\) → se borra`));
    expect(out).toMatch(new RegExp(`QA-USADO-${RUN} \\(activo\\) → se desactiva`));
    expect(out).toContain(`QA S5 ${RUN}`);
    expect(out).toContain(`QA-${RUN} · COMPLETADA`);
    expect(out).toContain("Solo se listó: no se cambió nada.");
    expect(out).not.toContain(`QAX${RUN}`);
    expect(await db.discountCode.count({ where: { id: unused.id } })).toBe(1);

    // En la base de prueba todo lo "QA" es de esta prueba (o de una corrida
    // anterior que falló): se archiva todo.
    const found = await findQaData(db);
    expect(found.codes.map((c) => c.code)).toEqual(expect.arrayContaining([unused.code, used.code]));
    expect(found.codes.map((c) => c.code)).not.toContain(keep.code);
    expect(found.purchaseOrders.map((o) => o.id)).toContain(order.id);
    await archiveQaData(db, found);

    expect(await db.discountCode.count({ where: { id: unused.id } })).toBe(0);
    expect((await db.discountCode.findUniqueOrThrow({ where: { id: used.id } })).isActive).toBe(false);
    expect(await db.discountCode.count({ where: { id: keep.id } })).toBe(1);
    expect(await db.promotion.count({ where: { id: promo.id } })).toBe(0);
    expect(await db.purchaseOrder.count({ where: { id: order.id } })).toBe(0);
    const archived = await db.sale.findUniqueOrThrow({ where: { id: sale.id } });
    expect(archived.status).toBe("CANCELADA");
    expect(archived.cancelReason).toBe(QA_CANCEL_REASON);
    await db.discountCode.delete({ where: { id: keep.id } });
  });
});
