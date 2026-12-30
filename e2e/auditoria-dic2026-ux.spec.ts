import { expect, test } from "@playwright/test";
import { addProduct, db, loginAdmin, loginPin, PIN } from "./helpers";
import { saleFolio } from "../lib/folio";
import { DEFAULT_BRANCH_ID } from "../lib/constants";

// Auditoría UX/QA del POS, dic 2026 — mejoras de UX.
const CONFIRM = /^(Cobrar \$|Faltan \$|Calculando…|Cobrando…)/;

test.describe("Auditoría dic 2026 (UX)", () => {
  test("la temperatura aparece en la línea, en Venta registrada con su folio y en el ticket", async ({ page }) => {
    await loginPin(page, PIN.ana);
    await addProduct(page, "Latte", ["Chico", "Caliente"]);
    await expect(page.locator("#cuenta").getByText(/Latte · Chico · Caliente/)).toBeVisible();

    await page.getByRole("button", { name: "Cobrar" }).click();
    await page.getByRole("button", { name: "Exacto" }).click();
    await page.getByRole("button", { name: CONFIRM }).click();
    const receipt = page.locator("[data-receipt]").filter({ hasText: "Venta registrada" });
    await expect(receipt).toBeVisible();
    const sale = await db.sale.findFirstOrThrow({ orderBy: { createdAt: "desc" } });
    await expect(receipt.getByTestId("folio-venta")).toHaveText(`Folio ${saleFolio(sale.id)}`);

    await page.goto(`/pos/ticket/${sale.id}`);
    await expect(page.getByText(/Chico · Caliente/).first()).toBeVisible();
    await expect(page.getByText(saleFolio(sale.id)).first()).toBeVisible();
  });

  test("a domicilio sin cliente avisa junto a Cliente al pulsar Cobrar", async ({ page }) => {
    await loginPin(page, PIN.ana);
    await page.getByRole("button", { name: "A domicilio" }).click();
    await addProduct(page, "Latte", ["Chico", "Caliente"]);
    await page.getByRole("button", { name: "Cobrar" }).click();
    await expect(page.locator("#domicilio-error")).toHaveText("Para cobrar a domicilio, busca o crea al cliente.");
    await expect(page.locator("#customer")).toBeFocused();
    // No se abrió el cobro.
    await expect(page.getByRole("button", { name: "Exacto" })).toHaveCount(0);
  });

  test("Subcategorías: salen en una segunda fila y se regresa a toda la categoría", async ({ page }) => {
    await loginPin(page, PIN.ana);
    const cards = page.getByTestId("tarjeta-pos");
    await expect(page.getByRole("group", { name: /^Subcategorías de/ })).toHaveCount(0);
    await page.getByRole("navigation", { name: "Categorías" }).getByRole("button", { name: "Café y Espresso" }).click();
    const sub = page.getByRole("group", { name: "Subcategorías de Café y Espresso" });
    // Sin elegir subcategoría se ve toda la categoría.
    const all = sub.getByRole("button", { name: "Todo en Café y Espresso" });
    await expect(all).toHaveAttribute("aria-pressed", "true");
    const total = await cards.count();
    await sub.getByRole("button", { name: "Latte", exact: true }).click();
    await expect(cards.filter({ hasText: "Latte" }).first()).toBeVisible();
    expect(await cards.count()).toBeLessThan(total);
    await all.click();
    await expect(cards).toHaveCount(total);
  });

  test("Todo empieza por lo más vendido y abre el producto", async ({ page }) => {
    await loginPin(page, PIN.ana);
    // Una venta de Latte más grande que todo lo anterior: queda en primer lugar.
    const latte = await db.productVariant.findFirstOrThrow({ where: { isActive: true, product: { name: "Latte", isActive: true } } });
    const shift = await db.shift.findFirstOrThrow({ where: { status: "ABIERTO" } });
    const sale = await db.sale.create({
      data: {
        branchId: DEFAULT_BRANCH_ID,
        shiftId: shift.id,
        employeeId: shift.cashierId,
        orderType: "PARA_LLEVAR",
        status: "COMPLETADA",
        subtotal: 0,
        total: 0,
        items: { create: { productVariantId: latte.id, quantity: 100_000, unitPrice: 0, lineTotal: 0 } },
      },
    });
    try {
      await page.reload();
      const nav = page.getByRole("navigation", { name: "Categorías" });
      await expect(nav.getByRole("button", { name: "Todo", exact: true })).toHaveAttribute("aria-pressed", "true");
      const first = page.getByTestId("tarjeta-pos").first();
      await expect(first).toContainText("Latte");
      await first.click();
      await expect(page.getByRole("dialog")).toBeVisible();
    } finally {
      await db.saleItem.deleteMany({ where: { saleId: sale.id } });
      await db.sale.delete({ where: { id: sale.id } });
    }
  });

  test.describe("selector Cafetería / Pet Shop", () => {
    const RUN = Date.now() % 100_000_000;
    const CATEGORY = `Pet Selector ${RUN}`;
    const PRODUCT = `Collar Selector ${RUN}`;

    test.beforeAll(async () => {
      const category = await db.productCategory.create({ data: { name: CATEGORY, businessUnit: "PET_SHOP" } });
      await db.product.create({
        data: {
          name: PRODUCT,
          categoryId: category.id,
          type: "REVENTA_DIRECTA",
          branchProducts: { create: { branchId: DEFAULT_BRANCH_ID } },
          variants: { create: { name: "Única", price: 120 } },
        },
      });
    });

    test.afterAll(async () => {
      await db.product.updateMany({ where: { name: PRODUCT }, data: { isActive: false } });
    });

    test("separa las categorías de bebidas de las de Pata de Perro", async ({ page }) => {
      await loginPin(page, PIN.ana);
      const nav = page.getByRole("navigation", { name: "Categorías" });
      const negocio = nav.getByRole("group", { name: "Negocio" });
      await expect(negocio.getByRole("button", { name: "Cafetería" })).toHaveAttribute("aria-pressed", "true");
      await expect(nav.getByRole("button", { name: "Café y Espresso" })).toBeVisible();
      await expect(nav.getByRole("button", { name: CATEGORY })).toHaveCount(0);

      await negocio.getByRole("button", { name: "Pet Shop" }).click();
      await expect(nav.getByRole("button", { name: CATEGORY })).toBeVisible();
      await expect(nav.getByRole("button", { name: "Café y Espresso" })).toHaveCount(0);
      await nav.getByRole("button", { name: CATEGORY }).click();
      await expect(page.getByTestId("tarjeta-pos").filter({ hasText: PRODUCT })).toBeVisible();

      // El buscador sigue buscando en los dos negocios.
      await page.getByLabel("Buscar en todo el menú").fill("latte");
      await expect(page.getByTestId("tarjeta-pos").filter({ hasText: "Latte" }).first()).toBeVisible();
    });
  });

  test.describe("a 500 px", () => {
    test.use({ viewport: { width: 500, height: 900 } });

    test("las categorías van en una fila y cada nombre en una línea", async ({ page }) => {
      await loginPin(page, PIN.ana);
      const nav = page.getByTestId("categorias-nav");
      const heights = await nav
        .getByRole("button")
        .evaluateAll((els) => els.filter((el) => el.closest("[role=group]") === null).map((el) => el.getBoundingClientRect().height));
      expect(heights.length).toBeGreaterThan(2);
      // min-h-11 = 44 px: una sola línea de texto.
      for (const h of heights) expect(h).toBeLessThanOrEqual(46);
      // Fila con scroll horizontal, sin desbordar la página.
      expect(await nav.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
    });
  });

  test.describe("menú lateral", () => {
    test("barista: sin módulos de Administración", async ({ page }) => {
      await loginPin(page, PIN.luis);
      const modules = page.getByRole("navigation", { name: "Módulos" });
      await expect(modules.getByRole("link", { name: "Punto de Venta" })).toBeVisible();
      await expect(modules.getByRole("button", { name: /Administración/ })).toHaveCount(0);
      await expect(modules.getByRole("link", { name: /Ventas/ })).toHaveCount(0);
    });

    test("administrador con PIN: los módulos con candado van colapsados", async ({ page }) => {
      await loginPin(page, PIN.ana);
      const modules = page.getByRole("navigation", { name: "Módulos" });
      const toggle = modules.getByRole("button", { name: /^Administración \(\d+\)$/ });
      await expect(toggle).toHaveAttribute("aria-expanded", "false");
      await expect(modules.getByRole("link", { name: /Ventas/ })).toHaveCount(0);
      await toggle.click();
      await expect(toggle).toHaveAttribute("aria-expanded", "true");
      await expect(modules.getByRole("link", { name: /Ventas/ })).toBeVisible();
      await expect(modules.getByLabel("Pide email y password").first()).toBeVisible();
    });

    test("administrador con password: todo a la vista, sin candados", async ({ page }) => {
      await loginAdmin(page);
      const modules = page.getByRole("navigation", { name: "Módulos" });
      await expect(modules.getByRole("button", { name: /Administración/ })).toHaveCount(0);
      await expect(modules.getByRole("link", { name: /Ventas/ })).toBeVisible();
      await expect(modules.getByLabel("Pide email y password")).toHaveCount(0);
    });
  });
});
