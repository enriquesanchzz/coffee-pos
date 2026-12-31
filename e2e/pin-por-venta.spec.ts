import { expect, test } from "@playwright/test";
import { addProduct, db, expectSaleRegistered, loginPin, payExactCash, PIN } from "./helpers";

// PIN por venta (nov 2026): cada venta la identifica quien la atiende, con
// PIN o con su tarjeta de empleado. prepare-db.mjs lo apaga para el resto de
// la suite; aquí se enciende y se restaura.
test.describe.serial("PIN por venta", () => {
  test.beforeAll(async () => {
    await db.branch.updateMany({ data: { requirePinPerSale: true } });
  });
  test.afterAll(async () => {
    await db.branch.updateMany({ data: { requirePinPerSale: false } });
    await db.employee.update({ where: { id: "emp-luis" }, data: { badgeCode: null } });
  });

  test("después de cobrar pide quién atiende; la siguiente venta queda a nombre de quien se identificó", async ({ page }) => {
    await loginPin(page, PIN.ana);
    await addProduct(page, "Latte", ["Chico", "Caliente"]);
    await payExactCash(page);
    const first = await db.sale.findFirstOrThrow({ orderBy: { createdAt: "desc" } });
    expect(first.employeeId).toBe("emp-ana");

    // Al cerrar el aviso de venta registrada, el POS pide quién atiende.
    const lock = page.getByRole("dialog", { name: "¿Quién atiende esta venta?" });
    await expect(lock).toBeVisible();
    // Recargar no lo salta.
    await page.goto("/pos");
    await expect(lock).toBeVisible();

    await page.fill("#pin", PIN.luis);
    await page.click("button[type=submit]");
    await page.waitForURL("**/pos");
    // Hasta que el diálogo se cierra, el POS de atrás está inerte (H6).
    await expect(lock).toBeHidden();
    await addProduct(page, "Latte", ["Chico", "Caliente"]);
    await payExactCash(page);
    const second = await db.sale.findFirstOrThrow({ orderBy: { createdAt: "desc" } });
    expect(second.employeeId).toBe("emp-luis");
  });

  test("con la tarjeta de empleado (código del lector) se identifica sin teclear el PIN", async ({ page }) => {
    await db.employee.update({ where: { id: "emp-luis" }, data: { badgeCode: "E-TESTCARD22" } });
    await page.context().clearCookies();
    await page.goto("/");
    await page.fill("#pin", "E-TESTCARD22");
    await page.press("#pin", "Enter");
    await page.waitForURL("**/pos");
    await expect(page.getByText("Atendiendo:").locator("xpath=..")).toContainText("Luis");

    // Una tarjeta desconocida no entra. (Fuera del POS antes de borrar la
    // cookie: si no, el POS detecta la sesión vencida y su propia
    // redirección cancelaba el goto con ERR_ABORTED.)
    await page.goto("about:blank");
    await page.context().clearCookies();
    await page.goto("/");
    await page.fill("#pin", "E-NOEXISTE99");
    await page.press("#pin", "Enter");
    await expect(page.getByText("PIN o tarjeta no reconocidos")).toBeVisible();
  });

  test("escanear con el resultado a la vista pide quién atiende antes de agregar", async ({ page }) => {
    const barcode = `78${Date.now()}`;
    const latte = await db.productVariant.findFirstOrThrow({ where: { isActive: true, product: { name: "Latte", isActive: true } } });
    await db.productVariant.update({ where: { id: latte.id }, data: { barcode } });
    await loginPin(page, PIN.ana);
    await addProduct(page, "Latte", ["Chico", "Caliente"]);
    await page.getByRole("button", { name: "Cobrar", exact: true }).click();
    await page.getByRole("button", { name: "Exacto" }).click();
    await page.getByRole("button", { name: /^Cobrar \$/ }).click();
    await expect(page.locator("[data-receipt]")).toContainText("Venta registrada");

    await page.keyboard.type(barcode);
    await page.keyboard.press("Enter");
    await expect(page.locator("[data-receipt]")).toBeHidden();
    await expect(page.getByRole("dialog", { name: "¿Quién atiende esta venta?" })).toBeVisible();
    await expect(page.getByRole("button", { name: /^Agregar \$/ })).toHaveCount(0);
    await expect(page.getByTestId("linea-cuenta")).toHaveCount(0);
    await db.productVariant.update({ where: { id: latte.id }, data: { barcode: latte.barcode } });
  });

  test("dejar una cuenta en espera también termina la venta", async ({ page }) => {
    await loginPin(page, PIN.ana);
    const table = `PV-${Date.now() % 100000}`;
    await page.getByRole("button", { name: "Mesa", exact: true }).click();
    await addProduct(page, "Latte", ["Chico", "Caliente"]);
    await page.fill("#table-number", table);
    await page.getByRole("button", { name: "Dejar en espera" }).click();
    await expectSaleRegistered(page, "Pedido dejado en espera");
    await expect(page.getByRole("dialog", { name: "¿Quién atiende esta venta?" })).toBeVisible();
    await db.sale.updateMany({ where: { tableNumber: table }, data: { status: "CANCELADA", cancelReason: "e2e" } });
  });
});
