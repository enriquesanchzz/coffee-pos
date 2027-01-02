import { expect, test, type Browser, type Page } from "@playwright/test";
import { db, loginAdmin, orderFromProduct, chooseDelivery } from "./helpers";
import { PUBLIC_PORT } from "../playwright.config";

// Cuenta del cliente en la tienda (teléfono + contraseña): link de caja,
// primera contraseña desde la tarjeta, entrar/salir, favoritos en la cuenta
// y cambio de contraseña que cierra las otras sesiones.
const PUBLIC = `http://127.0.0.1:${PUBLIC_PORT}`;
const STAMP = String(Date.now() % 100000000).padStart(8, "0");
const CAJA = { name: `Caja Cuenta ${STAMP}`, phone: `35${STAMP}` };
const TARJETA = { name: `Tarjeta Cuenta ${STAMP}`, phone: `36${STAMP}` };
const PRODUCT = `Favorito Cuenta ${STAMP}`;
const PASSWORD = "perrito-feliz-1";

let cajaId = "";
let cardCode = "";
let productId = "";

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  const caja = await db.customer.create({ data: { ...CAJA, loyaltyCard: { create: {} } } });
  cajaId = caja.id;
  const tarjeta = await db.customer.create({ data: { ...TARJETA, loyaltyCard: { create: {} } }, include: { loyaltyCard: true } });
  cardCode = tarjeta.loyaltyCard!.code!;

  const category = await db.productCategory.create({ data: { name: `Cuenta E2E ${STAMP}`, businessUnit: "PET_SHOP" } });
  const stockCategory = await db.ingredientCategory.upsert({ where: { name: "Pet Shop" }, update: {}, create: { name: "Pet Shop" } });
  const product = await db.product.create({
    data: {
      name: PRODUCT,
      categoryId: category.id,
      type: "REVENTA_DIRECTA",
      isPerishable: false,
      variants: { create: [{ name: "Única", price: 99 }] },
      branchProducts: { create: { branchId: "branch-principal" } },
    },
    include: { variants: true },
  });
  productId = product.id;
  const item = await db.ingredient.create({
    data: { name: `${PRODUCT} — Única`, categoryId: stockCategory.id, kind: "ATOMICO", baseUnit: "PIEZA", purchaseUnit: "PIEZA" },
  });
  await db.productVariant.update({ where: { id: product.variants[0].id }, data: { stockItemId: item.id } });
  await db.inventoryStock.create({ data: { ingredientId: item.id, stockLocationId: "stock-branch-principal", quantity: 3 } });
  await db.branch.updateMany({ data: { onlineStoreEnabled: true } });
});

test.afterAll(async () => {
  await db.product.updateMany({ where: { id: productId }, data: { isActive: false } });
  await db.branch.updateMany({ data: { onlineStoreEnabled: false } });
});

async function signIn(page: Page, phone: string, password: string) {
  await page.goto(`${PUBLIC}/cuenta/entrar`);
  await page.getByLabel("Tu WhatsApp").fill(phone);
  await page.getByLabel("Contraseña", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
}

async function freshPage(browser: Browser) {
  const context = await browser.newContext();
  return context.newPage();
}

test("cliente de caja: link de un solo uso para crear su contraseña", async ({ page, browser }) => {
  // Sin contraseña no entra (y el mensaje no dice si el teléfono existe).
  const visitor = await freshPage(browser);
  await signIn(visitor, CAJA.phone, PASSWORD);
  await expect(visitor.locator("main").getByRole("alert")).toContainText("Teléfono o contraseña incorrectos.");

  await loginAdmin(page);
  await page.goto(`/clientes/${cajaId}`);
  await page.getByText("Cuenta y contacto", { exact: true }).click();
  await expect(page.getByText("sin contraseña")).toBeVisible();
  await page.getByRole("button", { name: "Link para crear contraseña" }).click();
  const whatsapp = page.getByRole("link", { name: "Enviar link por WhatsApp" });
  const text = new URL((await whatsapp.getAttribute("href"))!).searchParams.get("text")!;
  const link = new URL(text.match(/https?:\/\/\S+/)![0]);
  const path = `${link.pathname}${link.search}`;
  expect(path).toMatch(/^\/cuenta\/contrasena\?link=[A-Za-z0-9_-]{20,}$/);
  // En la base solo queda el hash.
  const saved = await db.customerPasswordLink.findFirstOrThrow({ where: { customerId: cajaId } });
  expect(path).not.toContain(saved.tokenHash);

  await visitor.goto(`${PUBLIC}${path}`);
  await expect(visitor.getByText(`Hola, ${CAJA.name.split(" ")[0]}`)).toBeVisible();
  await visitor.getByLabel("Nueva contraseña").fill(PASSWORD);
  await visitor.getByLabel("Repite la contraseña").fill("otra-cosa-123");
  await visitor.getByRole("button", { name: "Guardar contraseña" }).click();
  await expect(visitor.locator("#confirm-password-error")).toHaveText("Las contraseñas no coinciden.");
  await visitor.getByLabel("Repite la contraseña").fill(PASSWORD);
  await visitor.getByRole("button", { name: "Guardar contraseña" }).click();
  await visitor.waitForURL(/\/cuenta\?lista=1$/);
  await expect(visitor.getByText("Listo, guardamos tu contraseña.")).toBeVisible();
  await expect(visitor.getByRole("heading", { name: `Hola, ${CAJA.name.split(" ")[0]}` })).toBeVisible();

  // Ya no sirve otra vez.
  const again = await freshPage(browser);
  await again.goto(`${PUBLIC}${path}`);
  await expect(again.getByText("Este link ya no sirve")).toBeVisible();

  // Caja ve que ya tiene cuenta.
  await page.reload();
  await page.getByText("Cuenta y contacto", { exact: true }).click();
  await expect(page.getByText(/con contraseña desde/)).toBeVisible();
});

test("primera contraseña desde la tarjeta, solo si aún no tiene", async ({ browser }) => {
  const page = await freshPage(browser);
  await page.goto(`${PUBLIC}/lealtad/${cardCode}`);
  await page.getByRole("link", { name: "Crear mi contraseña" }).click();
  await page.getByLabel("Nueva contraseña").fill(PASSWORD);
  await page.getByLabel("Repite la contraseña").fill(PASSWORD);
  await page.getByRole("button", { name: "Guardar contraseña" }).click();
  await page.waitForURL(/\/cuenta\?lista=1$/);
  await page.getByRole("link", { name: /Mi tarjeta de lealtad/ }).click();
  await page.waitForURL(/\/lealtad\//);
  await expect(page.getByRole("heading", { name: TARJETA.name.split(" ")[0], exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Crear mi contraseña" })).toHaveCount(0);

  // Con contraseña ya no se puede cambiar desde la tarjeta.
  const res = await page.request.post(`${PUBLIC}/api/cuenta/contrasena`, { data: { tarjeta: cardCode, password: "intruso-123456" } });
  expect(res.status()).toBe(400);
  expect((await res.json()).error).toContain("ya tiene contraseña");
});

test("favoritos en la cuenta: aparecen en otro celular; salir los borra de este", async ({ browser }) => {
  const phone1 = await freshPage(browser);
  await signIn(phone1, TARJETA.phone, PASSWORD);
  await phone1.waitForURL(/\/cuenta$/);
  await phone1.goto(`${PUBLIC}/tienda/producto/${productId}`);
  await phone1.getByRole("button", { name: `Guardar ${PRODUCT} en favoritos` }).click();
  await expect
    .poll(async () => (await db.customerFavorite.findMany({ where: { customer: { phone: TARJETA.phone } } })).map((f) => f.productId))
    .toEqual([productId]);

  const phone2 = await freshPage(browser);
  await signIn(phone2, TARJETA.phone, PASSWORD);
  await phone2.waitForURL(/\/cuenta$/);
  await expect(phone2.getByRole("link", { name: /Mis favoritos/ })).toContainText("1 producto");
  await phone2.goto(`${PUBLIC}/tienda?favoritos=1`);
  await expect(phone2.getByRole("button", { name: "Favoritos (1)", exact: true })).toBeVisible();
  await expect(phone2.getByTestId("tarjeta-producto")).toHaveCount(1);

  await phone2.goto(`${PUBLIC}/cuenta`);
  await phone2.getByRole("button", { name: "Cerrar sesión" }).click();
  await phone2.waitForURL(/\/cuenta\/entrar$/);
  await phone2.goto(`${PUBLIC}/tienda`);
  await expect(phone2.getByRole("button", { name: "Favoritos", exact: true })).toBeVisible();
  // Sin sesión, /cuenta manda a entrar.
  await phone2.goto(`${PUBLIC}/cuenta`);
  await expect(phone2).toHaveURL(/\/cuenta\/entrar$/);
});

test("cambiar la contraseña cierra la sesión en los demás celulares", async ({ browser }) => {
  const a = await freshPage(browser);
  const b = await freshPage(browser);
  await signIn(a, CAJA.phone, PASSWORD);
  await a.waitForURL(/\/cuenta$/);
  await signIn(b, CAJA.phone, PASSWORD);
  await b.waitForURL(/\/cuenta$/);

  await a.getByLabel("Contraseña actual").fill("no-es-esta-123");
  await a.getByLabel("Nueva contraseña").fill("nueva-clave-456");
  await a.getByRole("button", { name: "Cambiar contraseña" }).click();
  await expect(a.locator("main").getByRole("alert")).toContainText("Tu contraseña actual no coincide.");
  await a.getByLabel("Contraseña actual").fill(PASSWORD);
  await a.getByRole("button", { name: "Cambiar contraseña" }).click();
  await expect(a.getByText("Listo, cambiamos tu contraseña.")).toBeVisible();

  await a.reload();
  await expect(a).toHaveURL(/\/cuenta$/);
  await b.reload();
  await expect(b).toHaveURL(/\/cuenta\/entrar$/);
  await signIn(b, CAJA.phone, "nueva-clave-456");
  await b.waitForURL(/\/cuenta$/);
});

test("el carrito ya trae nombre y teléfono de la cuenta", async ({ browser }) => {
  const page = await freshPage(browser);
  await signIn(page, CAJA.phone, "nueva-clave-456");
  await page.waitForURL(/\/cuenta$/);
  await page.goto(`${PUBLIC}/tienda/producto/${productId}`);
  await orderFromProduct(page);
  const pickup = page.getByRole("button", { name: /Recoger en tienda/ });
  if (await pickup.count()) await chooseDelivery(page, /Recoger en tienda/);
  await expect(page.getByLabel("Tu nombre")).toHaveValue(CAJA.name);
  await expect(page.getByLabel("Tu WhatsApp")).toHaveValue(CAJA.phone);
});

test("puerta pública: rutas de la cuenta sí, sin ajustes privados", async ({ request }) => {
  const branch = await db.branch.findFirstOrThrow();
  const before = { wifiPassword: branch.wifiPassword, rfc: branch.rfc };
  await db.branch.update({ where: { id: branch.id }, data: { wifiPassword: "WIFI-SECRETO-E2E", rfc: "XEXX010101000" } });
  try {
    for (const path of ["/cuenta/entrar", "/cuenta/contrasena?link=nada"]) {
      const res = await request.get(`${PUBLIC}${path}`);
      expect(res.status(), path).toBe(200);
      const html = await res.text();
      expect(html, path).not.toContain("WIFI-SECRETO-E2E");
      expect(html, path).not.toContain("XEXX010101000");
    }
    expect((await request.get(`${PUBLIC}/api/cuenta/favoritos`)).status()).toBe(401);
    // Solo JSON y nunca una Server Action.
    expect((await request.post(`${PUBLIC}/api/cuenta/entrar`, { form: { phone: "1" } })).status()).toBe(404);
    expect((await request.get(`${PUBLIC}/cuenta/otra`)).status()).toBe(404);
  } finally {
    await db.branch.update({ where: { id: branch.id }, data: before });
  }
});
