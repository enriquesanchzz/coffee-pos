import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { addDaysToKey, zonedDateKey } from "../lib/time";
import { db, loginPin, openLayaway, openOrder, PIN } from "./helpers";

// Caja, Pedidos en línea, Apartados y Checklists con lista y panel: qué
// acciones tiene cada estado, que el conteo y el abono caben en la pantalla
// y que el efectivo esperado no aparece antes de registrar el conteo.
const STAMP = String(Date.now() % 100000000).padStart(8, "0");
const folio = (n: number) => `OPD-${STAMP}-${n}`;
const TODAY = zonedDateKey(new Date());
const SIZES = [
  { width: 1180, height: 820 },
  { width: 390, height: 844 },
];

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  const variant = await db.productVariant.findFirstOrThrow({ where: { isActive: true, product: { isActive: true, name: "Latte" } }, include: { product: true } });
  const shift = await db.shift.findFirstOrThrow({ where: { status: "ABIERTO" } });
  const base = (n: number) => ({
    folio: folio(n),
    name: `Cliente ${n} ${STAMP}`,
    phone: `56${STAMP}`,
    subtotal: 100,
    items: { create: [{ productVariantId: variant.id, productName: variant.product.name, variantName: variant.name, unitPrice: 100, quantity: 1 }] },
  });
  const delivery = { fulfillment: "ENVIO" as const, address: "Calle Uno 1", deliveryZoneName: `Zona ${STAMP}`, deliveryFee: 40 };
  const paid = (receiptNo: string) => ({
    onlinePayment: { create: { status: "PAGADO" as const, amount: 100, expiresAt: new Date(), receiptNo } },
  });
  const orders = [
    { ...base(1), ...delivery, deliveryDate: addDaysToKey(TODAY, 2), notes: "Tocar el timbre" },
    { ...base(2), ...delivery, status: "LISTO" as const, deliveryDate: TODAY },
    { ...base(3), ...delivery, status: "LISTO" as const, deliveryDate: TODAY, deliveryAttempts: 1, deliveryFailedAt: new Date(), deliveryFailReason: "No contestó el teléfono" },
    { ...base(4), fulfillment: "RECOGER" as const, status: "LISTO" as const, ...paid("RLISTO") },
    { ...base(5), ...delivery, status: "LISTO" as const, deliveryDate: addDaysToKey(TODAY, -2) },
    {
      ...base(6),
      fulfillment: "RECOGER" as const,
      status: "POR_PAGAR" as const,
      onlinePayment: { create: { amount: 100, expiresAt: new Date(Date.now() + 3_600_000) } },
    },
    { ...base(7), fulfillment: "RECOGER" as const, status: "CANCELADO" as const, closedAt: new Date(), ...paid("RCANC") },
    // Apartado ya liquidado: no se abona, se entrega.
    { ...base(8), kind: "APARTADO" as const, fulfillment: "RECOGER" as const, dueAt: new Date(Date.now() - 2.5 * 86_400_000) },
    { ...base(9), kind: "APARTADO" as const, fulfillment: "RECOGER" as const, dueAt: new Date(Date.now() - 1.5 * 86_400_000) },
  ];
  for (const data of orders) await db.onlineOrder.create({ data });
  for (const [n, amount] of [[8, 100], [9, 40]] as const) {
    const { id } = await db.onlineOrder.findUniqueOrThrow({ where: { folio: folio(n) } });
    await db.layawayPayment.create({ data: { orderId: id, method: "TARJETA", amount, shiftId: shift.id, employeeId: shift.cashierId } });
  }
});

test.afterAll(async () => {
  await db.layawayPayment.deleteMany({ where: { order: { folio: { contains: `OPD-${STAMP}` } } } });
  await db.onlineOrder.deleteMany({ where: { folio: { contains: `OPD-${STAMP}` } } });
});

// Nada se desborda a lo ancho ni a lo alto dentro del diálogo.
async function fits(page: Page) {
  const dialog = page.getByRole("dialog");
  const size = await dialog.evaluate((el) => [el.scrollHeight - el.clientHeight, el.scrollWidth - el.clientWidth]);
  expect(size).toEqual([0, 0]);
}

async function noViolations(page: Page) {
  // Sin transiciones de color a medias (al cambiar de tamaño o de pantalla).
  await expect.poll(() => page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running").length)).toBe(0);
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => [v.id, v.nodes.map((n) => n.html.slice(0, 160))])).toEqual([]);
}

for (const size of SIZES) {
  test(`corte ciego a ${size.width}: contar y registrar cabe, y lo que debe haber sale después`, async ({ page }) => {
    await page.setViewportSize(size);
    await loginPin(page, PIN.ana);
    await page.goto("/caja");
    await expect(page.getByTestId("vendido")).toBeVisible();
    await expect(page.getByText(/esperado|debe haber/i)).toHaveCount(0);
    await noViolations(page);
    // Lo que debe haber tampoco viaja al navegador antes del conteo.
    const answers: Promise<string>[] = [];
    page.on("response", (res) => {
      if (res.request().method() === "POST") answers.push(res.text().catch(() => ""));
    });
    await page.getByRole("button", { name: "Hacer corte de caja" }).click();
    const dialog = page.getByRole("dialog", { name: "Cuenta el efectivo" });
    const register = dialog.getByRole("button", { name: "Registrar conteo" });
    await expect(register).toBeDisabled();
    await expect(register).toBeInViewport({ ratio: 1 });
    await fits(page);
    // Con el teclado: 2 de $1,000, siguiente, 1 de $500.
    await dialog.getByRole("button", { name: "2", exact: true }).click();
    await dialog.getByRole("button", { name: "Siguiente" }).click();
    await dialog.getByRole("button", { name: "1", exact: true }).click();
    await expect(dialog.getByTestId("contado")).toHaveText("$2,500.00");
    await expect(dialog.getByLabel("Billetes de $500", { exact: true })).toHaveValue("1");
    await expect(dialog.getByText(/esperado|debe haber/i)).toHaveCount(0);
    expect((await Promise.all(answers)).join("")).not.toContain("expectedCash");
    await noViolations(page);

    await register.click();
    const result = page.getByRole("dialog", { name: "Corte de caja" });
    await expect(result.getByText("Debe haber", { exact: true })).toBeVisible();
    await expect(result.getByTestId("resultado-corte")).toBeVisible();
    // El conteo registrado ya no se edita.
    await expect(result.getByTestId("conteo-billetes")).toHaveCount(0);
    await noViolations(page);
    await result.getByRole("button", { name: "Volver" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(await db.shift.count({ where: { status: "ABIERTO" } })).toBe(1);
  });

  test(`movimiento de caja y abono a ${size.width}: caben sin desplazarse`, async ({ page }) => {
    await page.setViewportSize(size);
    await loginPin(page, PIN.ana);
    await page.goto("/caja");
    await page.getByRole("button", { name: "Movimiento de caja" }).click();
    const movement = page.getByRole("dialog", { name: "Movimiento de caja" });
    for (const key of ["8", "5", "Punto decimal", "5"]) await movement.getByRole("button", { name: key, exact: true }).click();
    await movement.getByLabel(/Es un gasto del negocio/).check();
    await expect(movement.getByRole("button", { name: "Escribe el motivo" })).toBeDisabled();
    await movement.getByLabel("Motivo").fill("Hielo");
    await expect(movement.getByRole("button", { name: "Registrar retiro de $85.50" })).toBeInViewport({ ratio: 1 });
    await fits(page);
    await noViolations(page);

    await page.goto("/apartados");
    const panel = await openLayaway(page, folio(9));
    await panel.getByRole("button", { name: "Abonar" }).click();
    const pay = page.getByRole("dialog", { name: "Abonar" });
    await pay.getByRole("button", { name: "Transferencia" }).click();
    await pay.getByRole("button", { name: "Todo · $60.00" }).click();
    await expect(pay.getByTestId("queda")).toHaveText("$0.00");
    await expect(pay.getByRole("button", { name: "Abonar $60.00" })).toBeInViewport({ ratio: 1 });
    await fits(page);
    await noViolations(page);
  });
}

test("cada estado de pedido tiene su acción principal y conserva las demás", async ({ page }) => {
  await page.setViewportSize(SIZES[0]);
  await loginPin(page, PIN.ana);
  await page.goto("/pedidos");
  const button = (name: string) => page.getByRole("complementary", { name: "Pedido", exact: true }).getByRole("button", { name, exact: true });
  const link = (name: string) => page.getByRole("complementary", { name: "Pedido", exact: true }).getByRole("link", { name, exact: true });

  // Orden: no entregado, atrasado y luego por día.
  const mine = page.getByTestId("pedidos").getByRole("listitem").filter({ hasText: STAMP });
  await expect(mine.nth(0)).toContainText(folio(3));
  await expect(mine.nth(1)).toContainText(folio(5));
  await expect(mine.last()).toContainText(folio(1));

  const nuevo = await openOrder(page, folio(1));
  await expect(nuevo.getByTestId("por-cobrar")).toHaveText("$140.00");
  await expect(nuevo).toContainText("Tocar el timbre");
  await expect(button("Marcar como listo")).toBeVisible();
  await expect(link("Cobrar y entregar")).toHaveAttribute("href", /^\/pos\?pedido=/);
  await expect(button("Cambiar día")).toBeVisible();
  await expect(button("Cancelar pedido")).toBeVisible();
  await expect(button("No se pudo entregar")).toHaveCount(0);

  await openOrder(page, folio(2));
  await expect(link("Cobrar y entregar")).toHaveAttribute("href", /^\/pos\?pedido=/);
  for (const name of ["Cambiar día", "No se pudo entregar", "Cancelar pedido"]) await expect(button(name)).toBeVisible();
  await expect(button("Marcar como listo")).toHaveCount(0);

  const failed = await openOrder(page, folio(3));
  await expect(failed).toContainText("No se pudo entregar: No contestó el teléfono");
  await expect(button("Elegir otro día")).toBeVisible();
  await expect(link("Acordar otro día por WhatsApp")).toBeVisible();
  await expect(link("Cobrar y entregar")).toBeVisible();
  await expect(button("Cancelar pedido")).toBeVisible();

  const ready = await openOrder(page, folio(4));
  await expect(ready).toContainText("Ya pagó en línea");
  await expect(ready).toContainText("recibo RLISTO");
  await expect(link("Entregar")).toHaveAttribute("href", /^\/pos\?pedido=/);
  await expect(button("Cambiar día")).toHaveCount(0);
  await noViolations(page);

  await page.goto("/pedidos?estado=pagos");
  const waiting = await openOrder(page, folio(6));
  await expect(waiting).toContainText("No lo prepares todavía");
  await expect(waiting.getByRole("button", { name: "Cancelar pedido" })).toHaveCount(0);
  const refund = await openOrder(page, folio(7));
  await expect(refund).toContainText("Falta reembolsar");
  await expect(button("Reembolsar $100.00")).toBeVisible();
  await expect(button("Ya lo reembolsé en Clip")).toBeVisible();
});

test("la lista se actualiza sola y no cambia el pedido abierto", async ({ page }) => {
  await page.setViewportSize(SIZES[0]);
  await loginPin(page, PIN.ana);
  await page.goto("/pedidos");
  const panel = await openOrder(page, folio(1));
  await panel.getByRole("button", { name: "Cancelar pedido" }).click();
  await page.getByLabel("Motivo").fill("Lo estoy escribiendo");
  // Llega uno que va antes en la lista.
  const { id, createdAt, updatedAt, publicToken, ...copy } = await db.onlineOrder.findUniqueOrThrow({ where: { folio: folio(3) } });
  expect([id, createdAt, updatedAt, publicToken].every(Boolean)).toBe(true);
  await db.onlineOrder.create({ data: { ...copy, folio: folio(10), createdAt: new Date(0) } });
  await expect(page.getByTestId("pedidos")).toContainText(folio(10), { timeout: 40_000 });
  await expect(panel).toBeVisible();
  await expect(page.getByLabel("Motivo")).toHaveValue("Lo estoy escribiendo");
});

test("celular: el pedido es otra pantalla con Volver", async ({ page }) => {
  await page.setViewportSize(SIZES[1]);
  await loginPin(page, PIN.ana);
  await page.goto("/pedidos");
  await expect(page.getByRole("complementary", { name: "Pedido", exact: true })).toBeHidden();
  const panel = await openOrder(page, folio(2));
  await expect(panel.getByRole("link", { name: "Cobrar y entregar" })).toBeInViewport({ ratio: 1 });
  await expect(page.getByTestId("pedidos")).toBeHidden();
  await noViolations(page);
  await panel.getByRole("button", { name: "Volver" }).click();
  await expect(panel).toBeHidden();
  await expect(page.getByTestId("pedidos")).toBeVisible();
  await noViolations(page);
});

test("apartado vencido y liquidado: se entrega; nunca ofrece abonar de más", async ({ page }) => {
  await page.setViewportSize(SIZES[0]);
  await loginPin(page, PIN.ana);
  await page.goto("/apartados");
  const paid = await openLayaway(page, folio(8));
  await expect(paid).toContainText("Liquidado");
  await expect(paid.getByRole("link", { name: "Entregar", exact: true })).toHaveAttribute("href", /^\/pos\?pedido=/);
  await expect(paid.getByRole("button", { name: "Abonar" })).toHaveCount(0);
  const open = await openLayaway(page, folio(9));
  await expect(open.getByTestId("resta")).toHaveText("$60.00");
  await expect(open).toContainText("Llámale o cancélalo.");
  await expect(open.getByRole("link", { name: "Liquidar y entregar" })).toBeVisible();
  await noViolations(page);
  // Un cajero sin permiso de anular ventas no puede cancelarlo.
  await loginPin(page, PIN.luis);
  await page.goto("/apartados");
  await expect((await openLayaway(page, folio(9))).getByRole("button", { name: "Cancelar apartado" })).toHaveCount(0);
});

test("checklists: una lista a la vez en celular, todas en tablet", async ({ page }) => {
  const names = [1, 2, 3, 4].map((n) => `Lista ${n} ${STAMP}`);
  for (const [sortOrder, name] of names.entries()) {
    await db.checklist.create({ data: { name, frequency: "DIARIA", sortOrder: sortOrder - 20, items: { create: [{ label: `Punto ${name}`, sortOrder: 0 }] } } });
  }
  try {
    await page.setViewportSize(SIZES[1]);
    await loginPin(page, PIN.luis);
    await page.goto("/checklists");
    const list = (name: string) => page.getByRole("region", { name, exact: true });
    await expect(list(names[0])).toBeVisible();
    await expect(list(names[1])).toBeHidden();
    const tab = page.getByRole("button", { name: new RegExp(`^${names[1]}`) });
    await tab.click();
    await expect(list(names[0])).toBeHidden();
    const box = list(names[1]).getByRole("checkbox");
    const size = (await box.boundingBox())!;
    expect([Math.round(size.width), Math.round(size.height)]).toEqual([28, 28]);
    await list(names[1]).getByText(`Punto ${names[1]}`).click();
    await expect(box).toBeChecked();
    await expect(tab).toContainText("Completa");
    await expect(list(names[1]).getByText(/^Luis · /)).toBeVisible();
    await noViolations(page);
    await page.setViewportSize(SIZES[0]);
    for (const name of names) await expect(list(name)).toBeVisible();
    await noViolations(page);
  } finally {
    await db.checklist.updateMany({ where: { name: { contains: STAMP } }, data: { isActive: false } });
  }
});

test("modo oscuro: las cuatro pantallas se leen", async ({ page }) => {
  // axe no mide el contraste de un solo carácter: el contador de pedidos
  // nuevos necesita dos dígitos.
  for (let n = 20; n < 30; n++) {
    await db.onlineOrder.create({ data: { folio: folio(n), name: `Cliente ${n} ${STAMP}`, phone: `56${STAMP}`, fulfillment: "RECOGER", subtotal: 100 } });
  }
  const branch = await db.branch.findFirstOrThrow();
  await db.branch.updateMany({ data: { themeMode: "oscuro", themeBackgroundColor: null } });
  try {
    await page.setViewportSize(SIZES[0]);
    await loginPin(page, PIN.ana);
    for (const path of ["/caja", "/pedidos", "/pedidos/ruta", "/apartados", "/checklists"]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(page.getByTestId("pedidos-nuevos")).toHaveText(/^\d{2,}$/);
      await noViolations(page);
    }
    await page.goto("/pedidos");
    await openOrder(page, folio(5));
    await noViolations(page);
    await page.goto("/caja");
    await page.getByRole("button", { name: "Hacer corte de caja" }).click();
    await noViolations(page);
  } finally {
    await db.branch.updateMany({ data: { themeMode: branch.themeMode, themeBackgroundColor: branch.themeBackgroundColor } });
  }
});
