import { expect, test } from "@playwright/test";
import { db, loginAdmin } from "./helpers";
import { DEFAULT_BRANCH_ID } from "../lib/constants";

// S1 (auditoría del sistema 10/12/2026): Reportes → Utilidad.
test.describe("S1 Utilidad", () => {
  const RUN = Date.now() % 100_000_000;
  const PRODUCT = `Sin Costo ${RUN}`;

  test.beforeAll(async () => {
    const category = await db.productCategory.create({ data: { name: `Utilidad E2E ${RUN}` } });
    // Reventa sin receta ni artículo de inventario: no tiene costo.
    const product = await db.product.create({
      include: { variants: true },
      data: {
        name: PRODUCT,
        categoryId: category.id,
        type: "REVENTA_DIRECTA",
        branchProducts: { create: { branchId: DEFAULT_BRANCH_ID } },
        variants: { create: { name: "Única", price: 116 } },
      },
    });
    // Venta con IVA desglosado ($116 = $100 + $16), sin tocar el ajuste de
    // impuestos que usan las demás pruebas en paralelo.
    const shift = await db.shift.findFirstOrThrow({ where: { status: "ABIERTO" } });
    await db.sale.create({
      data: {
        branchId: DEFAULT_BRANCH_ID,
        shiftId: shift.id,
        employeeId: shift.cashierId,
        subtotal: 116,
        total: 116,
        taxAmount: 16,
        items: { create: { productVariantId: product.variants[0].id, quantity: 1, unitPrice: 116, lineTotal: 116 } },
      },
    });
  });

  test.afterAll(async () => {
    await db.product.updateMany({ where: { name: PRODUCT }, data: { isActive: false } });
  });

  test("ingresos sin IVA y productos sin costo en un grupo aparte", async ({ page }) => {
    await loginAdmin(page);
    await page.goto("/reportes?view=utilidad");
    await expect(page.getByTestId("utilidad-ingresos").locator("..")).toContainText(/Vendido sin IVA.*IVA \$/);
    await expect(page.getByTestId("aviso-sin-costo")).toContainText(/Falta(n costos| el costo) de \d+ producto/);
    await expect(page.getByTestId("aviso-sin-costo").getByRole("link", { name: "Registrar costos" })).toHaveAttribute("href", "/compras/proveedores");
    const group = page.getByTestId("sin-costo");
    await expect(group.getByRole("heading", { name: "Sin costo registrado" })).toBeVisible();
    const row = group.getByRole("listitem").filter({ hasText: PRODUCT });
    await expect(row).toContainText("$100.00");
    // No aparece en la lista con margen.
    await expect(page.getByTestId("con-costo").getByText(new RegExp(PRODUCT))).toHaveCount(0);
  });
});
