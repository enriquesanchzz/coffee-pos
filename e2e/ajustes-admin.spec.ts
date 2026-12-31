import { expect, test } from "@playwright/test";
import { addProduct, db, loginAdmin, loginPin, openMore, payExactCash, PIN } from "./helpers";

// Ajustes de Administración y POS (dic 2026): Administración + Configuración
// en un menú, Clientes con Mascotas, Empleados por tipo, variantes en tabla y
// el PIN por venta como popup.
test.describe.serial("Ajustes de administración", () => {
  test("Administración y Configuración son un solo menú con submenú", async ({ page }) => {
    await loginAdmin(page);
    await page.goto("/administracion");
    await expect((await openMore(page)).getByRole("link", { name: /Configuración/ })).toHaveCount(0);
    await page.keyboard.press("Escape");
    const nav = page.getByRole("navigation", { name: "Secciones de Administración" });
    await expect(nav.getByRole("link", { name: "Resumen" })).toHaveAttribute("aria-current", "page");
    await nav.getByRole("link", { name: "Cobro" }).click();
    await page.waitForURL("**/configuracion/cobro");
    await expect((await openMore(page)).getByRole("link", { name: "Administración" })).toHaveAttribute("aria-current", "page");
  });

  test("Clientes lista todas las mascotas y se buscan sin acentos", async ({ page }) => {
    const suffix = Date.now() % 1_000_000;
    const customer = await db.customer.create({
      data: { name: `Dueña Mascotas ${suffix}`, pets: { create: { name: `Firulais ${suffix}`, allergies: ["lácteos"] } } },
    });
    try {
      await loginAdmin(page);
      await page.goto("/clientes");
      await page.getByRole("navigation", { name: "Secciones de Clientes" }).getByRole("link", { name: "Mascotas" }).click();
      await page.getByLabel("Buscar mascotas").fill(`lacteos`);
      await page.getByRole("button", { name: "Buscar" }).click();
      await expect(page.getByText(`Firulais ${suffix}`)).toBeVisible();
      await page.getByText(`Firulais ${suffix}`).click();
      await page.waitForURL(`**/clientes/${customer.id}`);
    } finally {
      await db.customer.delete({ where: { id: customer.id } });
    }
  });

  test("Empleados se ven por tipo", async ({ page }) => {
    await loginAdmin(page);
    await page.goto("/empleados");
    const nav = page.getByRole("navigation", { name: "Tipos de empleado" });
    await expect(nav.getByRole("link", { name: /^Administradores/ })).toHaveAttribute("aria-current", "page");
    const list = page.locator("#contenido");
    await expect(list.getByRole("link", { name: /^Ana\b/ })).toBeVisible();
    await expect(list.getByRole("link", { name: /^Luis\b/ })).toHaveCount(0);
    await nav.getByRole("link", { name: /^Baristas/ }).click();
    await expect(list.getByRole("link", { name: /^Luis\b/ })).toBeVisible();
    await expect(list.getByRole("link", { name: /^Ana\b/ })).toHaveCount(0);
  });

  test("las variantes de un producto se ven juntas y su precio se cambia ahí", async ({ page }) => {
    const variant = await db.productVariant.findFirstOrThrow({
      where: { product: { name: "Latte" }, name: "Chico", temperature: "CALIENTE" },
      include: { product: { include: { category: true } } },
    });
    const original = variant.price;
    try {
      await loginAdmin(page);
      await page.goto("/productos");
      await page.getByLabel("Buscar producto").fill("Latte");
      await page.getByText("Latte", { exact: true }).first().click();
      const price = page.getByLabel("Precio de Chico").first();
      await expect(page.getByLabel(/^Precio de /)).toHaveCount(await db.productVariant.count({ where: { productId: variant.productId } }));
      await price.fill("44.5");
      await page.getByRole("button", { name: "Guardar cambios" }).click();
      await expect(page.getByText("Variante actualizada.")).toBeVisible();
      await expect.poll(async () => (await db.productVariant.findUniqueOrThrow({ where: { id: variant.id } })).price.toNumber()).toBe(44.5);
      await page.getByRole("button", { name: "Abrir Chico" }).first().click();
      await expect(page.getByRole("button", { name: "Latte" })).toBeVisible();
    } finally {
      await db.productVariant.update({ where: { id: variant.id }, data: { price: original } });
    }
  });

  test("el PIN por venta es un popup: un PIN equivocado no saca del POS", async ({ page }) => {
    await db.branch.updateMany({ data: { requirePinPerSale: true } });
    try {
      await loginPin(page, PIN.ana);
      await addProduct(page, "Latte", ["Chico", "Caliente"]);
      await payExactCash(page);
      await page.keyboard.press("Escape");
      const popup = page.getByRole("dialog", { name: "¿Quién atiende esta venta?" });
      await expect(popup).toBeVisible();
      await page.fill("#pin", "0000");
      await page.press("#pin", "Enter");
      await expect(popup.getByText("PIN o tarjeta no reconocidos")).toBeVisible();
      expect(new URL(page.url()).pathname).toBe("/pos");
      await page.fill("#pin", PIN.luis);
      await page.press("#pin", "Enter");
      await expect(popup).toBeHidden();
      await expect(page.getByLabel("Atiende: Luis")).toBeVisible();
    } finally {
      await db.branch.updateMany({ data: { requirePinPerSale: false } });
    }
  });
});
