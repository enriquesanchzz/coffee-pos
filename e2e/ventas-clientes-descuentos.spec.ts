import { test, expect } from "@playwright/test";
import { db, loginAdmin } from "./helpers";

// Ventas, Clientes y Descuentos: lista con detalle en la dirección, filtros
// que se aplican al tocarlos y el interruptor de las promociones.
const RUN = Date.now();
const CLIENT = `Nadia Fase ${RUN}`;
// Fechas que no usa ninguna otra prueba.
const DAY = new Date("2031-03-10T18:00:00Z");
const EMPTY_DAY = "2031-04-02";
const RANGE = "from=2031-03-09&to=2031-03-10";

let customerId: string;
let shiftId: string;
let employeeId: string;
let variantId: string;
const saleIds: string[] = [];

test.beforeAll(async () => {
  const shift = await db.shift.findFirstOrThrow({ orderBy: { openedAt: "desc" } });
  shiftId = shift.id;
  employeeId = shift.cashierId;
  variantId = (await db.productVariant.findFirstOrThrow({ where: { product: { name: "Latte" } } })).id;
  customerId = (await db.customer.create({ data: { name: CLIENT, phone: "5599990001", pets: { create: { name: `Bruno ${RUN}`, species: "PERRO" } } } })).id;
  for (const [hours, total, withCustomer] of [[0, 100, true], [1, 60, false], [24, 40, false]] as const) {
    const sale = await db.sale.create({
      data: {
        branchId: "branch-principal",
        shiftId,
        employeeId,
        customerId: withCustomer ? customerId : null,
        orderType: "PARA_LLEVAR",
        status: "COMPLETADA",
        subtotal: total,
        total,
        createdAt: new Date(DAY.getTime() - hours * 3600e3),
        items: { create: { productVariantId: variantId, quantity: 1, unitPrice: total, lineTotal: total } },
        payments: { create: { method: withCustomer ? "TARJETA" : "EFECTIVO", amount: total } },
      },
    });
    saleIds.push(sale.id);
  }
});

test.afterAll(async () => {
  await db.salePayment.deleteMany({ where: { saleId: { in: saleIds } } });
  await db.saleItem.deleteMany({ where: { saleId: { in: saleIds } } });
  await db.sale.deleteMany({ where: { id: { in: saleIds } } });
  await db.discountCode.deleteMany({ where: { code: { contains: String(RUN) } } });
  await db.loyaltyBalance.deleteMany({ where: { customerId } });
  await db.pet.deleteMany({ where: { customerId } });
  await db.customer.delete({ where: { id: customerId } });
  await db.$disconnect();
});

test("Ventas: por día, con lo cobrado arriba, y solo lo que no está en cero", async ({ page }) => {
  await loginAdmin(page);
  await page.goto(`/ventas?${RANGE}`);
  await expect(page.getByTestId("ventas-cobrado")).toContainText("$200.00");
  await expect(page.getByTestId("ventas-cobrado")).toContainText("Efectivo $100.00 · Tarjeta $100.00");
  await expect(page.getByTestId("ventas-total")).toContainText("3 ventas");
  await expect(page.getByRole("heading", { level: 2, name: "10 de marzo de 2031" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "9 de marzo de 2031" })).toBeVisible();
  const totals = page.getByRole("region", { name: "Totales" });
  for (const label of ["Promedio", "Propinas", "Descuentos", "Canceladas"]) await expect(totals.getByText(label, { exact: true })).toBeVisible();
  for (const label of ["Devoluciones", "Con vales", "En espera"]) await expect(totals.getByText(label, { exact: true })).toHaveCount(0);

  const shift = { branchId: "branch-principal", shiftId, employeeId };
  const open = await db.sale.create({ data: { ...shift, orderType: "PARA_LLEVAR", status: "ABIERTA", subtotal: 30, total: 30, createdAt: DAY } });
  const back = await db.saleReturn.create({ data: { ...shift, saleId: saleIds[1], authorizedById: employeeId, reason: "Prueba", refundMethod: "EFECTIVO", refundAmount: 20, createdAt: DAY } });
  try {
    await page.reload();
    await expect(totals.getByText("En espera", { exact: true })).toBeVisible();
    await expect(totals.getByText("Devoluciones", { exact: true })).toBeVisible();
  } finally {
    await db.saleReturn.delete({ where: { id: back.id } });
    await db.sale.delete({ where: { id: open.id } });
  }

  await page.goto(`/ventas?from=${EMPTY_DAY}&to=${EMPTY_DAY}`);
  await expect(page.getByTestId("ventas-total")).toContainText("Ninguna venta");
});

test("Ventas: la elegida queda en la dirección y «Atrás» regresa", async ({ page }) => {
  await loginAdmin(page);
  await page.goto(`/ventas?${RANGE}`);
  await page.getByRole("link", { name: new RegExp(`${CLIENT}.*\\$100`) }).click();
  await expect(page).toHaveURL(new RegExp(`venta=${saleIds[0]}`));
  const panel = page.getByRole("complementary", { name: "Detalle de la venta" });
  await expect(panel).toContainText(saleIds[0].slice(-8).toUpperCase());
  await page.getByRole("link", { name: /\$40\.00/ }).click();
  await expect(page).toHaveURL(new RegExp(`venta=${saleIds[2]}`));
  // Aunque se hayan visto varias, regresa a la lista.
  await page.goBack();
  await expect(page).not.toHaveURL(/venta=/);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("link", { name: new RegExp(`${CLIENT}.*\\$100`) }).click();
  await expect(page.getByTestId("ventas-total")).toBeHidden();
  await page.goBack();
  await expect(page.getByTestId("ventas-total")).toBeVisible();
});

test("Ventas: los filtros se aplican al tocarlos y siguen en la dirección", async ({ page }) => {
  await loginAdmin(page);
  await page.goto(`/ventas?${RANGE}`);
  await expect(page.getByRole("button", { name: "Filtrar" })).toHaveCount(0);
  await page.locator("#v-method").selectOption("TARJETA");
  await expect(page).toHaveURL(/method=TARJETA/);
  await expect(page.getByTestId("ventas-total")).toContainText("1 venta");
  await page.reload();
  await expect(page.locator("#v-method")).toHaveValue("TARJETA");
  await page.getByRole("button", { name: "Canceladas" }).click();
  await expect(page).toHaveURL(/status=CANCELADA/);
  await expect(page.getByTestId("ventas-total")).toContainText("Ninguna venta");
  await page.getByRole("button", { name: "Quitar filtros" }).click();
  await expect(page).toHaveURL(/\/ventas$/);
});

test("Exportar CSV: arriba en tablet, en «Más filtros» en celular", async ({ page }) => {
  await loginAdmin(page);
  await page.setViewportSize({ width: 1180, height: 820 });
  await page.goto("/ventas");
  await expect(page.getByRole("link", { name: "Exportar CSV" })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole("link", { name: "Exportar CSV" })).toBeHidden();
  await page.getByRole("button", { name: /Más filtros/ }).click();
  const link = page.getByRole("link", { name: "Exportar CSV" });
  await expect(link).toBeVisible();
  const download = page.waitForEvent("download");
  await link.click();
  expect((await download).suggestedFilename()).toMatch(/\.csv$/);
});

test("Clientes: puntos en la lista, los dos negocios en la ficha y «Atrás»", async ({ page }) => {
  await db.loyaltyBalance.create({ data: { customerId, program: "CAFE", points: 30, available: 30 } });
  await db.loyaltyBalance.create({ data: { customerId, program: "PET_SHOP", points: 12, available: 12 } });
  await loginAdmin(page);
  await page.goto("/clientes");
  await page.getByLabel("Buscar clientes").fill(CLIENT);
  await expect(page).toHaveURL(/q=Nadia/);
  const row = page.getByRole("link", { name: new RegExp(CLIENT) });
  await expect(row).toContainText("42 pts");
  await row.click();
  await expect(page).toHaveURL(new RegExp(`cliente=${customerId}`));
  const panel = page.getByRole("complementary", { name: "Ficha del cliente" });
  await expect(panel).toContainText(/Cafetería 30 · Pet Shop 12/);
  await expect(panel.getByText(`Bruno ${RUN}`)).toBeVisible();
  for (const text of ["Etiquetas y mayoreo", "Cuenta y contacto"]) await expect(panel.getByText(text, { exact: true })).toBeVisible();
  await page.goBack();
  await expect(page).not.toHaveURL(/cliente=/);
  await expect(page.getByLabel("Buscar clientes")).toHaveValue(CLIENT);
});

test("Mascotas: tarjetas por especie que abren a su dueño", async ({ page }) => {
  await loginAdmin(page);
  await page.goto(`/clientes/mascotas?q=${RUN}`);
  const card = page.getByRole("list", { name: "Mascotas" }).getByRole("link", { name: new RegExp(`Bruno ${RUN}`) });
  await expect(card).toContainText("Sin raza registrada");
  await page.getByRole("navigation", { name: "Especie" }).getByRole("link", { name: "Gatos" }).click();
  await expect(page).toHaveURL(/especie=GATO/);
  await expect(card).toHaveCount(0);
  await page.getByRole("navigation", { name: "Especie" }).getByRole("link", { name: "Perros" }).click();
  await card.click();
  await expect(page).toHaveURL(new RegExp(`/clientes/${customerId}$`));
});

test("Mensajes: el texto completo se lee antes de mandarlo y la pestaña dice cuántos hay", async ({ page }) => {
  const away = await db.customer.create({ data: { name: `Lejana ${RUN}`, phone: "5599990002" } });
  const latte = await db.sale.create({
    data: {
      branchId: "branch-principal",
      shiftId,
      employeeId,
      customerId: away.id,
      orderType: "PARA_LLEVAR",
      status: "COMPLETADA",
      subtotal: 50,
      total: 50,
      createdAt: new Date(Date.now() - 200 * 24 * 3600e3),
      items: { create: { productVariantId: variantId, quantity: 1, unitPrice: 50, lineTotal: 50 } },
    },
  });
  try {
    await loginAdmin(page);
    await page.goto("/clientes/recordatorios");
    const row = page.getByTestId("reminder-row").filter({ hasText: away.name });
    await expect(row).toContainText("No compra desde hace 200 días");
    const href = await row.getByRole("link", { name: "Enviar por WhatsApp" }).getAttribute("href");
    await expect(row).toContainText(new URL(href!).searchParams.get("text")!);
    const tab = page.getByRole("navigation", { name: "Secciones de Clientes" }).getByRole("link", { name: /^Mensajes · \d+/ });
    await expect(tab).toBeVisible();
    const before = Number((await tab.textContent())!.match(/\d+/)![0]);
    await row.getByRole("button", { name: "Omitir" }).click();
    await expect(row).toHaveCount(0);
    await expect.poll(() => db.customerReminder.count({ where: { customerId: away.id } })).toBe(1);
    await page.reload();
    const after = page.getByRole("navigation", { name: "Secciones de Clientes" }).getByRole("link", { name: /^Mensajes/ });
    expect(Number((await after.textContent())!.match(/\d+/)?.[0] ?? 0)).toBe(before - 1);
  } finally {
    await db.customerReminder.deleteMany({ where: { customerId: away.id } });
    await db.saleItem.deleteMany({ where: { saleId: latte.id } });
    await db.sale.delete({ where: { id: latte.id } });
    await db.customer.delete({ where: { id: away.id } });
  }
});

test("Promociones: el interruptor la apaga, y se regresa solo si falla", async ({ page }) => {
  const promo = await db.promotion.create({
    data: {
      name: `Promo Fase ${RUN}`,
      category: "DIA_TEMATICO",
      discountType: "PORCENTAJE",
      discountValue: 15,
      daysOfWeek: [1, 2, 3, 4, 5],
      startTime: "09:00",
      endTime: "22:00",
      isActive: true,
      variants: { create: { productVariantId: variantId } },
    },
  });
  try {
    await loginAdmin(page);
    await page.goto("/promociones");
    const on = page.getByRole("region", { name: "Se aplican solas al cobrar" });
    const off = page.getByRole("region", { name: "Apagadas" });
    await expect(on.getByRole("button", { name: new RegExp(promo.name) })).toContainText("15% de descuento · Lunes a viernes, 9:00 a 22:00");
    await on.getByRole("switch", { name: `Aplicar ${promo.name}` }).click();
    await expect(off.getByRole("switch", { name: `Aplicar ${promo.name}` })).not.toBeChecked();
    const saved = await db.promotion.findUniqueOrThrow({ where: { id: promo.id }, include: { variants: true } });
    expect(saved.isActive).toBe(false);
    // Lo demás queda igual.
    expect([saved.discountType, saved.discountValue?.toNumber(), saved.daysOfWeek, saved.startTime, saved.endTime, saved.variants.length]).toEqual([
      "PORCENTAJE", 15, [1, 2, 3, 4, 5], "09:00", "22:00", 1,
    ]);

    // Sin conexión con el servidor: vuelve a como estaba y avisa.
    await page.route("**/promociones**", (route) => (route.request().method() === "POST" ? route.abort() : route.continue()));
    await off.getByRole("switch", { name: `Aplicar ${promo.name}` }).click();
    await expect(page.locator("main").getByRole("alert")).toContainText(promo.name);
    await expect(off.getByRole("switch", { name: `Aplicar ${promo.name}` })).not.toBeChecked();
    expect((await db.promotion.findUniqueOrThrow({ where: { id: promo.id } })).isActive).toBe(false);
    await page.unroute("**/promociones**");

    // El renglón abre la edición; los filtros siguen en la dirección.
    await off.getByRole("button", { name: new RegExp(promo.name) }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await page.getByRole("group", { name: "Tipo de promoción" }).getByRole("button", { name: "Paquetes" }).click();
    await expect(page).toHaveURL(/tipo=PAQUETE/);
    await expect(page.getByRole("switch", { name: `Aplicar ${promo.name}` })).toHaveCount(0);
  } finally {
    await db.promotionVariant.deleteMany({ where: { promotionId: promo.id } });
    await db.promotion.delete({ where: { id: promo.id } });
  }
});

test("Promociones: un paquete que ya no conviene se puede apagar, no encender", async ({ page }) => {
  const products = await db.product.findMany({ where: { name: { in: ["Latte", "Americano"] } } });
  const combo = await db.combo.create({ data: { name: `Caro Fase ${RUN}`, price: 9000, isActive: true, items: { create: products.map((p) => ({ productId: p.id, quantity: 1 })) } } });
  try {
    await loginAdmin(page);
    await page.goto("/promociones");
    const control = page.getByRole("switch", { name: `Aplicar ${combo.name}` });
    await control.click();
    await expect(page.getByRole("region", { name: "Apagadas" }).getByRole("switch", { name: `Aplicar ${combo.name}` })).toBeVisible();
    await control.click();
    await expect(page.locator("main").getByRole("alert")).toContainText("debe costar menos");
    await expect(control).not.toBeChecked();
    expect((await db.combo.findUniqueOrThrow({ where: { id: combo.id } })).isActive).toBe(false);
  } finally {
    await db.comboItem.deleteMany({ where: { comboId: combo.id } });
    await db.combo.delete({ where: { id: combo.id } });
  }
});

test("Códigos: los de campaña aparte de los de clientes y de empleados", async ({ page }) => {
  const base = { type: "PORCENTAJE" as const, value: 10 };
  await db.discountCode.createMany({
    data: [
      { ...base, code: `CAMP-${RUN}` },
      { ...base, code: `EMP-${RUN}`, category: "EMPLEADO" },
      { ...base, code: `CLI-${RUN}`, customerId },
      { ...base, code: `VEN-${RUN}`, expiresAt: new Date("2020-01-01T18:00:00Z") },
    ],
  });
  await loginAdmin(page);
  await page.goto("/descuentos");
  const group = (name: string) => page.getByRole("region", { name });
  await expect(group("De campaña").getByText(`CAMP-${RUN}`)).toBeVisible();
  await expect(group("De empleados").getByText(`EMP-${RUN}`)).toBeVisible();
  await expect(group("De clientes").getByRole("button", { name: new RegExp(`CLI-${RUN}.*${CLIENT}`) })).toBeVisible();
  await page.getByRole("group", { name: "Estado del código" }).getByRole("button", { name: "Vencidos" }).click();
  await expect(page).toHaveURL(/estado=VENCIDO/);
  await expect(page.getByText(`CAMP-${RUN}`)).toHaveCount(0);
  await expect(page.getByRole("button", { name: new RegExp(`VEN-${RUN}`) })).toContainText("Venció");
  await page.reload();
  await expect(page.getByRole("group", { name: "Estado del código" }).getByRole("button", { name: "Vencidos" })).toHaveAttribute("aria-pressed", "true");
});
