import { expect, test } from "@playwright/test";
import { addProduct, loginPin, PIN } from "./helpers";

// Regresiones de la auditoría UX/QA del 10/12/2026 (H1 y H2).
test.describe("Auditoría dic 2026", () => {
  test("H1: cambiar de tamaño conserva la leche elegida", async ({ page }) => {
    await loginPin(page, PIN.ana);
    await page.getByLabel("Buscar en todo el menú").fill("Latte");
    await page.locator(".aspect-square:visible").filter({ hasText: "Latte" }).first().click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: "Chico", exact: true }).click();
    await dialog.getByRole("button", { name: /^Avena/ }).click();
    // Cambiar de variante: antes la selección se perdía.
    await dialog.getByRole("button", { name: "Grande", exact: true }).click();
    await expect(dialog.getByRole("button", { name: /^Avena/ })).toHaveAttribute("aria-pressed", "true");
    await dialog.getByRole("button", { name: "Agregar al carrito" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText(/Latte · Grande/).first()).toBeVisible();
    await expect(page.getByText("Avena", { exact: true }).first()).toBeVisible();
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
});
