import { expect, test } from "@playwright/test";
import { addProduct, loginPin, PIN } from "./helpers";

// Auditoría UX/QA del POS, dic 2026 — prioridad baja (H7–H9).
test.describe("Auditoría dic 2026 (baja)", () => {
  test("H7: buscar 'espresso' pone primero el producto Espresso", async ({ page }) => {
    await loginPin(page, PIN.ana);
    await page.getByLabel("Buscar en todo el menú").fill("espresso");
    const first = page.locator(".aspect-square:visible").first();
    // La tarjeta lleva la inicial antes del nombre: "E" + "Espresso" + precio.
    await expect(first).toHaveText(/^E?\s*Espresso\s*Desde/);
  });

  test("H8: los avisos de Deshacer no tapan Cobrar ni el subtotal", async ({ page }) => {
    await loginPin(page, PIN.ana);
    await addProduct(page, "Latte", ["Chico", "Caliente"]);
    await addProduct(page, "Capuccino", ["Chico"]);
    await addProduct(page, "Latte", ["Grande", "Caliente"]);
    for (let i = 0; i < 2; i++) {
      await page.getByRole("button", { name: /^Quitar / }).first().click();
    }
    // Agregar desde el diálogo también avisa (A5, 15/12/2026): el tope es 3
    // y dos de ellos son los de "quitado".
    const toasts = page.locator('[data-toast-placement="catalogo"]');
    await expect(toasts.filter({ hasText: "quitado." })).toHaveCount(2);
    await expect(toasts).toHaveCount(3);
    const cobrar = await page.getByRole("button", { name: "Cobrar" }).boundingBox();
    const cuenta = await page.locator("#cuenta").boundingBox();
    for (const box of await toasts.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().toJSON()))) {
      // Todo el aviso queda a la izquierda de la columna de la cuenta.
      expect(box.right).toBeLessThanOrEqual(cuenta!.x + 1);
      expect(box.right).toBeLessThanOrEqual(cobrar!.x);
    }
  });

  test("H9: el campo de PIN vacío no parece capturado", async ({ page }) => {
    await page.context().clearCookies();
    await page.goto("/");
    await expect(page.locator("#pin")).toHaveAttribute("placeholder", "Escribe tu PIN");
  });
});
