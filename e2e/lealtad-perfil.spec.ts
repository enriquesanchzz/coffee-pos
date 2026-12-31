import { expect, test } from "@playwright/test";
import { db, loginAdmin } from "./helpers";
import { DEFAULT_BRANCH_ID as BRANCH } from "../lib/constants";

// Saldo para usar en la ficha del cliente y en su tarjeta pública, y las
// reglas del programa en Términos (#lealtad).
const RUN = Date.now() % 1000000;
const created = { customerId: "", codeIds: [] as string[] };
let cardCode = "";

test.beforeAll(async () => {
  await db.branch.update({ where: { id: BRANCH }, data: { loyaltyPointValue: 1 } });
  const customer = await db.customer.create({ data: { name: `Perfil Lealtad ${RUN}` } });
  created.customerId = customer.id;
  const card = await db.loyaltyCard.create({ data: { customerId: customer.id } });
  cardCode = card.code!;
  await db.loyaltyBalance.create({ data: { customerId: customer.id, program: "PET_SHOP", points: 120, available: 85 } });
  await db.loyaltyWalletEntry.createMany({
    data: [
      { customerId: customer.id, program: "PET_SHOP", points: 100, reason: "RECALCULO" },
      { customerId: customer.id, program: "PET_SHOP", points: -15, amount: -15, reason: "AJUSTE" },
    ],
  });
  const soon = new Date(Date.now() + 10 * 86_400_000);
  const available = await db.discountCode.create({
    data: { code: `NIVEL-P${RUN}`, type: "MONTO_FIJO", value: 30, customerId: customer.id, expiresAt: soon },
  });
  const used = await db.discountCode.create({
    data: { code: `BIENVENIDA-P${RUN}`, type: "MONTO_FIJO", value: 20, customerId: customer.id, usedAt: new Date() },
  });
  created.codeIds.push(available.id, used.id);
});

test.afterAll(async () => {
  await db.loyaltyWalletEntry.deleteMany({ where: { customerId: created.customerId } });
  await db.loyaltyBalance.deleteMany({ where: { customerId: created.customerId } });
  await db.loyaltyCard.deleteMany({ where: { customerId: created.customerId } });
  await db.discountCode.deleteMany({ where: { id: { in: created.codeIds } } });
  await db.customer.deleteMany({ where: { id: created.customerId } });
});

test("ficha del cliente: saldo, recompensas disponibles, cupones anteriores y movimientos del saldo", async ({ page }) => {
  await loginAdmin(page);
  await page.goto(`/clientes/${created.customerId}`);
  const saldo = page.getByTestId("saldo-cliente");
  await expect(saldo).toContainText("$85.00");
  await expect(saldo).toContainText("85 pts");

  const rewards = page.getByTestId("recompensas-cliente");
  await expect(rewards).toContainText(`NIVEL-P${RUN}`);
  await expect(rewards).toContainText("vence");
  await expect(rewards).not.toContainText(`BIENVENIDA-P${RUN}`);

  await page.getByText("Cupones anteriores").click();
  await expect(page.getByText(`BIENVENIDA-P${RUN}`)).toBeVisible();
  await expect(page.getByText(/usado \d/)).toBeVisible();

  await page.getByText("Movimientos del saldo").click();
  await expect(page.getByText("Saldo inicial")).toBeVisible();
  await expect(page.getByText("-15", { exact: true })).toBeVisible();
});

test("tarjeta pública: saldo para usar y enlace a las reglas", async ({ page }) => {
  await page.goto(`/lealtad/${cardCode}`);
  const saldo = page.getByTestId("saldo-tarjeta");
  await expect(saldo).toContainText("$85");
  await expect(saldo).toContainText("85 puntos");
  await expect(page.getByTestId("cupon-tarjeta")).toContainText("$30De descuento");
  await page.getByRole("link", { name: "Reglas del programa" }).click();
  await expect(page).toHaveURL(/\/terminos#lealtad$/);
  await expect(page.getByRole("heading", { name: "Programa de lealtad" })).toBeVisible();
});

test("términos: reglas del programa con los valores de la configuración", async ({ page }) => {
  await page.goto("/terminos#lealtad");
  // El enlace abre su sección; las demás siguen plegadas.
  await expect(page.locator("#lealtad")).toHaveAttribute("open", "");
  await expect(page.locator("article details[open]")).toHaveCount(1);
  await expect(page.getByRole("heading", { name: "Programa de lealtad" })).toBeVisible();
  await expect(page.getByText("Cada punto vale $1.00")).toBeVisible();
  await expect(page.getByText(/usas puntos o un cupón, no los dos/)).toBeVisible();
  await expect(page.getByText(/no se cambian por efectivo/)).toBeVisible();
  await expect(page.getByText("Última actualización: 30 de diciembre de 2026.")).toBeVisible();
});
