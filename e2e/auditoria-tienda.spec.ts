import { expect, test } from "@playwright/test";
import { addProduct, confirmPhone, db, loginPin, PIN, continueOrder } from "./helpers";
import { PUBLIC_PORT } from "../playwright.config";

// Correcciones de la auditoría de la tienda (diciembre 2026): headers,
// carrito manipulado, textos y SEO, términos, "Mi tarjeta" y confirmar al
// cliente en caja.
const PUBLIC = `http://127.0.0.1:${PUBLIC_PORT}`;
const STAMP = String(Date.now() % 100000000).padStart(8, "0");
const PRODUCT = `Pelota Auditoría ${STAMP}`;
const BRANCH = "branch-principal";
const LOCATION = "stock-branch-principal";

let productId = "";
let variantId = "";
let original: {
  onlineStoreEnabled: boolean;
  storePickupEnabled: boolean;
  publicFullAddress: string | null;
  publicEmail: string | null;
  publicHours: string | null;
};

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  const branch = await db.branch.findUniqueOrThrow({ where: { id: BRANCH } });
  original = {
    onlineStoreEnabled: branch.onlineStoreEnabled,
    storePickupEnabled: branch.storePickupEnabled,
    publicFullAddress: branch.publicFullAddress,
    publicEmail: branch.publicEmail,
    publicHours: branch.publicHours,
  };
  await db.branch.update({
    where: { id: BRANCH },
    data: {
      onlineStoreEnabled: true,
      storePickupEnabled: true,
      publicFullAddress: "Calle Ejemplo 10, Centro, 12345 Villa Ejemplo, Jal.",
      publicEmail: "hola@ejemplo.mx",
      publicHours: "Lun a sáb 9:00–20:00",
    },
  });
  const category = await db.productCategory.create({ data: { name: `Juguetes Auditoría ${STAMP}`, businessUnit: "PET_SHOP" } });
  const product = await db.product.create({
    data: {
      name: PRODUCT,
      categoryId: category.id,
      type: "REVENTA_DIRECTA",
      isPerishable: false,
      // Texto pegado sin saltos de línea, como el de la auditoría.
      onlineDescription: "Pelota resistente.   Lo que le va a encantar: Rebota alto.Cuidado dental: Hule suave.",
      variants: { create: [{ name: "Única", price: 99 }] },
      branchProducts: { create: { branchId: BRANCH } },
    },
    include: { variants: true },
  });
  productId = product.id;
  variantId = product.variants[0].id;
  const stockCategory = await db.ingredientCategory.upsert({ where: { name: "Pet Shop" }, update: {}, create: { name: "Pet Shop" } });
  const item = await db.ingredient.create({
    data: { name: `${PRODUCT} — Única`, categoryId: stockCategory.id, kind: "ATOMICO", baseUnit: "PIEZA", purchaseUnit: "PIEZA" },
  });
  await db.productVariant.update({ where: { id: variantId }, data: { stockItemId: item.id } });
  await db.inventoryStock.create({ data: { ingredientId: item.id, stockLocationId: LOCATION, quantity: 1 } });
});

test.afterAll(async () => {
  await db.branch.update({ where: { id: BRANCH }, data: original });
  await db.product.update({ where: { id: productId }, data: { showOnline: false, isActive: false } });
});

test("headers de seguridad y sin X-Powered-By", async ({ request }) => {
  const res = await request.get(`${PUBLIC}/tienda`);
  const h = res.headers();
  expect(h["x-powered-by"]).toBeUndefined();
  expect(h["strict-transport-security"]).toContain("max-age=");
  expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(h["x-frame-options"]).toBe("DENY");
  expect(h["x-content-type-options"]).toBe("nosniff");
  expect(h["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  expect(h["permissions-policy"]).toContain("geolocation=()");
});

test("robots, sitemap, favicon y términos por la puerta pública", async ({ request }) => {
  const robots = await request.get(`${PUBLIC}/robots.txt`);
  expect(robots.status()).toBe(200);
  expect(await robots.text()).toContain("Disallow: /lealtad/");

  const sitemap = await request.get(`${PUBLIC}/sitemap.xml`);
  expect(sitemap.status()).toBe(200);
  const xml = await sitemap.text();
  expect(xml).toContain(`/tienda/producto/${productId}`);
  expect(xml).toContain("/terminos");
  expect(xml).not.toContain("/lealtad/");

  const favicon = await request.get(`${PUBLIC}/favicon.ico`);
  expect(favicon.status()).toBe(200);
  expect(favicon.headers()["content-type"]).toBe("image/png");

  const terms = await request.get(`${PUBLIC}/terminos`);
  expect(terms.status()).toBe(200);
  const html = await terms.text();
  expect(html).toContain("7 días naturales");
  expect(html).toContain("Ropa de segunda mano");
});

test("ficha: descripción propia, JSON-LD, párrafos y sin decir cuántas hay", async ({ page }) => {
  await page.goto(`${PUBLIC}/tienda/producto/${productId}`);
  const description = await page.locator('meta[name="description"]').getAttribute("content");
  expect(description).not.toContain("Punto de venta");
  expect(description).toContain("Pelota resistente");
  const jsonLd = JSON.parse((await page.locator('script[type="application/ld+json"]').textContent()) ?? "{}");
  expect(jsonLd["@type"]).toBe("Product");
  expect(jsonLd.offers[0]).toMatchObject({ price: "99.00", priceCurrency: "MXN", availability: "https://schema.org/InStock" });
  // El texto pegado se separa en párrafos con encabezado.
  await expect(page.locator("strong", { hasText: "Cuidado dental:" })).toBeVisible();
  await expect(page.getByText("Última pieza")).toHaveCount(0);

  // Pie: domicilio con mapa, horario, correo y términos.
  const footer = page.locator("footer");
  await expect(footer.getByRole("link", { name: /Calle Ejemplo 10/ })).toHaveAttribute("href", /google\.com\/maps/);
  await expect(footer).toContainText("Lun a sáb 9:00–20:00");
  await expect(footer.getByRole("link", { name: "hola@ejemplo.mx" })).toBeVisible();
  await expect(footer.getByRole("link", { name: "Términos y cambios" })).toBeVisible();

  // Catálogo: texto alternativo y descripción sin "premios".
  await page.goto(`${PUBLIC}/tienda`);
  const storeDescription = await page.locator('meta[name="description"]').getAttribute("content");
  expect(storeDescription).not.toContain("premios");
});

test("el carrito limpia cantidades editadas a mano", async ({ page }) => {
  await page.goto(`${PUBLIC}/tienda`);
  await page.evaluate((id) => {
    localStorage.setItem(
      "pata-de-perro-carrito",
      JSON.stringify({
        state: {
          lines: [
            { variantId: id, quantity: -5 },
            { variantId: id, quantity: 99 },
            { variantId: id, quantity: 2.7 },
            { variantId: "<script>", quantity: 3 },
          ],
        },
        version: 0,
      })
    );
  }, variantId);
  await page.goto(`${PUBLIC}/tienda/carrito`);
  // Una sola línea (repetidas sumadas, negativas y basura fuera), tope 50,
  // y como solo hay 1 pieza no deja pedir.
  await expect(page.getByRole("group", { name: `Cantidad de ${PRODUCT}` })).toContainText("50");
  await expect(page.getByText("Solo queda 1.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Pedir" })).toBeDisabled();
  // Ni entrando directo a los datos.
  await page.goto(`${PUBLIC}/tienda/carrito?pedir=1`);
  await page.getByRole("button", { name: /Recoger en tienda/ }).click();
  // Recoger en tienda: domicilio completo con mapa y horario.
  await expect(page.locator("form").getByRole("link", { name: /Calle Ejemplo 10, Centro/ })).toHaveAttribute("href", /google\.com\/maps/);
  await expect(page.locator("form").getByText("Horario: Lun a sáb 9:00–20:00")).toBeVisible();
  await continueOrder(page);
  await page.getByLabel("Tu WhatsApp").fill(`35${STAMP}`);
  await page.getByLabel("Tu nombre").fill("De más");
  await continueOrder(page);
  await page.getByLabel(/Acepto el/).check();
  await page.getByRole("button", { name: /^Hacer pedido/ }).click();
  await expect(page.getByText("Ya no hay tantas piezas: ajusta tu carrito para pedir.")).toBeVisible();
  expect(await db.onlineOrder.count({ where: { phone: `35${STAMP}` } })).toBe(0);
});

test("el aviso de privacidad cubre pedidos, ARCO por correo y fecha", async ({ page }) => {
  await page.goto(`${PUBLIC}/privacidad`);
  const article = page.locator("article");
  await expect(article).toContainText("Pedidos en la tienda en línea");
  await expect(article).toContainText("dirección de entrega");
  await expect(article).toContainText("al correo hola@ejemplo.mx");
  await expect(article).toContainText("identificación oficial");
  await expect(article).toContainText("Calle Ejemplo 10, Centro, 12345");
  await expect(article).toContainText("Última actualización:");
});

test("'Mi tarjeta' abre la tarjeta guardada en el celular", async ({ page }) => {
  // Con su propio cliente: en una base de prueba recién creada puede no
  // haber ninguna tarjeta todavía.
  const { loyaltyCard: card } = await db.customer.create({
    data: { name: `Mi tarjeta ${STAMP}`, phone: `34${STAMP}`, loyaltyCard: { create: {} } },
    select: { loyaltyCard: { select: { code: true } } },
  });
  if (!card?.code) throw new Error("La tarjeta de prueba no tiene código.");
  await page.goto(`${PUBLIC}/registro`);
  await page.getByRole("link", { name: "Ya tengo tarjeta" }).click();
  await expect(page.getByRole("button", { name: "Entrar" })).toBeVisible();
  await expect(page.getByTestId("tarjeta-existente")).toHaveCount(0);
  await page.goto(`${PUBLIC}/lealtad/${card.code}`);
  await page.goto(`${PUBLIC}/tienda`);
  await expect(page.getByRole("navigation", { name: "Tienda" }).getByRole("link", { name: "Mi tarjeta" })).toHaveAttribute("href", `/lealtad/${card.code}`);
  await page.goto(`${PUBLIC}/cuenta/entrar`);
  await expect(page.getByTestId("tarjeta-existente").getByRole("link", { name: "Ver mi tarjeta" })).toHaveAttribute(
    "href",
    `/lealtad/${card.code}`
  );
});

test("en caja: buscado por nombre pide confirmar antes de usar su cupón; con el QR o su celular no", async ({ page }) => {
  const phone = `33${STAMP}`;
  const customer = await db.customer.create({
    data: { name: `Auditoría Caja ${STAMP}`, phone, loyaltyCard: { create: {} } },
    include: { loyaltyCard: true },
  });
  await db.discountCode.create({ data: { code: `AUD-${STAMP}`, type: "MONTO_FIJO", value: 5, customerId: customer.id } });
  await loginPin(page, PIN.ana);
  await addProduct(page, "Latte", ["Grande", "Caliente"]);
  const strip = page.getByTestId("recompensas-cliente");
  const coupon = strip.getByRole("button", { name: new RegExp(`AUD-${STAMP}`) });

  // En el buscador solo se ve la terminación de su celular.
  await page.locator("#customer").fill(customer.name);
  const option = page.getByRole("option", { name: new RegExp(`^${customer.name}`) });
  await expect(option).toContainText(`··· ${phone.slice(-2)}`);
  await expect(option).not.toContainText(phone);
  await option.click();
  await page.getByRole("button", { name: "Cobrar", exact: true }).click();
  await expect(strip).toContainText("¿Es Auditoría?");
  await expect(coupon).toHaveCount(0);
  await confirmPhone(strip, phone);
  await expect(coupon).toBeVisible();
  await page.getByRole("button", { name: "Atrás" }).click();

  // El lector escribe el código de la tarjeta en el buscador: si coincide
  // con una sola tarjeta, se elige solo. Buscar su celular completo también
  // lo confirma.
  for (const typed of [customer.loyaltyCard!.code!, phone]) {
    await page.getByRole("button", { name: "Quitar cliente" }).click();
    await page.locator("#customer").fill(typed);
    if (typed === phone) await option.click();
    await expect(page.getByTestId("cliente-chip")).toContainText(customer.name);
    await page.getByRole("button", { name: "Cobrar", exact: true }).click();
    await expect(coupon).toBeVisible();
    await page.getByRole("button", { name: "Atrás" }).click();
  }
});
