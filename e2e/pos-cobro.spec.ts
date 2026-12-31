import { expect, test, type Page } from "@playwright/test";
import { addProduct, db, expectSaleRegistered, loginPin, PIN } from "./helpers";
import { DEFAULT_BRANCH_ID as BRANCH } from "../lib/constants";
import { saleFolio } from "../lib/folio";

// Rediseño del POS, fase 5: cobro, propina solo sobre cafetería y
// confirmación.

const RUN = Date.now() % 1_000_000;
const COFFEE = `Café R5 ${RUN}`;
const TOY = `Pelota R5 ${RUN}`;
const CUSTOMER = `Cliente R5 ${RUN}`;
let productIds: string[] = [];
let coffeeVariantId = "";
let toyVariantId = "";

test.beforeAll(async () => {
  const cafe = await db.productCategory.create({ data: { name: `Bebidas R5 ${RUN}`, businessUnit: "CAFE" } });
  const pet = await db.productCategory.create({ data: { name: `Juguetes R5 ${RUN}`, businessUnit: "PET_SHOP" } });
  const create = (name: string, categoryId: string, price: number) =>
    db.product.create({
      data: {
        name,
        categoryId,
        type: "REVENTA_DIRECTA",
        isPerishable: false,
        variants: { create: [{ name: "Única", price }] },
        branchProducts: { create: { branchId: BRANCH } },
      },
      include: { variants: true },
    });
  const coffee = await create(COFFEE, cafe.id, 27);
  const toy = await create(TOY, pet.id, 419);
  productIds = [coffee.id, toy.id];
  coffeeVariantId = coffee.variants[0].id;
  toyVariantId = toy.variants[0].id;
  await db.customer.create({ data: { name: CUSTOMER, phone: `56${String(RUN).padStart(8, "0")}` } });
});

test.afterAll(async () => {
  await db.product.updateMany({ where: { id: { in: productIds } }, data: { isActive: false } });
});

const tips = (page: Page) => page.getByRole("group", { name: "Propina", exact: true });
const method = (page: Page, name: string) =>
  page.getByRole("group", { name: "Método de pago" }).getByRole("button", { name, exact: true });
const confirm = (page: Page) => page.getByRole("button", { name: /^(Cobrar \$|Faltan \$|Calculando…|Cobrando…)/ });
const total = (page: Page) => page.getByRole("button", { name: /^Total a cobrar/ });
const receipt = (page: Page) => page.locator("[data-receipt]");

async function openCheckout(page: Page) {
  await page.getByRole("button", { name: "Cobrar", exact: true }).click();
  await expect(page.getByRole("button", { name: "Exacto" })).toBeEnabled();
}

async function resumeTab(page: Page, name: string) {
  await page.getByRole("button", { name: /en espera/i }).first().click();
  await page.getByRole("dialog").locator("li", { hasText: name }).getByRole("button", { name: "Retomar" }).click();
}

// Los pagos suman total + propina al centavo, y cada propina su parte.
async function lastSale() {
  const sale = await db.sale.findFirstOrThrow({
    where: { status: "COMPLETADA", items: { some: { productVariantId: { in: [coffeeVariantId, toyVariantId] } } } },
    orderBy: { createdAt: "desc" },
    include: { payments: true },
  });
  const sum = (key: "amount" | "tipAmount") => sale.payments.reduce((n, p) => n + Math.round(p[key].toNumber() * 100), 0);
  expect(sum("amount")).toBe(Math.round(sale.total.add(sale.tipAmount).toNumber() * 100));
  expect(sum("tipAmount")).toBe(Math.round(sale.tipAmount.toNumber() * 100));
  return sale;
}

test("propina: solo café y solo Pet Shop", async ({ page }) => {
  await loginPin(page, PIN.ana);
  await addProduct(page, COFFEE);
  await openCheckout(page);
  await tips(page).getByRole("button", { name: "20%" }).click();
  await expect(total(page)).toContainText("$32.00");
  await page.getByRole("button", { name: "Exacto" }).click();
  await confirm(page).click();
  await expectSaleRegistered(page);
  expect((await lastSale()).tipAmount.toNumber()).toBe(5);

  await addProduct(page, TOY);
  await openCheckout(page);
  await expect(total(page)).toContainText("$419.00");
  await expect(tips(page)).toHaveCount(0);
  await page.getByRole("button", { name: "Exacto" }).click();
  await confirm(page).click();
  await expectSaleRegistered(page);
  expect((await lastSale()).tipAmount.toNumber()).toBe(0);
});

test("propina en cuenta mixta: 10% de $27 son $3, y al quitar el café vuelve a cero", async ({ page }) => {
  await loginPin(page, PIN.ana);
  await addProduct(page, COFFEE);
  await addProduct(page, TOY);
  await openCheckout(page);
  await tips(page).getByRole("button", { name: "10%" }).click();
  await expect(total(page)).toContainText("$449.00");

  // La cuenta sigue a la vista y se puede corregir durante el cobro.
  const line = page.getByTestId("linea-cuenta").filter({ hasText: COFFEE });
  await line.getByRole("button", { name: new RegExp(`^Quitar ${COFFEE}`) }).click();
  await expect(tips(page)).toHaveCount(0);
  await expect(total(page)).toContainText("$419.00");
  await page.getByRole("button", { name: "Atrás" }).click();
  await addProduct(page, COFFEE);
  await openCheckout(page);
  await expect(tips(page).getByRole("button", { name: "Sin propina" })).toHaveAttribute("aria-pressed", "true");
  await expect(total(page)).toContainText("$446.00");
});

test("propina con descuento: se calcula sobre lo que queda de cafetería", async ({ page }) => {
  await loginPin(page, PIN.ana);
  await addProduct(page, COFFEE);
  await addProduct(page, TOY);
  await openCheckout(page);
  await page.getByRole("button", { name: /^Cupón o descuento/ }).click();
  await page.getByRole("button", { name: "Manual" }).click();
  await page.fill("#manualValue", "50");
  await page.fill("#authorizingPin", PIN.ana);
  await tips(page).getByRole("button", { name: "20%" }).click();
  // Mitad de $27 = $13.50 → 20% = $2.70 → $3. Total 223 + 3.
  await expect(total(page)).toContainText("$226.00");
  await method(page, "Tarjeta").click();
  await confirm(page).click();
  await expectSaleRegistered(page);
  const sale = await lastSale();
  expect(sale.total.toNumber()).toBe(223);
  expect(sale.tipAmount.toNumber()).toBe(3);
});

test("pago dividido: a cada quien el porcentaje de su parte de cafetería", async ({ page }) => {
  await loginPin(page, PIN.ana);
  await addProduct(page, COFFEE);
  await addProduct(page, COFFEE);
  await addProduct(page, TOY);
  await openCheckout(page);
  await method(page, "Dividir").click();
  await page.getByRole("button", { name: "Repartir" }).click();
  // $473 entre dos: a cada quien $27 de café → 20% = $5.40 → $5.
  await page.getByRole("group", { name: "Propina del pago 1" }).getByRole("button", { name: "20%" }).click();
  await expect(total(page)).toContainText("$478.00");
  await page.getByRole("combobox", { name: "Método de este pago" }).nth(1).selectOption("TARJETA");
  await page.getByLabel("Efectivo recibido en este pago").first().fill("300");
  await confirm(page).click();
  // Dividido: el número grande es el total; el cambio va aparte.
  await expect(receipt(page).getByTestId("numero-grande")).toHaveText("$478.00");
  await expect(receipt(page)).toContainText("Entrega de cambio $58.50");
  await expectSaleRegistered(page);
  const sale = await lastSale();
  expect(sale.tipAmount.toNumber()).toBe(5);
  expect(sale.payments.map((p) => p.amount.toNumber()).sort()).toEqual([236.5, 241.5]);
});

test("cuenta retomada: la propina cuenta el café de las dos rondas", async ({ page }) => {
  await loginPin(page, PIN.ana);
  await page.getByRole("button", { name: "Para llevar", exact: true }).click();
  await page.fill("#table-number", `R5 ${RUN}`);
  await addProduct(page, COFFEE);
  await addProduct(page, TOY);
  await page.getByRole("button", { name: "Dejar en espera" }).click();
  await expectSaleRegistered(page, "Pedido dejado en espera");
  await resumeTab(page, `R5 ${RUN}`);
  await expect(page.getByText("Ya en la cuenta")).toBeVisible();
  await addProduct(page, COFFEE);
  await openCheckout(page);
  await tips(page).getByRole("button", { name: "20%" }).click();
  // 27 + 27 = 54 → $10.80 → $11.
  await expect(total(page)).toContainText("$484.00");
  await page.getByRole("button", { name: "Exacto" }).click();
  await confirm(page).click();
  await expectSaleRegistered(page);
  expect((await lastSale()).tipAmount.toNumber()).toBe(11);
});

test("propina alta: se compara con lo de cafetería y pide confirmarla", async ({ page }) => {
  await loginPin(page, PIN.ana);
  await addProduct(page, COFFEE);
  await addProduct(page, TOY);
  await openCheckout(page);
  await page.getByLabel("Otra propina en pesos").fill("20");
  await method(page, "Tarjeta").click();
  await expect(confirm(page)).toBeDisabled();
  await page.getByLabel(/^Confirmo una propina de \$20\.00/).check();
  await expect(confirm(page)).toBeEnabled();
});

test("el servidor rechaza propina sin cafetería, en venta directa y al cerrar una cuenta", async ({ page }) => {
  await loginPin(page, PIN.ana);
  // Se altera lo que manda el navegador: el POS nunca la enviaría.
  let tampered = 0;
  await page.route("**/pos", async (route) => {
    const body = route.request().postData();
    if (route.request().method() !== "POST" || !body?.includes('"payments":[')) return route.continue();
    tampered += 1;
    await route.continue({ postData: body.replace(/"tipAmount":0/g, '"tipAmount":5').replace(/"amount":419/g, '"amount":424') });
  });
  const before = await db.sale.count({ where: { status: "COMPLETADA" } });
  const charge = async () => {
    await openCheckout(page);
    await page.getByRole("button", { name: "Exacto" }).click();
    await confirm(page).click();
    await expect(page.getByText("La propina solo aplica a cafetería.")).toBeVisible();
    await page.getByRole("button", { name: "Atrás" }).click();
  };
  await addProduct(page, TOY);
  await charge();
  await page.getByRole("button", { name: "Para llevar", exact: true }).click();
  await page.fill("#table-number", `R5b ${RUN}`);
  await page.getByRole("button", { name: "Dejar en espera" }).click();
  await expectSaleRegistered(page, "Pedido dejado en espera");
  await resumeTab(page, `R5b ${RUN}`);
  await expect(page.getByText("Ya en la cuenta")).toBeVisible();
  await charge();
  expect(tampered).toBe(2);
  expect(await db.sale.count({ where: { status: "COMPLETADA" } })).toBe(before);
  await db.sale.updateMany({ where: { tableNumber: `R5b ${RUN}`, status: "ABIERTA" }, data: { status: "CANCELADA", cancelReason: "e2e" } });
});

test("teclado en pantalla y físico, y un código de barras no se toma como dinero", async ({ page }) => {
  await loginPin(page, PIN.ana);
  await addProduct(page, COFFEE);
  await openCheckout(page);
  const cash = page.locator("#cash-received");
  const change = page.getByTestId("cambio");
  await expect(change).toHaveText("$27.00");
  await expect(change.locator("..")).toContainText("Falta");
  const keypad = page.getByRole("group", { name: "Teclado numérico" });
  await keypad.getByRole("button", { name: "5", exact: true }).click();
  await keypad.getByRole("button", { name: "0", exact: true }).click();
  await expect(cash).toHaveValue("50");
  await expect(change).toHaveText("$23.00");
  await keypad.getByRole("button", { name: "Quitar la última cifra" }).click();
  await expect(cash).toHaveValue("5");
  await keypad.getByRole("button", { name: "Borrar" }).click();
  await expect(cash).toHaveValue("");

  await page.keyboard.type("100", { delay: 120 });
  await expect(cash).toHaveValue("100");
  // Lector: muchas cifras en milisegundos y Enter.
  const sales = await db.sale.count();
  await page.keyboard.type("7501234567890");
  await page.keyboard.press("Enter");
  await expect(page.getByText("No hay ningún producto con el código 7501234567890.")).toBeVisible();
  await expect(cash).toHaveValue("100");
  expect(await db.sale.count()).toBe(sales);

  // Después de "Exacto" la siguiente cifra empieza de nuevo; Enter cobra.
  await page.getByRole("button", { name: "Exacto" }).click();
  await page.keyboard.press("5");
  await page.waitForTimeout(100);
  await page.keyboard.press("0");
  await expect(cash).toHaveValue("50");
  await page.getByRole("heading", { name: "¿Cómo paga?" }).focus();
  await page.keyboard.press("Enter");
  await expect(receipt(page).getByTestId("numero-grande")).toHaveText("$23.00");
  await expectSaleRegistered(page);
  expect(await db.sale.count()).toBe(sales + 1);
});

test("confirmación: total cobrado, cambio, WhatsApp con teléfono y foco en Nueva venta", async ({ page }) => {
  await loginPin(page, PIN.ana);
  await page.locator("#customer").fill(CUSTOMER);
  await page.getByRole("option", { name: new RegExp(`^${CUSTOMER}`) }).first().click();
  await addProduct(page, COFFEE);
  await openCheckout(page);
  await tips(page).getByRole("button", { name: "10%" }).click();
  await page.getByRole("button", { name: "Paga con $50" }).click();
  await confirm(page).click();

  const panel = receipt(page);
  await expect(panel).toContainText("Venta registrada");
  await expect(panel.getByTestId("total-cobrado")).toHaveText("$30.00");
  await expect(panel).toContainText("Entrega de cambio");
  await expect(panel.getByTestId("numero-grande")).toHaveText("$20.00");
  await expect(panel.getByRole("button", { name: "Nueva venta" })).toBeFocused();
  const sale = await lastSale();
  const href = await panel.getByRole("link", { name: "Enviar por WhatsApp" }).getAttribute("href");
  expect(href).toContain("https://wa.me/5256");
  const text = decodeURIComponent(href!.split("text=")[1]);
  expect(text).toContain(`Folio ${saleFolio(sale.id)}`);
  expect(text).toContain(`1 × ${COFFEE}`);
  expect(text).toContain("Total $30.00");
  expect(text).not.toContain("/pos");
  await page.keyboard.press("Enter");
  await expect(panel).toBeHidden();

  // Sin cliente no hay a quién enviarlo; con tarjeta el número es el total.
  await addProduct(page, COFFEE);
  await openCheckout(page);
  await method(page, "Tarjeta").click();
  await confirm(page).click();
  await expect(panel.getByTestId("numero-grande")).toHaveText("$27.00");
  await expect(panel.getByRole("link", { name: "Imprimir ticket" })).toBeVisible();
  await expect(panel.getByRole("link", { name: "Enviar por WhatsApp" })).toHaveCount(0);
  await expectSaleRegistered(page);
});

for (const [width, height] of [[390, 844], [768, 1024], [1024, 768], [1180, 820], [1440, 900]] as const) {
  test(`${width} px: el botón y los métodos no se mueven, sin desplazamiento horizontal`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await loginPin(page, PIN.ana);
    await addProduct(page, COFFEE);
    if (width < 768) await page.getByRole("button", { name: /^Ver cuenta/ }).click();
    await openCheckout(page);
    const boxes = new Set<string>();
    const panels = new Set<string>();
    for (const name of ["Efectivo", "Tarjeta", "Transferencia", "Dividir"]) {
      await method(page, name).click();
      await expect(method(page, name)).toHaveAttribute("aria-pressed", "true");
      boxes.add(JSON.stringify([await confirm(page).boundingBox(), await method(page, "Efectivo").boundingBox()]));
      if (name !== "Dividir") panels.add(JSON.stringify(await page.getByTestId("panel-metodo").boundingBox()));
      await expect(confirm(page)).toBeInViewport({ ratio: 1 });
      const overflow = await page.evaluate(() => {
        const panel = document.querySelector('[data-testid="panel-cobro"]')!;
        return [document.documentElement.scrollWidth - innerWidth, panel.scrollWidth - panel.clientWidth];
      });
      expect(Math.max(...overflow), name).toBeLessThanOrEqual(0);
    }
    expect(boxes.size).toBe(1);
    expect(panels.size).toBe(1);
  });
}
