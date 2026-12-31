import { expect, test, type Page } from "@playwright/test";
import { db, loginAdmin } from "./helpers";
import { PUBLIC_PORT } from "../playwright.config";
import { customerSubject, issueDueBirthdayCoupons, petSubject } from "../lib/birthdays";

// Negocios visibles para los clientes (Configuración → Sitio web): con la
// Cafetería oculta, la tarjeta, el registro y "Cómo funciona" no muestran
// sus puntos, reglas, niveles ni cupones, y el cupón de cumpleaños del
// cliente (de Cafetería) se da en Pet Shop. En celular (390 × 844).
const PUBLIC = `http://127.0.0.1:${PUBLIC_PORT}`;
const BRANCH = "branch-principal";
const RUN = String(Date.now() % 100000000).padStart(8, "0");
const TAG = `Visibles ${RUN}`;
const day = (key: string) => new Date(`${key}T00:00:00.000Z`);

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
test.describe.configure({ mode: "serial" });

let original: Record<string, unknown> = {};
let cardCode = "";

test.beforeAll(async () => {
  const b = await db.branch.findUniqueOrThrow({ where: { id: BRANCH } });
  original = {
    loyaltyMode: b.loyaltyMode,
    publicBusinessUnits: b.publicBusinessUnits,
    webSignupEnabled: b.webSignupEnabled,
    birthdayCustomerPercent: b.birthdayCustomerPercent,
    birthdayPetPercent: b.birthdayPetPercent,
    birthdayCouponValidDays: b.birthdayCouponValidDays,
    birthdayLeadDays: b.birthdayLeadDays,
  };
  await db.branch.update({
    where: { id: BRANCH },
    data: { loyaltyMode: "SEPARADO", publicBusinessUnits: ["PET_SHOP"], webSignupEnabled: true },
  });
  const customer = await db.customer.create({
    data: { name: `Ana ${TAG}`, phone: `38${RUN}`, loyaltyCard: { create: {} } },
    include: { loyaltyCard: true },
  });
  cardCode = customer.loyaltyCard!.code!;
  await db.loyaltyBalance.createMany({
    data: [
      { customerId: customer.id, program: "CAFE", points: 120, lifetimePoints: 120 },
      { customerId: customer.id, program: "PET_SHOP", points: 45, lifetimePoints: 45 },
    ],
  });
  await db.discountCode.createMany({
    data: [
      { code: `CAFE-${RUN}`, type: "PORCENTAJE", value: 10, customerId: customer.id, businessUnit: "CAFE" },
      { code: `PET-${RUN}`, type: "PORCENTAJE", value: 15, customerId: customer.id, businessUnit: "PET_SHOP" },
      { code: `TODO-${RUN}`, type: "PORCENTAJE", value: 5, customerId: customer.id },
    ],
  });
});

test.afterAll(async () => {
  await db.branch.update({ where: { id: BRANCH }, data: original as never });
  const ids = (await db.customer.findMany({ where: { name: { contains: TAG } }, select: { id: true } })).map((c) => c.id);
  await db.birthdayGrant.deleteMany({ where: { customerId: { in: ids } } });
  await db.discountCode.deleteMany({ where: { customerId: { in: ids } } });
  await db.loyaltyBalance.deleteMany({ where: { customerId: { in: ids } } });
  await db.pet.deleteMany({ where: { customerId: { in: ids } } });
  await db.loyaltyCard.deleteMany({ where: { customerId: { in: ids } } });
  await db.customer.deleteMany({ where: { id: { in: ids } } });
});

const mainText = (page: Page) => page.locator("main").innerText();

test("Cafetería oculta: la tarjeta solo muestra Pet Shop (puntos, cupones y cómo funciona)", async ({ page }) => {
  await page.goto(`${PUBLIC}/lealtad/${cardCode}`);
  const points = page.getByRole("region", { name: "Tus puntos" });
  await expect(points).toContainText("Tus puntos");
  await expect(points).toContainText("45");
  await expect(points).not.toContainText("120");
  await expect(page.getByText(`PET-${RUN}`)).toBeVisible();
  await expect(page.getByText(`TODO-${RUN}`)).toBeVisible();
  await expect(page.getByText(`CAFE-${RUN}`)).toHaveCount(0);
  const text = await mainText(page);
  expect(text).not.toMatch(/cafeter/i);
  expect(text).not.toContain("Cada negocio lleva sus propios puntos");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test("Cafetería oculta: el registro no la menciona", async ({ page }) => {
  await page.goto(`${PUBLIC}/registro`);
  await expect(page.getByRole("heading", { name: "Compra y desbloquea premios" })).toBeVisible();
  expect(await mainText(page)).not.toMatch(/cafeter/i);
});

test("los dos visibles: vuelve a salir la Cafetería con sus puntos y cupón", async ({ page }) => {
  await db.branch.update({ where: { id: BRANCH }, data: { publicBusinessUnits: ["CAFE", "PET_SHOP"] } });
  await page.goto(`${PUBLIC}/lealtad/${cardCode}`);
  const points = page.getByRole("region", { name: "Tus puntos" });
  await expect(points).toContainText("Cafetería");
  await expect(points).toContainText("120");
  await expect(page.getByText(`CAFE-${RUN}`)).toBeVisible();
  // La tienda solo vende Pet Shop: ese cupón no lleva "Usar".
  await expect(page.getByTestId("cupon-tarjeta").filter({ hasText: `CAFE-${RUN}` }).getByRole("link")).toHaveCount(0);
  await expect(page.getByText("Cada negocio lleva sus propios puntos")).toBeVisible();
  await db.branch.update({ where: { id: BRANCH }, data: { publicBusinessUnits: ["PET_SHOP"] } });
});

test("cumpleaños con la Cafetería oculta: el del cliente se da en Pet Shop", async () => {
  await db.branch.update({
    where: { id: BRANCH },
    data: { birthdayCustomerPercent: 10, birthdayPetPercent: 15, birthdayCouponValidDays: 7, birthdayLeadDays: 30 },
  });
  const NOW = new Date("2026-06-15T18:00:00Z");
  const owner = await db.customer.create({ data: { name: `Cumple ${TAG}`, birthDate: day("1990-06-15"), loyaltyCard: { create: {} } } });
  const pet = await db.pet.create({ data: { customerId: owner.id, name: `Rocky ${RUN}`, birthDate: day("2020-06-15") } });
  await issueDueBirthdayCoupons(NOW);
  const grant = (subjectKey: string) =>
    db.birthdayGrant.findUnique({ where: { subjectKey_year: { subjectKey, year: 2026 } }, include: { discountCode: true } });
  expect((await grant(customerSubject(owner.id)))?.discountCode?.businessUnit).toBe("PET_SHOP");
  expect((await grant(petSubject(pet.id)))?.discountCode?.businessUnit).toBe("PET_SHOP");
});

test("Configuración → Sitio web: apagar la Cafetería y no dejar ninguno", async ({ page }) => {
  await db.branch.update({ where: { id: BRANCH }, data: { publicBusinessUnits: ["CAFE", "PET_SHOP"] } });
  await page.setViewportSize({ width: 1280, height: 900 });
  await loginAdmin(page);
  await page.goto("/configuracion/sitio-web");
  const group = page.getByRole("group", { name: "Negocios visibles para los clientes" });
  // El "Guardar" de esta tarjeta: hay varias, y mientras guarda dice
  // "Guardando...", así que buscar el primer "Guardar" tocaba el de otra.
  const save = group.locator("xpath=following::button[starts-with(normalize-space(), 'Guarda')][1]");
  await group.getByRole("checkbox", { name: "Cafetería" }).uncheck();
  await save.click();
  await expect
    .poll(async () => (await db.branch.findUniqueOrThrow({ where: { id: BRANCH } })).publicBusinessUnits)
    .toEqual(["PET_SHOP"]);
  await expect(save).toHaveText("Guardar");

  await group.getByRole("checkbox", { name: "Pet Shop" }).uncheck();
  await expect(group.getByText("Deja al menos un negocio visible.")).toBeVisible();
  await save.click();
  await expect(page.getByText("Deja al menos un negocio visible para los clientes.")).toBeVisible();
  expect((await db.branch.findUniqueOrThrow({ where: { id: BRANCH } })).publicBusinessUnits).toEqual(["PET_SHOP"]);
});
