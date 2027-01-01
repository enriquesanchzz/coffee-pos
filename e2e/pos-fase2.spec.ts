import { test, expect, type Page } from "@playwright/test";
import { addProduct, db, ensureShotExtra, expectSaleRegistered, loginAdmin, loginPin, PIN } from "./helpers";
import { DEFAULT_BRANCH_ID as BRANCH, DEFAULT_STOCK_LOCATION_ID as LOCATION } from "../lib/constants";

// Rediseño UX del POS, fase 2 (auditoría 11/12/2026): extras curados,
// precios calculados redondeados, piezas únicas de Pet Shop, etiqueta de
// negocio por línea y chip del cliente con puntos, cupones y su tarjeta.

const RUN = Date.now() % 1_000_000;
const UNIQUE = `Collar F2 ${RUN}`;
const FEW = `Hueso F2 ${RUN}`;
const CUSTOMER = `Lealtad F2 ${RUN}`;
const COUPON = `F2-${RUN}`;

let uniqueStockId = "";
let cardCode = "";
const productIds: string[] = [];

async function petProduct(categoryId: string, name: string, pieces: number) {
  const product = await db.product.create({
    data: {
      name,
      categoryId,
      type: "REVENTA_DIRECTA",
      isPerishable: false,
      variants: { create: [{ name: "Única", price: 149 }] },
      branchProducts: { create: { branchId: BRANCH } },
    },
    include: { variants: true },
  });
  productIds.push(product.id);
  const stockCategory = await db.ingredientCategory.upsert({ where: { name: "Pet Shop" }, update: {}, create: { name: "Pet Shop" } });
  const item = await db.ingredient.create({
    data: { name: `${name} — Única`, categoryId: stockCategory.id, kind: "ATOMICO", baseUnit: "PIEZA", purchaseUnit: "PIEZA" },
  });
  await db.productVariant.update({ where: { id: product.variants[0].id }, data: { stockItemId: item.id } });
  await db.inventoryStock.create({ data: { ingredientId: item.id, stockLocationId: LOCATION, quantity: pieces } });
  return item.id;
}

test.beforeAll(async () => {
  await ensureShotExtra();
  await db.branch.update({ where: { id: BRANCH }, data: { priceRoundingStep: 1 } });
  const category = await db.productCategory.create({ data: { name: `Accesorios F2 ${RUN}`, businessUnit: "PET_SHOP" } });
  uniqueStockId = await petProduct(category.id, UNIQUE, 1);
  await petProduct(category.id, FEW, 3);

  const customer = await db.customer.create({
    data: {
      name: CUSTOMER,
      phone: `34${String(RUN).padStart(8, "0")}`,
      loyaltyCard: { create: {} },
      loyaltyBalances: {
        create: (["CAFE", "PET_SHOP", "GLOBAL"] as const).map((program) => ({ program, points: 120, lifetimePoints: 120 })),
      },
      discountCodes: { create: [{ code: COUPON, type: "PORCENTAJE", value: 10 }] },
    },
    include: { loyaltyCard: true },
  });
  cardCode = customer.loyaltyCard!.code!;
});

test.afterAll(async () => {
  await db.product.updateMany({ where: { id: { in: productIds } }, data: { isActive: false } });
  await db.branch.update({ where: { id: BRANCH }, data: { priceRoundingStep: 1 } });
  await db.ingredient.updateMany({ where: { name: "Esencia de vainilla" }, data: { soldAsExtra: false, extraName: null } });
});

function cartLines(page: Page) {
  return page.getByTestId("linea-cuenta");
}

async function openProduct(page: Page, name: string) {
  await page.getByLabel("Buscar en todo el menú").fill(name);
  await page.getByTestId("tarjeta-pos").filter({ hasText: name }).first().click();
}

test("extras curados: solo los marcados, con su nombre, y se agregan en 1 toque", async ({ page }) => {
  await loginPin(page, PIN.ana);
  await openProduct(page, "Latte");
  const dialog = page.getByRole("dialog");
  const extras = dialog.getByTestId("extras-rapidos");
  await expect(extras.getByRole("button", { name: /^Agregar Shot/ })).toBeVisible();
  // Ya no se ofrecen todos los insumos (agua, hielo, vasos…).
  await expect(dialog.getByRole("combobox", { name: "Ingrediente extra" })).toHaveCount(0);
  await expect(extras.getByRole("button", { name: /Agua|Hielo|Vaso/ })).toHaveCount(0);

  const total = dialog.getByTestId("total-producto");
  const before = Number((await total.innerText()).replace(/[^\d.]/g, ""));
  await extras.getByRole("button", { name: /^Agregar Shot/ }).click();
  await expect(dialog.getByRole("listitem").filter({ hasText: "Shot" })).toBeVisible();
  const after = Number((await total.innerText()).replace(/[^\d.]/g, ""));
  expect(after).toBeGreaterThan(before);
  expect(Number.isInteger(after)).toBe(true);
  // Segundo toque: dos shots.
  await extras.getByRole("button", { name: /^Agregar Shot/ }).click();
  await expect(extras.getByRole("button", { name: /llevas 2/ })).toBeVisible();
});

test("ningún total lleva centavos: leches y extras calculados se redondean al cobrar", async ({ page }) => {
  await loginPin(page, PIN.ana);
  await openProduct(page, "Latte");
  const dialog = page.getByRole("dialog");
  for (const option of ["Chico", "Caliente"]) await dialog.getByRole("button", { name: option, exact: true }).click();
  await dialog.getByRole("button", { name: /^Soya/ }).click();
  await expect(dialog.getByRole("button", { name: /^Soya/ })).not.toContainText(/\.\d[1-9]|\.[1-9]\d/);
  await dialog.getByTestId("extras-rapidos").getByRole("button", { name: /^Agregar Shot/ }).click();
  await dialog.getByRole("button", { name: /^Agregar \$/ }).click();
  await addProduct(page, "Latte", ["Mediano", "Frío"]);

  await page.getByRole("button", { name: "Cobrar", exact: true }).click();
  await page.getByRole("button", { name: "Exacto" }).click();
  await page.getByRole("button", { name: /^Cobrar \$/ }).click();
  await expectSaleRegistered(page);

  const sale = await db.sale.findFirstOrThrow({
    orderBy: { createdAt: "desc" },
    include: { items: { include: { modifiers: true, ingredientAdjustments: true } } },
  });
  expect(Number.isInteger(sale.total.toNumber())).toBe(true);
  for (const item of sale.items) {
    expect(Number.isInteger(item.unitPrice.toNumber())).toBe(true);
    for (const m of item.modifiers) expect(Number.isInteger(m.priceDelta.toNumber())).toBe(true);
    for (const e of item.ingredientAdjustments) expect(Number.isInteger(e.priceDelta.toNumber())).toBe(true);
  }
  expect(sale.items.some((i) => i.ingredientAdjustments.length > 0)).toBe(true);
});

test("Configuración → Costos y precios: redondeo a $0.50", async ({ page }) => {
  try {
    await loginAdmin(page);
    await page.goto("/configuracion/costos");
    await page.getByRole("button", { name: "A $0.50" }).click();
    await page.getByRole("button", { name: "Guardar" }).nth(1).click();
    await expect(page.getByText("Redondeo de precios: guardado.")).toBeVisible();
    const branch = await db.branch.findUniqueOrThrow({ where: { id: BRANCH } });
    expect(branch.priceRoundingStep.toNumber()).toBe(0.5);
  } finally {
    await db.branch.update({ where: { id: BRANCH }, data: { priceRoundingStep: 1 } });
  }
});

test("Inventario: 'Se vende como extra' con nombre propio aparece en el POS", async ({ page }) => {
  await loginAdmin(page);
  await page.goto("/inventario");
  await page.getByLabel("Buscar insumo").fill("Esencia de vainilla");
  await page.locator("#contenido").getByRole("link", { name: /^Esencia de vainilla/ }).click();
  const panel = page.getByRole("complementary", { name: "Insumo" });
  await expect(panel.getByRole("heading", { name: "Esencia de vainilla" })).toBeVisible();
  await panel.getByRole("button", { name: "Editar insumo" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Se vende como extra").check();
  await dialog.getByLabel("Nombre en el botón (opcional)").fill("Vainilla");
  await dialog.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(dialog).toBeHidden();
  const vanilla = await db.ingredient.findFirstOrThrow({ where: { name: "Esencia de vainilla" } });
  expect(vanilla.soldAsExtra).toBe(true);
  expect(vanilla.extraName).toBe("Vainilla");

  await loginPin(page, PIN.ana);
  await openProduct(page, "Latte");
  await expect(page.getByRole("dialog").getByRole("button", { name: /^Agregar Vainilla/ })).toBeVisible();
});

test("pieza única: no se puede cobrar 2 y, si ya no hay, el cobro se bloquea", async ({ page }) => {
  await loginPin(page, PIN.ana);
  await page.getByLabel("Buscar en todo el menú").fill(UNIQUE);
  const card = page.getByTestId("tarjeta-pos").filter({ hasText: UNIQUE });
  await expect(card.getByTestId("etiqueta-piezas")).toHaveText("Pieza única");
  await card.click();
  const cart = cartLines(page);
  const line = cart.filter({ hasText: UNIQUE });
  await expect(line).toBeVisible();
  await expect(page.getByRole("region", { name: "Pet Shop" }).getByTestId("linea-cuenta")).toContainText(UNIQUE);
  await expect(line.getByTestId("linea-existencias")).toHaveText("Pieza única");
  // Sin "+", y tocándola otra vez tampoco se agrega.
  await expect(line.getByRole("button", { name: `Agregar uno de ${UNIQUE} Única` })).toHaveCount(0);
  await card.click();
  await expect(page.locator('[data-toast-placement="catalogo"]').filter({ hasText: "pieza única" })).toBeVisible();
  await expect(line.getByLabel("Cantidad: 1")).toBeVisible();

  // Se vendió en otra caja: ni con permiso de faltantes se puede cobrar.
  const policy = (await db.branch.findUniqueOrThrow({ where: { id: BRANCH } })).shortagePolicy;
  await db.branch.update({ where: { id: BRANCH }, data: { shortagePolicy: "CONFIRMAR" } });
  await db.inventoryStock.updateMany({ where: { ingredientId: uniqueStockId }, data: { quantity: 0 } });
  const salesBefore = await db.sale.count();
  try {
    await page.getByRole("button", { name: "Cobrar", exact: true }).click();
    await expect(page.getByText("Las piezas de Pet Shop no se pueden vender de más")).toBeVisible();
    await page.getByRole("button", { name: "Exacto" }).click();
    await expect(page.locator('[data-shortcut="cobrar"]:visible')).toBeDisabled();
    expect(await db.sale.count()).toBe(salesBefore);
    await page.getByRole("button", { name: "Atrás" }).click();
  } finally {
    await db.inventoryStock.updateMany({ where: { ingredientId: uniqueStockId }, data: { quantity: 1 } });
    await db.branch.update({ where: { id: BRANCH }, data: { shortagePolicy: policy } });
  }
  await line.getByRole("button", { name: `Quitar ${UNIQUE} Única` }).click();
});

test("cuenta mixta: negocio en cada línea, 'Quedan N' y precio por unidad", async ({ page }) => {
  await loginPin(page, PIN.ana);
  await addProduct(page, "Latte", ["Chico", "Caliente"]);
  await page.getByLabel("Buscar en todo el menú").fill(FEW);
  const card = page.getByTestId("tarjeta-pos").filter({ hasText: FEW });
  await expect(card.getByTestId("etiqueta-piezas")).toHaveText("Quedan 3");
  await card.click();
  const cart = cartLines(page);
  const latte = cart.filter({ hasText: "Latte" });
  const bone = cart.filter({ hasText: FEW });
  const cafe = page.getByRole("region", { name: "Cafetería" });
  const pet = page.getByRole("region", { name: "Pet Shop" });
  await expect(cafe.getByTestId("linea-cuenta")).toHaveCount(1);
  await expect(cafe.getByTestId("linea-cuenta")).toContainText("Latte");
  await expect(pet.getByTestId("linea-cuenta")).toHaveCount(1);
  await expect(pet.getByTestId("linea-cuenta")).toContainText(FEW);
  await expect(bone.getByTestId("linea-existencias")).toHaveText("Quedan 3");
  const plus = bone.getByRole("button", { name: `Agregar uno de ${FEW} Única` });
  await plus.click();
  await plus.click();
  await expect(bone.getByLabel("Cantidad: 3")).toBeVisible();
  await expect(plus).toBeDisabled();
  await expect(bone.getByTestId("linea-existencias")).toHaveText("Ya no quedan más");
  await expect(card.getByTestId("tarjeta-cantidad")).toContainText("3");
  await expect(pet.getByTestId("subtotal-negocio")).toHaveText("$447.00");
  await expect(bone.getByTestId("precio-unitario")).toHaveText("$149.00 c/u");
  // "−" baja de una en una; en la última, el mismo botón quita el producto.
  await bone.getByRole("button", { name: `Quitar uno de ${FEW} Única` }).click();
  await bone.getByRole("button", { name: `Quitar uno de ${FEW} Única` }).click();
  await bone.getByRole("button", { name: `Quitar ${FEW} Única` }).click();
  await expect(bone).toHaveCount(0);
  // Con un solo negocio no hay subtotal por negocio.
  await expect(page.getByTestId("subtotal-negocio")).toHaveCount(0);
  await latte.getByRole("button", { name: /^Quitar Latte/ }).click();
});

test("chip del cliente: su tarjeta lo elige solo y muestra puntos y cupones", async ({ page }) => {
  await loginPin(page, PIN.ana);
  // El lector del QR de "Mi tarjeta" escribe el código; un enlace también sirve.
  await page.locator("#customer").fill(`https://patadeperro.club/lealtad/${cardCode}`);
  const chip = page.getByTestId("cliente-chip");
  await expect(chip).toContainText(CUSTOMER);
  // Por tarjeta ya está verificado: no pregunta "Sí, es…".
  await expect(page.getByTestId("confirmar-cliente")).toHaveCount(0);
  await expect(page.getByTestId("chip-puntos")).toContainText("120");
  await expect(page.getByTestId("chip-cupones")).toHaveText("1 cupón");
  await chip.click();
  await expect(page.getByTestId("cliente-lealtad")).toContainText("1 cupón vigente");
});
