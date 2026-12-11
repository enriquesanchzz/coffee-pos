import { expect, test } from "@playwright/test";
import { addProduct, db, loginPin, payExactCash, PIN } from "./helpers";

// Regresiones de la auditoría UX/QA del 10/12/2026 (H1 a H5; H6 está en a11y.spec.ts).
test.describe("Auditoría dic 2026", () => {
  test("H1: cambiar de tamaño conserva la leche elegida", async ({ page }) => {
    await loginPin(page, PIN.ana);
    await page.getByLabel("Buscar en todo el menú").fill("Latte");
    await page.locator(".aspect-square:visible").filter({ hasText: "Latte" }).first().click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: "Chico", exact: true }).click();
    await dialog.getByRole("button", { name: /^Soya/ }).click();
    // Cambiar de variante: antes la selección se perdía.
    await dialog.getByRole("button", { name: "Grande", exact: true }).click();
    await expect(dialog.getByRole("button", { name: /^Soya/ })).toHaveAttribute("aria-pressed", "true");
    await dialog.getByRole("button", { name: "Agregar al carrito" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText(/Latte · Grande/).first()).toBeVisible();
    await expect(page.getByText("Soya", { exact: true }).first()).toBeVisible();
  });

  test("H2: si la cuenta cambia, el cobro no arrastra lo recibido", async ({ page }) => {
    await loginPin(page, PIN.ana);
    await addProduct(page, "Latte", ["Chico", "Caliente"]);
    await page.getByRole("button", { name: "Cobrar" }).click();
    await page.fill("#cash-received", "500");
    await page.getByRole("button", { name: "Atrás" }).click();
    // Cambia la cuenta: otra bebida.
    await addProduct(page, "Capuccino", ["Chico"]);
    await page.getByRole("button", { name: "Cobrar" }).click();
    await expect(page.locator("#cash-received")).toHaveValue("");
  });

  test("H3: el nombre de un pedido Para llevar se guarda al cobrar directo", async ({ page }) => {
    const name = `Rocío ${Date.now() % 100000}`;
    await loginPin(page, PIN.ana);
    await page.getByRole("button", { name: "Para llevar" }).click();
    await page.getByPlaceholder("¿A nombre de quién?").fill(name);
    await addProduct(page, "Latte", ["Chico", "Caliente"]);
    await payExactCash(page);
    const sale = await db.sale.findFirstOrThrow({ orderBy: { createdAt: "desc" } });
    expect(sale.orderType).toBe("PARA_LLEVAR");
    expect(sale.tableNumber).toBe(name);
    await page.goto("/caja");
    await expect(page.getByText(new RegExp(`Para llevar ${name}`))).toBeVisible();
    await page.goto(`/pos/ticket/${sale.id}`);
    await expect(page.getByText(name)).toBeVisible();
  });

  test("H4: avisa si la caja lleva más de 24 h abierta y dice quién la abrió", async ({ page }) => {
    const shift = await db.shift.findFirstOrThrow({ where: { status: "ABIERTO" }, include: { cashier: true } });
    const openedAt = shift.openedAt;
    try {
      await db.shift.update({ where: { id: shift.id }, data: { openedAt: new Date(Date.now() - 50 * 3_600_000) } });
      await loginPin(page, PIN.ana);
      const banner = page.getByTestId("aviso-turno-abierto");
      await expect(banner).toContainText("2 días");
      await expect(banner).toContainText(shift.cashier.name);
      await expect(page.getByTestId("caja-abierta-por")).toHaveText(`Caja: ${shift.cashier.name}`);

      await db.shift.update({ where: { id: shift.id }, data: { openedAt: new Date(Date.now() - 2 * 3_600_000) } });
      await page.reload();
      await expect(page.getByTestId("caja-abierta-por")).toBeVisible();
      await expect(page.getByTestId("aviso-turno-abierto")).toHaveCount(0);
    } finally {
      await db.shift.update({ where: { id: shift.id }, data: { openedAt } });
    }
  });

  test("H5: Recibido negativo muestra error y no deja cobrar", async ({ page }) => {
    await loginPin(page, PIN.ana);
    await addProduct(page, "Latte", ["Chico", "Caliente"]);
    await page.getByRole("button", { name: "Cobrar" }).click();
    await page.fill("#cash-received", "-50");
    await expect(page.getByText("El monto recibido no puede ser negativo.")).toBeVisible();
    await expect(page.locator("#cash-received")).toHaveAttribute("aria-invalid", "true");
    const confirm = page.getByRole("button", { name: /^(Cobrar \$|Faltan \$|Calculando…|Cobrando…)/ });
    await expect(confirm).toBeDisabled();
    await expect(confirm).not.toHaveText(/Faltan/);
    await page.fill("#cash-received", "500");
    await expect(page.getByText("El monto recibido no puede ser negativo.")).toHaveCount(0);
    await expect(confirm).toBeEnabled();
  });
});
