import { expect, test } from "@playwright/test";
import { addProduct, loginAdmin, loginPin, payExactCash, PIN } from "./helpers";
import { zonedDateKey } from "../lib/time";

// Gráficas de Estadísticas (dic 2026): columnas por día y por hora (hora pico
// resaltada), barras por canal / método de pago / negocio y la tabla con los
// mismos datos.
test("Estadísticas muestra las ventas del día como gráficas con su tabla", async ({ page }) => {
  await loginPin(page, PIN.ana);
  await addProduct(page, "Latte", ["Chico", "Caliente"]);
  await payExactCash(page);

  await loginAdmin(page);
  const today = zonedDateKey(new Date());
  await page.goto(`/reportes?view=estadisticas&from=${today}&to=${today}`);

  const daily = page.getByRole("list", { name: "Ingresos por día" });
  await expect(daily.getByRole("listitem")).toHaveCount(1);
  const hourly = page.getByRole("list", { name: "Ingresos por hora del día" });
  await expect(hourly.getByRole("listitem").first()).toBeVisible();
  await expect(page.getByText("Pico", { exact: true })).toBeVisible();

  // Tooltip con el valor al pasar el cursor.
  await daily.getByRole("listitem").first().hover();
  await expect(page.getByRole("status").filter({ hasText: "venta" })).toBeVisible();

  // Los mismos datos como tabla.
  await page.getByText("Ver como tabla").first().click();
  await expect(page.locator("details[open] table tbody tr")).toHaveCount(1);

  await expect(page.getByRole("list", { name: "Ingresos por método de pago" })).toContainText("Efectivo");
  await expect(page.getByRole("list", { name: "Ingresos por canal" })).toContainText("Para llevar");
});
