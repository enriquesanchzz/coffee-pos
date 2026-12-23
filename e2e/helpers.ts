import { expect, type Locator, type Page } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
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

// Busca un producto en el POS, lo abre y lo agrega con las opciones dadas
// (nombres de botón exactos del diálogo, ej. ["Grande", "Frío"]).
export async function addProduct(page: Page, name: string, options: string[] = []) {
  const search = page.getByLabel("Buscar en todo el menú");
  await search.fill(name);
  // Lo agregado desde el diálogo también avisa "… agregado.": se marcan los
  // avisos que ya estaban para no confundirlos con el de este toque.
  await page.locator('[data-toast-placement="catalogo"]').evaluateAll((els) => els.forEach((el) => el.setAttribute("data-e2e-seen", "")));
  await page.locator(".aspect-square:visible").filter({ hasText: name }).first().click();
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
  await dialog.getByRole("button", { name: "Agregar al carrito" }).click();
  await expect(dialog).toBeHidden();
  await search.fill("");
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

// Deja una sola zona de envío activa (la principal, con este nombre y costo)
// y devuelve cómo dejar las zonas como estaban.
export async function onlyDeliveryZone(name: string, fee: number) {
  const before = await db.deliveryZone.findMany();
  const main = before.find((z) => z.id === "zona-envio-principal");
  if (!main) throw new Error("Falta la zona principal (migración 20261225100000_zonas_envio).");
  await db.deliveryZone.updateMany({ where: { id: { not: main.id } }, data: { isActive: false } });
  await db.deliveryZone.update({ where: { id: main.id }, data: { name, fee, isActive: true, area: null } });
  await db.productVariant.update({ where: { id: main.variantId }, data: { name, price: fee, isActive: true } });
  return async () => {
    for (const z of before) {
      await db.deliveryZone.update({ where: { id: z.id }, data: { name: z.name, fee: z.fee, isActive: z.isActive, area: z.area } });
      await db.productVariant.update({ where: { id: z.variantId }, data: { name: z.name, price: z.fee, isActive: z.isActive } });
    }
  };
}
