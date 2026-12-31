import { test, expect, type Page } from "@playwright/test";
import { addProduct, db, expectSaleRegistered, loginPin, PIN } from "./helpers";
import { DEFAULT_BRANCH_ID as BRANCH } from "../lib/constants";

// Rediseño UX del POS, fase 3 (auditoría 11/12/2026): pedidos en línea que
// se notan en cualquier pantalla, panel rápido en el POS, corte contando
// billetes, "Paga con" y cobros resistentes (doble clic, sin red).

const RUN = Date.now() % 1_000_000;
const FOLIO = `F3-${RUN}`;
let orderId = "";

test.afterAll(async () => {
  if (orderId) {
    await db.onlineOrder.updateMany({
      where: { id: orderId, status: { in: ["NUEVO", "LISTO"] } },
      data: { status: "CANCELADO", cancelReason: "e2e", closedAt: new Date() },
    });
  }
});

async function createOrder() {
  const variant = await db.productVariant.findFirstOrThrow({
    where: { isActive: true, product: { isActive: true, name: "Latte" } },
    include: { product: true },
  });
  const order = await db.onlineOrder.create({
    data: {
      folio: FOLIO,
      fulfillment: "RECOGER",
      name: `Cliente F3 ${RUN}`,
      phone: `55${String(RUN).padStart(8, "0")}`,
      subtotal: variant.price,
      items: {
        create: [
          {
            productVariantId: variant.id,
            productName: variant.product.name,
            variantName: variant.name,
            unitPrice: variant.price,
            quantity: 1,
          },
        ],
      },
    },
  });
  orderId = order.id;
}

async function openCheckout(page: Page) {
  await page.getByRole("button", { name: "Cobrar", exact: true }).click();
  await expect(page.getByRole("button", { name: "Exacto" })).toBeEnabled();
}

test("un pedido nuevo se nota en menos de 30 s aunque el cajero esté en Caja", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await loginPin(page, PIN.ana);
  // La primera consulta del contador solo fija la base (no avisa de lo que
  // ya había): el pedido se crea después de que responda, si no la prueba
  // dependía de quién llegaba primero.
  const firstPoll = page.waitForResponse((r) => r.request().method() === "POST" && !!r.request().headers()["next-action"]);
  await page.goto("/caja");
  await firstPoll;
  await page.waitForLoadState("networkidle");
  const before = await db.onlineOrder.count({ where: { status: "NUEVO" } });
  await createOrder();

  // Barra de módulos: visible a cualquier ancho.
  const bar = page.getByTestId("pedidos-nuevos");
  await expect(bar).toBeVisible({ timeout: 30_000 });
  // El objetivo: menos de 30 s desde que llega.
  await expect(bar).toHaveText(String(before + 1), { timeout: 30_000 });
  await expect(page.getByRole("link", { name: `Pedidos en línea (${before + 1 === 1 ? "1 nuevo" : `${before + 1} nuevos`})` })).toBeVisible();
  await expect(page.getByText("Llegó un pedido en línea.")).toBeVisible();
  await expect(page).toHaveTitle(new RegExp(`^\\(${before + 1}\\) `));
});

test("barra de módulos con el número y panel rápido con Listo y Cobrar", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  if (!orderId) await createOrder();
  await loginPin(page, PIN.ana);
  await expect(page.getByRole("button", { name: /^Pedidos en línea \(\d+ nuevos?\)$/ })).toBeVisible();
  const button = page.getByTestId("boton-pedidos");
  await expect(button.getByTestId("pedidos-nuevos")).toHaveText(/^\d+$/);

  await button.click();
  const panel = page.getByTestId("panel-pedidos");
  const card = panel.getByTestId("pedido-rapido").filter({ hasText: FOLIO });
  await expect(card).toContainText("Nuevo");
  await card.getByRole("button", { name: `Listo ${FOLIO}` }).click();
  await expect(card).toContainText("Listo");
  await expect(card.getByRole("button", { name: `Listo ${FOLIO}` })).toHaveCount(0);
  await expect.poll(async () => (await db.onlineOrder.findUniqueOrThrow({ where: { id: orderId } })).status).toBe("LISTO");

  await card.getByRole("button", { name: `Cobrar ${FOLIO}` }).click();
  await expect(panel).toBeHidden();
  await expect(page.getByText(`Pedido ${FOLIO}`, { exact: true })).toBeVisible();
  await expect(page.locator("li").filter({ hasText: "Latte" }).first()).toBeVisible();
});

test("sonido de pedidos: opcional y recordado en este dispositivo", async ({ page }) => {
  await loginPin(page, PIN.ana);
  await page.goto("/pedidos");
  const toggle = page.getByLabel("Sonar al llegar un pedido (en este dispositivo)");
  await expect(toggle).not.toBeChecked();
  await toggle.check();
  await page.reload();
  await expect(page.getByLabel("Sonar al llegar un pedido (en este dispositivo)")).toBeChecked();
});

test("Paga con: el siguiente billete y el cambio", async ({ page }) => {
  await loginPin(page, PIN.ana);
  await addProduct(page, "Latte", ["Grande", "Caliente"]);
  await openCheckout(page);
  const suggestions = page.getByTestId("paga-con");
  await expect(suggestions.getByRole("button")).toHaveCount(2);
  const first = suggestions.getByRole("button").first();
  const amount = Number((await first.innerText()).replace(/[^\d.]/g, ""));
  await first.click();
  await expect(first).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#cash-received")).toHaveValue(amount.toFixed(2));
  const change = page.getByTestId("cambio");
  await expect(change.locator("..")).toContainText("Cambio");
  await expect(change).toHaveText(/^\$\d/);
});

test("los pagos divididos se reinician si la cuenta cambia", async ({ page }) => {
  await loginPin(page, PIN.ana);
  await addProduct(page, "Latte", ["Grande", "Caliente"]);
  await openCheckout(page);
  const split = page.getByRole("button", { name: "Dividir", exact: true });
  await split.click();
  await expect(split).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("Suma exacta")).toBeVisible();
  await page.getByRole("button", { name: "Atrás" }).click();
  await addProduct(page, "Latte", ["Mediano", "Frío"]);
  await openCheckout(page);
  await expect(split).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByText("Suma exacta")).toHaveCount(0);
});

test("doble clic en Cobrar registra una sola venta", async ({ page }) => {
  await loginPin(page, PIN.ana);
  await addProduct(page, "Latte", ["Grande", "Caliente"]);
  await openCheckout(page);
  await page.getByRole("button", { name: "Exacto" }).click();
  const before = await db.sale.count();
  await page.getByRole("button", { name: /^Cobrar \$/ }).dblclick();
  await expectSaleRegistered(page);
  await page.waitForTimeout(1_000);
  expect(await db.sale.count()).toBe(before + 1);
});

test("sin red: el cobro avisa, se envía solo al volver y no se duplica", async ({ page, context }) => {
  await loginPin(page, PIN.ana);
  await addProduct(page, "Latte", ["Grande", "Caliente"]);
  await openCheckout(page);
  await page.getByRole("button", { name: "Exacto" }).click();
  const before = await db.sale.count();
  await context.setOffline(true);
  try {
    await page.getByRole("button", { name: /^Cobrar \$/ }).click();
    await expect(page.getByText("Sin conexión. La venta se envía sola al volver")).toBeVisible();
    expect(await db.sale.count()).toBe(before);
  } finally {
    await context.setOffline(false);
  }
  await expectSaleRegistered(page);
  await page.waitForTimeout(1_000);
  expect(await db.sale.count()).toBe(before + 1);
});

test("corte de caja contando billetes, con aviso de turno de más de 24 h", async ({ page }) => {
  // Turno propio para no cerrar el de las demás pruebas: el abierto se
  // aparta y se regresa al final.
  const current = await db.shift.findFirstOrThrow({ where: { branchId: BRANCH, status: "ABIERTO" } });
  await db.shift.update({ where: { id: current.id }, data: { status: "CERRADO" } });
  const shift = await db.shift.create({
    data: {
      branchId: BRANCH,
      type: "MATUTINO",
      cashierId: "emp-ana",
      openingCash: 500,
      openedAt: new Date(Date.now() - 26 * 3_600_000),
      openingConfirmedById: "emp-luis",
      openingConfirmedAt: new Date(),
    },
  });
  try {
    await loginPin(page, PIN.ana);
    await page.goto("/caja");
    await expect(page.getByTestId("aviso-turno-largo-caja")).toContainText("26 horas");
    await page.getByRole("button", { name: "Cerrar turno" }).click();
    const dialog = page.getByRole("dialog", { name: "Cerrar turno" });
    await expect(dialog.getByTestId("aviso-corte-turno-largo")).toBeVisible();

    await dialog.getByRole("button", { name: "Contar por billetes y monedas" }).click();
    await dialog.getByLabel("Billetes de $200", { exact: true }).fill("2");
    await dialog.getByLabel("Billetes de $50", { exact: true }).fill("1");
    await dialog.getByLabel("Monedas de $10", { exact: true }).fill("4");
    await dialog.getByLabel("Monedas de $5", { exact: true }).fill("2");
    await expect(dialog.locator("#closingCash")).toHaveValue("500.00");
    await dialog.getByRole("button", { name: "Registrar conteo" }).click();
    await expect(dialog.getByText("Efectivo esperado", { exact: true })).toBeVisible();
    await expect(dialog.getByText(/Diferencia de/)).toHaveCount(0);
    await dialog.locator("#confirmingPin").fill(PIN.luis);
    await dialog.getByRole("button", { name: "Confirmar cierre" }).click();
    await expect(dialog.getByText("Turno cerrado correctamente.")).toBeVisible();
    await expect(dialog.getByRole("link", { name: "Imprimir corte de caja" })).toBeVisible();
    await dialog.getByRole("button", { name: "Cerrar", exact: true }).first().click();
    await expect(page.getByRole("button", { name: "Abrir turno" })).toBeVisible();
    const closed = await db.shift.findUniqueOrThrow({ where: { id: shift.id } });
    expect(closed.status).toBe("CERRADO");
    expect(closed.closingCash?.toNumber()).toBe(500);
  } finally {
    await db.shift.delete({ where: { id: shift.id } });
    await db.shift.update({ where: { id: current.id }, data: { status: "ABIERTO" } });
  }
});
