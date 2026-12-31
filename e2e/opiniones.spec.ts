import { expect, test } from "@playwright/test";
import { db, loginAdmin } from "./helpers";
import { PUBLIC_PORT } from "../playwright.config";

// Encuesta después de la entrega y opiniones de la tienda (lib/reviews.ts):
// el cliente califica su pedido entregado y el producto; la calificación
// baja queda por atender; la opinión con comentario se publica al revisarla
// y sale en la ficha del producto (y en los datos para Google).
const PUBLIC = `http://127.0.0.1:${PUBLIC_PORT}`;
const STAMP = String(Date.now() % 100000000).padStart(8, "0");
const PRODUCT = `Correa Opiniones ${STAMP}`;
const BRANCH = "branch-principal";
const LOCATION = "stock-branch-principal";
const OPINION = `Muy resistente ${STAMP}`;

let productId = "";
let variantId = "";
let token = "";
let folio = "";
let openToken = "";
let storeBefore = false;

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  storeBefore = (await db.branch.findUniqueOrThrow({ where: { id: BRANCH } })).onlineStoreEnabled;
  await db.branch.update({ where: { id: BRANCH }, data: { onlineStoreEnabled: true } });
  const category = await db.productCategory.create({ data: { name: `Paseo Opiniones ${STAMP}`, businessUnit: "PET_SHOP" } });
  const product = await db.product.create({
    data: {
      name: PRODUCT,
      categoryId: category.id,
      type: "REVENTA_DIRECTA",
      isPerishable: false,
      variants: { create: [{ name: "Única", price: 180 }] },
      branchProducts: { create: { branchId: BRANCH } },
    },
    include: { variants: true },
  });
  productId = product.id;
  variantId = product.variants[0].id;
  const stockCategory = await db.ingredientCategory.upsert({ where: { name: "Pet Shop" }, update: {}, create: { name: "Pet Shop" } });
  const item = await db.ingredient.create({
    data: { name: PRODUCT, categoryId: stockCategory.id, kind: "ATOMICO", baseUnit: "PIEZA", purchaseUnit: "PIEZA" },
  });
  await db.productVariant.update({ where: { id: variantId }, data: { stockItemId: item.id } });
  await db.inventoryStock.create({ data: { ingredientId: item.id, stockLocationId: LOCATION, quantity: 5 } });

  const order = await db.onlineOrder.create({
    data: {
      folio: `PDP-OP${STAMP}`,
      fulfillment: "RECOGER",
      status: "ENTREGADO",
      closedAt: new Date(),
      name: "carla gómez ruiz",
      phone: `37${STAMP}`,
      subtotal: 180,
      items: { create: { productVariantId: variantId, productName: PRODUCT, variantName: "Única", unitPrice: 180, quantity: 1 } },
    },
  });
  token = order.publicToken;
  folio = order.folio;
  const open = await db.onlineOrder.create({
    data: {
      folio: `PDP-OQ${STAMP}`,
      fulfillment: "RECOGER",
      name: "Pedido Abierto",
      phone: `38${STAMP}`,
      subtotal: 180,
      items: { create: { productVariantId: variantId, productName: PRODUCT, variantName: "Única", unitPrice: 180, quantity: 1 } },
    },
  });
  openToken = open.publicToken;
});

test.afterAll(async () => {
  await db.branch.update({ where: { id: BRANCH }, data: { onlineStoreEnabled: storeBefore } });
});

test("un pedido sin entregar no pide opinión", async ({ page }) => {
  await page.goto(`${PUBLIC}/tienda/pedido/${openToken}`);
  await expect(page.getByText(`Pedido PDP-OQ${STAMP}`)).toBeVisible();
  await expect(page.getByTestId("encuesta-form")).toHaveCount(0);
  const res = await page.request.post(`${PUBLIC}/api/tienda/encuesta`, { data: { token: openToken, rating: 5 } });
  expect(res.status()).toBe(400);
  expect((await res.json()).error).toContain("ya no recibe opiniones");
});

test("el cliente califica su pedido y el producto", async ({ page }) => {
  await page.goto(`${PUBLIC}/tienda/pedido/${token}#opinion`);
  const form = page.getByTestId("encuesta-form");
  await expect(form).toBeVisible();
  // Sin estrellas no se manda.
  await form.getByRole("button", { name: "Enviar opinión" }).click();
  await expect(page.getByText("Elige de 1 a 5 estrellas para tu pedido.")).toBeVisible();

  await form.getByRole("radio", { name: /^2 estrellas/ }).first().check({ force: true });
  await form.getByLabel("Cuéntanos más (opcional)").fill("Tardaron en tenerlo listo");
  const product = page.getByTestId(`encuesta-producto-${productId}`);
  await product.getByRole("radio", { name: /^5 estrellas/ }).check({ force: true });
  await product.getByLabel(`Tu opinión de ${PRODUCT} (opcional)`).fill(OPINION);
  await form.getByRole("button", { name: "Enviar opinión" }).click();
  await expect(page.getByTestId("encuesta-gracias")).toBeVisible();

  const survey = await db.orderSurvey.findFirstOrThrow({ where: { order: { publicToken: token } }, include: { reviews: true } });
  expect(survey.rating).toBe(2);
  expect(survey.comment).toBe("Tardaron en tenerlo listo");
  expect(survey.reviews).toHaveLength(1);
  expect(survey.reviews[0]).toMatchObject({ productId, rating: 5, comment: OPINION, authorName: "Carla G.", status: "PENDIENTE" });

  // Una sola vez por pedido.
  await page.reload();
  await expect(page.getByTestId("encuesta-contestada")).toBeVisible();
  const again = await page.request.post(`${PUBLIC}/api/tienda/encuesta`, { data: { token, rating: 5 } });
  expect(again.status()).toBe(400);

  // Con comentario, todavía no sale en la tienda.
  await page.goto(`${PUBLIC}/tienda/producto/${productId}`);
  await expect(page.getByRole("heading", { name: PRODUCT })).toBeVisible();
  await expect(page.getByTestId("opiniones")).toHaveCount(0);
});

test("Administración atiende la calificación baja y publica la opinión", async ({ page }) => {
  await loginAdmin(page);
  await page.goto("/clientes/opiniones");
  await expect(page.getByRole("heading", { name: "Opiniones", exact: true })).toBeVisible();
  const row = page.getByTestId(`seguimiento-${folio}`);
  await expect(row).toContainText("Tardaron en tenerlo listo");
  await expect(row.getByRole("link", { name: "Escribir por WhatsApp" })).toHaveAttribute("href", /wa\.me\/52/);
  await row.getByLabel(`Qué se hizo (pedido ${folio})`).fill("Le ofrecimos envío gratis");
  await row.getByRole("button", { name: "Marcar atendida" }).click();
  await expect(page.getByText(`Pedido ${folio} atendido.`)).toBeVisible();
  await expect(page.getByTestId(`seguimiento-${folio}`)).toHaveCount(0);
  const survey = await db.orderSurvey.findFirstOrThrow({ where: { order: { publicToken: token } } });
  expect(survey.followedUpAt).not.toBeNull();
  expect(survey.followUpNote).toBe("Le ofrecimos envío gratis");

  const review = await db.productReview.findFirstOrThrow({ where: { productId } });
  const card = page.getByTestId(`opinion-${review.id}`);
  await expect(card).toContainText(OPINION);
  await card.getByRole("button", { name: "Publicar" }).click();
  await expect(page.getByText("Opinión publicada en la tienda.")).toBeVisible();
  await expect.poll(async () => (await db.productReview.findUniqueOrThrow({ where: { id: review.id } })).status).toBe("PUBLICADA");
});

test("la opinión publicada sale en la ficha, en el catálogo y en los datos para Google", async ({ page }) => {
  await page.goto(`${PUBLIC}/tienda/producto/${productId}`);
  const section = page.getByTestId("opiniones");
  await expect(section).toContainText(OPINION);
  await expect(section).toContainText("Carla G.");
  await expect(section).toContainText("1 opinión de clientes que lo compraron");
  const ld = JSON.parse((await page.locator('script[type="application/ld+json"]').first().textContent()) ?? "{}");
  expect(ld.aggregateRating).toMatchObject({ "@type": "AggregateRating", ratingValue: 5, reviewCount: 1 });

  await page.goto(`${PUBLIC}/tienda`);
  await page.getByRole("searchbox", { name: "Buscar productos" }).fill(PRODUCT);
  await expect(page.getByTestId("tarjeta-estrellas").first()).toContainText("(1 opinión)");
});
