import { expect, type Locator, type Page } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { randomBytes, scryptSync } from "node:crypto";
import { deflateSync } from "node:zlib";
import { E2E_DATABASE_URL } from "../playwright.config";

// Cliente de Prisma contra la base de prueba — para verificar efectos
// reales (inventario, ventas) además de lo que muestra la UI.
export const db = new PrismaClient({ datasources: { db: { url: E2E_DATABASE_URL } } });

export const PIN = { ana: "1234", luis: "5678" };

export async function loginPin(page: Page, pin: string) {
  // Con una sesión activa "/" redirige al POS sin pedir PIN: se sale antes.
  await page.context().clearCookies();
  await page.goto("/");
  await page.fill("#pin", pin);
  await page.click("button[type=submit]");
  await page.waitForURL("**/pos");
}

export async function loginAdmin(page: Page, email = "ana@nomada.cafe", password = "admin1234") {
  await page.goto("/administracion/login");
  await page.fill("input[name=email]", email);
  await page.fill("input[name=password]", password);
  await page.click("button[type=submit]");
  await page.waitForURL("**/administracion");
}

// Abre "Más" en la barra de módulos y devuelve su panel.
// Solo en celular: desde 768 px "Más" es un enlace a administración.
export async function openMore(page: Page) {
  await page.getByRole("navigation", { name: "Módulos" }).getByRole("button", { name: "Más", exact: true }).click();
  const more = page.getByRole("dialog", { name: "Más" });
  await expect(more).toBeVisible();
  return more;
}

// Abre un pedido de la lista de Pedidos en línea y devuelve su panel.
export async function openOrder(page: Page, folio: string) {
  const panel = page.getByRole("complementary", { name: "Pedido", exact: true }).filter({ hasText: folio });
  await page.getByTestId("pedidos").getByRole("button").filter({ hasText: folio }).click();
  await expect(panel).toBeVisible();
  return panel;
}

// Lo mismo en Apartados.
export async function openLayaway(page: Page, folio: string) {
  const panel = page.getByRole("complementary", { name: "Apartado", exact: true }).filter({ hasText: folio });
  await page.getByTestId(`apartado-${folio}`).getByRole("button").click();
  await expect(panel).toBeVisible();
  return panel;
}

// Pasos 1 y 2 de la página de registro (portada antes de abrir y
// /registro). Al terminar, la cuenta ya existe y sigue el paso de la mascota.
export async function fillSignup(page: Page, { name, phone, password }: { name: string; phone: string; password: string }) {
  await page.getByLabel("¿Cómo te llamas?").fill(name);
  await page.getByRole("button", { name: "Quiero mi tarjeta" }).click();
  await page.getByLabel("Tu WhatsApp").fill(phone);
  await page.getByLabel("Crea una contraseña").fill(password);
  await page.getByLabel(/Acepto el/).check();
}

// Busca un producto en el POS, lo abre y lo agrega con las opciones dadas
// (nombres de botón exactos del diálogo, ej. ["Grande", "Frío"]).
export async function addProduct(page: Page, name: string, options: string[] = []) {
  const search = page.getByLabel("Buscar en todo el menú");
  await search.fill(name);
  // Lo agregado desde el diálogo también avisa "… agregado.": se marcan los
  // avisos que ya estaban para no confundirlos con el de este toque.
  await page.locator('[data-toast-placement="catalogo"]').evaluateAll((els) => els.forEach((el) => el.setAttribute("data-e2e-seen", "")));
  await page.getByTestId("tarjeta-pos").filter({ hasText: name }).first().click();
  const dialog = page.getByRole("dialog");
  // Productos de tienda de una sola presentación se agregan con un toque,
  // sin diálogo (lib/pos-quick.ts): basta con su aviso.
  const quickToast = page.locator('[data-toast-placement="catalogo"]:not([data-e2e-seen])').filter({ hasText: "agregado" });
  await expect(dialog.or(quickToast).first()).toBeVisible();
  if (options.length === 0 && (await quickToast.count()) > 0 && !(await dialog.isVisible())) {
    await search.fill("");
    return;
  }
  for (const option of options) {
    await dialog.getByRole("button", { name: option, exact: true }).click();
  }
  await dialog.getByRole("button", { name: /^Agregar \$/ }).click();
  await expect(dialog).toBeHidden();
  await search.fill("");
}

// "¿Es Mariana?": el cliente dicta su celular y se escribe (customer-confirm.tsx).
export async function confirmPhone(box: Locator, phone: string) {
  await box.getByRole("button", { name: "Celular", exact: true }).click();
  await box.getByRole("textbox", { name: /^Celular de / }).fill(phone);
}

// Cobra la cuenta actual en efectivo con el monto exacto.
export async function payExactCash(page: Page) {
  await page.getByRole("button", { name: "Cobrar" }).click();
  await page.getByRole("button", { name: "Exacto" }).click();
  await page.getByRole("button", { name: /^(Cobrar \$|Faltan \$|Calculando…|Cobrando…)/ }).click();
  await expectSaleRegistered(page);
}

// El resultado (venta cobrada / pedido en espera) se muestra en la columna de
// la cuenta (ReceiptPanel), no en un popup; se valida y se cierra para
// volver a una venta nueva.
export async function expectSaleRegistered(page: Page, text = "Venta registrada") {
  const receipt = page.locator("[data-receipt]").filter({ hasText: text });
  await expect(receipt).toBeVisible();
  await receipt.getByRole("button", { name: /^(Nueva venta|Listo)$/ }).click();
  await expect(receipt).toBeHidden();
}

export async function stockOf(ingredientId: string) {
  const rows = await db.inventoryStock.findMany({ where: { ingredientId } });
  return rows.reduce((sum, row) => sum + row.quantity.toNumber(), 0);
}

// Elige una opción de un <Combobox> (patrón ARIA combobox + listbox).
export async function pickOption(combobox: Locator, query: string, option: string | RegExp = query) {
  await combobox.click();
  await combobox.fill(query);
  await combobox.page().getByRole("option", { name: option }).first().click();
}

// Extra curado del POS (Inventario → "Se vende como extra"): el shot es el
// insumo "Café en grano" (dosis en shots), con botón "+Shot".
export async function ensureShotExtra() {
  const coffee = await db.ingredient.findFirstOrThrow({ where: { name: "Café en grano" } });
  await db.ingredient.update({ where: { id: coffee.id }, data: { soldAsExtra: true, extraName: "Shot" } });
  return coffee;
}

// Alta guiada de producto (components/productos/new-product-form.tsx):
// abre "Nuevo producto", elige el negocio y la categoría (y subcategoría).
export async function startNewProduct(page: Page, unit: "Pet Shop" | "Cafetería", category: string, subcategory?: string) {
  await page.goto("/productos");
  await page.getByRole("button", { name: "+ Nuevo producto" }).click();
  await page.getByRole("group", { name: "Negocio" }).getByRole("button", { name: unit, exact: true }).click();
  await page.getByRole("group", { name: "Categoría", exact: true }).getByRole("button", { name: category, exact: true }).click();
  if (subcategory) {
    await page.getByRole("group", { name: `Subcategoría de ${category}` }).getByRole("button", { name: subcategory, exact: true }).click();
  }
}

// Pedir en línea va por pasos (components/publico/store-checkout.tsx):
// entrega, tus datos y pago. Sin nada que elegir no hay paso de entrega.
export async function chooseDelivery(page: Page, ...options: (string | RegExp)[]) {
  for (const name of options) await page.getByRole("button", { name }).click();
  await continueOrder(page);
}

export async function continueOrder(page: Page) {
  await page.getByRole("button", { name: "Continuar", exact: true }).click();
}

// Deja una sola zona de envío activa (la principal, con este nombre y costo)
// y devuelve cómo dejar las zonas como estaban.
export async function onlyDeliveryZone(name: string, fee: number, freeFrom: number | null = null) {
  const before = await db.deliveryZone.findMany();
  const main = before.find((z) => z.id === "zona-envio-principal");
  if (!main) throw new Error("Falta la zona principal (migración 20261225100000_zonas_envio).");
  await db.deliveryZone.updateMany({ where: { id: { not: main.id } }, data: { isActive: false } });
  await db.deliveryZone.update({ where: { id: main.id }, data: { name, fee, freeFrom, isActive: true, area: null } });
  await db.productVariant.update({ where: { id: main.variantId }, data: { name, price: fee, isActive: true } });
  return async () => {
    for (const z of before) {
      await db.deliveryZone.update({
        where: { id: z.id },
        data: { name: z.name, fee: z.fee, freeFrom: z.freeFrom, isActive: z.isActive, area: z.area },
      });
      await db.productVariant.update({ where: { id: z.variantId }, data: { name: z.name, price: z.fee, isActive: z.isActive } });
    }
  };
}

// Contraseña de la cuenta de la tienda, en el formato de lib/password.ts (que
// es solo del servidor).
export function hashPassword(plain: string) {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${scryptSync(plain, salt, 64).toString("hex")}`;
}

// PNG de 2×2 de un color (suficiente para /api/uploads).
export function png(r: number, g: number, b: number) {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf: Buffer) => {
    let c = 0xffffffff;
    for (const byte of buf) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc(body));
    return Buffer.concat([len, body, sum]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(2, 0);
  ihdr.writeUInt32BE(2, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const row = Buffer.from([0, r, g, b, r, g, b]);
  const raw = Buffer.concat([row, row]);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// La foto es obligatoria al dar de alta un producto: sube una de prueba
// en el paso "Producto" y espera su miniatura.
export async function addTestPhoto(page: Page, selector = "#product-photos") {
  await page.locator(selector).setInputFiles([{ name: "foto.png", mimeType: "image/png", buffer: png(120, 90, 60) }]);
  await expect(page.getByRole("img", { name: "Foto principal" }).first()).toBeVisible();
}

// --- Tienda en línea ---
// Ficha del producto: "Lo quiero" lo agrega y abre "Agregado" (celular) o el
// cajón "Tu carrito" (computadora).
export async function addFromProduct(page: Page) {
  await page.getByRole("button", { name: /^Lo quiero/ }).click();
  const panel = page.getByRole("dialog", { name: /^(Agregado a tu carrito|Tu carrito)$/ });
  await expect(panel).toBeVisible();
  return panel;
}

// De la ficha a los datos del pedido.
export async function orderFromProduct(page: Page) {
  const panel = await addFromProduct(page);
  await panel.getByRole("link", { name: /^Pedir/ }).click();
  await expect(page.getByTestId("pasos-pedido")).toBeVisible();
}

// Sección plegada de la ficha ("¿Le queda?", "Entrega y pago").
export async function openFold(page: Page, title: string) {
  await page.locator("summary").filter({ hasText: title }).click();
}
