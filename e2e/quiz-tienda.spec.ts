import { expect, test, type Page } from "@playwright/test";
import type { ChewLevel, DogSize } from "@prisma/client";
import { db } from "./helpers";
import { PUBLIC_PORT } from "../playwright.config";

// Quiz "¿Qué le compro?" (lib/store-quiz.ts) por la puerta pública.
const PUBLIC = `http://127.0.0.1:${PUBLIC_PORT}`;
const STAMP = String(Date.now() % 100000000).padStart(8, "0");
const CATEGORY = `Quiz E2E ${STAMP}`;
const OTHER = `Quiz Otra ${STAMP}`;
const ALLERGEN = `hígado${STAMP}`;
const N = {
  ideal: `Mordedera Ideal ${STAMP}`,
  generic: `Plato Quiz ${STAMP}`,
  allergen: `Premio Quiz ${STAMP}`,
  soft: `Peluche Quiz ${STAMP}`,
  pricey: `Cama Cara ${STAMP}`,
  big: `Collar Grande ${STAMP}`,
};

test.describe.configure({ mode: "serial" });

async function product(name: string, category: string, price: number, data: { dogSizes?: DogSize[]; chewLevel?: ChewLevel; allergenTags?: string[] } = {}) {
  const categoryId = (await db.productCategory.upsert({ where: { name: category }, update: {}, create: { name: category, businessUnit: "PET_SHOP" } })).id;
  const stockCategory = await db.ingredientCategory.upsert({ where: { name: "Pet Shop" }, update: {}, create: { name: "Pet Shop" } });
  const p = await db.product.create({
    data: {
      name,
      categoryId,
      type: "REVENTA_DIRECTA",
      isPerishable: false,
      ...data,
      variants: { create: [{ name: "Única", price }] },
      branchProducts: { create: { branchId: "branch-principal" } },
    },
    include: { variants: true },
  });
  const item = await db.ingredient.create({
    data: { name: `${name} — Única`, categoryId: stockCategory.id, kind: "ATOMICO", baseUnit: "PIEZA", purchaseUnit: "PIEZA" },
  });
  await db.productVariant.update({ where: { id: p.variants[0].id }, data: { stockItemId: item.id } });
  await db.inventoryStock.create({ data: { ingredientId: item.id, stockLocationId: "stock-branch-principal", quantity: 5 } });
}

test.beforeAll(async () => {
  await product(N.ideal, CATEGORY, 300, { dogSizes: ["MEDIANO"], chewLevel: "STRONG" });
  await product(N.generic, CATEGORY, 100);
  await product(N.allergen, CATEGORY, 120, { dogSizes: ["MEDIANO"], chewLevel: "STRONG", allergenTags: [ALLERGEN] });
  await product(N.soft, CATEGORY, 150, { chewLevel: "SOFT" });
  await product(N.pricey, CATEGORY, 800);
  await product(N.big, CATEGORY, 200, { dogSizes: ["GRANDE"] });
  await product(`Pelota Otra ${STAMP}`, OTHER, 90);
  await db.branch.updateMany({ data: { onlineStoreEnabled: true } });
});

test.afterAll(async () => {
  await db.product.updateMany({ where: { name: { contains: STAMP } }, data: { isActive: false } });
  await db.branch.updateMany({ data: { onlineStoreEnabled: false } });
});

const names = (page: Page) => page.getByTestId("tarjeta-producto").locator("p.line-clamp-2").allTextContents();

async function answer(page: Page, question: string, option: string | RegExp) {
  await expect(page.getByRole("group", { name: question })).toBeVisible();
  await page.getByRole("group", { name: question }).getByRole("button", { name: option }).click();
}

test("del catálogo al quiz y a las recomendaciones que sí le quedan", async ({ page }) => {
  await page.goto(`${PUBLIC}/tienda`);
  await page.getByTestId("quiz-link").click();
  await expect(page).toHaveURL(/\/tienda\/quiz$/);

  // La de gato solo sale si la tienda tiene algo para gato.
  const quiz = page.getByTestId("quiz");
  await expect(quiz.getByText(/^Pregunta 1 de/)).toBeVisible();
  if (await page.getByRole("group", { name: "¿Para quién es?" }).isVisible()) await answer(page, "¿Para quién es?", "Perro");
  await answer(page, "¿De qué tamaño es tu perro?", "Mediano");
  await answer(page, "¿Cómo muerde sus juguetes?", /^Fuerte/);
  await answer(page, "¿Qué estás buscando?", CATEGORY);
  await page.getByRole("button", { name: ALLERGEN }).click();
  await expect(page.getByRole("button", { name: ALLERGEN })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Siguiente" }).click();
  await answer(page, "¿Cuánto quieres gastar por producto?", "Hasta $500");

  const result = page.getByTestId("quiz-resultado");
  await expect(result.getByRole("heading", { name: "Te recomendamos" })).toBeVisible();
  await expect(result).toContainText(`Para perro mediano, mordida fuerte, ${CATEGORY.toLowerCase()}, sin ${ALLERGEN}, hasta $500`);
  // Primero el que dice justo su tamaño y mordida; fuera el de hígado, el
  // suave, el caro y el de perro grande.
  await expect.poll(() => names(page)).toEqual([N.ideal, N.generic]);

  // Se puede agregar al carrito desde el resultado.
  await result.getByRole("button", { name: `Agregar al carrito: ${N.ideal}` }).click();
  await expect(result.getByRole("group", { name: `${N.ideal} en tu carrito` })).toBeVisible();

  // Volver a empezar.
  await result.getByRole("button", { name: "Volver a empezar" }).click();
  await expect(quiz.getByText(/^Pregunta 1 de/)).toBeVisible();
});

test("el quiz está en el sitemap y cerrado manda al registro", async ({ page, request }) => {
  expect(await (await request.get(`${PUBLIC}/sitemap.xml`)).text()).toContain("/tienda/quiz");
  await db.branch.updateMany({ data: { onlineStoreEnabled: false } });
  await page.goto(`${PUBLIC}/tienda/quiz`);
  await expect(page).toHaveURL(/\/registro$/);
  await db.branch.updateMany({ data: { onlineStoreEnabled: true } });
});
