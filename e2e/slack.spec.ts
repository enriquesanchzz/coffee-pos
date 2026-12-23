import { createServer, type Server } from "node:http";
import { expect, test } from "@playwright/test";
import { db, loginAdmin } from "./helpers";
import { PUBLIC_PORT, SLACK_MOCK_PORT } from "../playwright.config";

// Avisos a Slack (lib/slack.ts) contra un simulador del Incoming Webhook:
// configuración sin mandar la URL al navegador, prueba, aviso de pedido
// nuevo con los datos del cliente y un webhook borrado en Slack.
const PUBLIC = `http://127.0.0.1:${PUBLIC_PORT}`;
const BRANCH = "branch-principal";
const STAMP = String(Date.now() % 100000000).padStart(8, "0");
const SECRET = `e2eSecreto${STAMP}Abc`;
const WEBHOOK = `https://hooks.slack.com/services/T0E2E/B0E2E${STAMP}/${SECRET}`;
// Un webhook que Slack "ya borró" (el simulador responde 404 no_service).
const GONE = `https://hooks.slack.com/services/T0E2E/B0BORRADO/${SECRET}Gone`;

type Posted = { path: string; text: string; body: string };
const posted: Posted[] = [];
let mock: Server;
let branchBefore: Record<string, unknown> = {};

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  const branch = await db.branch.findUniqueOrThrow({ where: { id: BRANCH } });
  branchBefore = {
    onlineStoreEnabled: branch.onlineStoreEnabled,
    storePickupEnabled: branch.storePickupEnabled,
    storeDeliveryEnabled: branch.storeDeliveryEnabled,
  };
  mock = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      posted.push({ path: req.url ?? "", text: JSON.parse(body || "{}").text ?? "", body });
      if ((req.url ?? "").includes("BORRADO")) {
        res.statusCode = 404;
        res.end("no_service");
        return;
      }
      res.end("ok");
    });
  });
  await new Promise<void>((resolve) => mock.listen(SLACK_MOCK_PORT, "127.0.0.1", resolve));
});

test.afterAll(async () => {
  await db.slackConfig.updateMany({ data: { enabled: false, webhookUrl: null, lastSentAt: null, lastError: null, lastErrorAt: null } });
  await db.branch.update({ where: { id: BRANCH }, data: branchBefore });
  await new Promise((resolve) => mock.close(resolve));
});

test("Configuración → Slack: conectar sin mandar la URL al navegador y probar", async ({ page }) => {
  await loginAdmin(page);
  await page.goto("/configuracion/slack");
  await expect(page.getByText("Sin conectar")).toBeVisible();
  await expect(page.getByRole("link", { name: "api.slack.com/apps" })).toBeVisible();

  const url = page.getByLabel("URL del Incoming Webhook");
  await url.fill("https://example.com/hooks/abc");
  await page.getByLabel("Mandar a Slack los pedidos nuevos").check();
  await page.getByRole("button", { name: "Guardar", exact: true }).click();
  await expect(page.getByText(/Esa no es una URL de Incoming Webhook/)).toBeVisible();

  await url.fill(WEBHOOK);
  await page.getByRole("button", { name: "Guardar", exact: true }).click();
  await expect(page.getByText("Conectado", { exact: true })).toBeVisible();
  expect(await db.slackConfig.findUniqueOrThrow({ where: { branchId: BRANCH } })).toMatchObject({ enabled: true, webhookUrl: WEBHOOK });

  // La URL no llega al navegador en ninguna pantalla.
  for (const path of ["/configuracion/slack", "/configuracion/whatsapp", "/pedidos"]) {
    const html = await (await page.request.get(path)).text();
    expect(html, path).not.toContain(SECRET);
  }
  await expect(url).toHaveValue("");
  await expect(url).toHaveAttribute("placeholder", `Guardada (termina en …${SECRET.slice(-4)}). Déjala vacía para conservarla.`);

  await page.getByRole("button", { name: "Mandar prueba" }).click();
  await expect(page.getByText("Prueba enviada: revisa el canal de Slack.")).toBeVisible();
  const test = posted.find((p) => p.text.startsWith("Prueba de conexión"));
  expect(test?.path).toBe(`/services/T0E2E/B0E2E${STAMP}/${SECRET}`);
  await expect(page.getByText(/Último aviso enviado/)).toBeVisible();
});

test("pedido en línea con envío: llega al canal con cliente, dirección, artículos y total", async ({ request }) => {
  const category = await db.productCategory.create({ data: { name: `Slack Pet ${STAMP}`, businessUnit: "PET_SHOP" } });
  const product = await db.product.create({
    data: {
      name: `Collar Slack ${STAMP}`,
      categoryId: category.id,
      type: "REVENTA_DIRECTA",
      isPerishable: false,
      variants: { create: [{ name: "Única", price: 150 }, { name: "Grande", price: 200 }] },
      branchProducts: { create: { branchId: BRANCH } },
    },
    include: { variants: true },
  });
  const stockCategory = await db.ingredientCategory.upsert({ where: { name: "Pet Shop" }, update: {}, create: { name: "Pet Shop" } });
  for (const variant of product.variants) {
    const item = await db.ingredient.create({
      data: { name: `Collar Slack ${STAMP} — ${variant.name}`, categoryId: stockCategory.id, kind: "ATOMICO", baseUnit: "PIEZA", purchaseUnit: "PIEZA" },
    });
    await db.productVariant.update({ where: { id: variant.id }, data: { stockItemId: item.id } });
    await db.inventoryStock.create({ data: { ingredientId: item.id, stockLocationId: "stock-branch-principal", quantity: 10 } });
  }
  await db.branch.update({ where: { id: BRANCH }, data: { onlineStoreEnabled: true, storeDeliveryEnabled: true } });
  const [unica, grande] = [product.variants.find((v) => v.name === "Única")!, product.variants.find((v) => v.name === "Grande")!];

  const res = await request.post(`${PUBLIC}/api/tienda/pedido`, {
    headers: { "cf-connecting-ip": `10.96.${STAMP.slice(-2)}.1` },
    data: {
      items: [
        { variantId: unica.id, quantity: 2 },
        { variantId: grande.id, quantity: 1 },
      ],
      fulfillment: "ENVIO",
      name: "Laura <!channel> Gómez",
      phone: `33${STAMP}`,
      address: "Av. Chapultepec 123, Col. Americana",
      notes: "Tocar el timbre <@U123>",
      privacyAccepted: true,
    },
  });
  expect(res.status()).toBe(200);
  const { folio } = await res.json();

  await expect.poll(() => posted.filter((p) => p.text.includes(folio)).length).toBe(1);
  const msg = posted.find((p) => p.text.includes(folio))!;
  const blocks = JSON.parse(msg.body).blocks.map((b: { text?: { text: string }; elements?: { text: string }[] }) =>
    b.text?.text ?? b.elements?.map((e) => e.text).join(" "),
  );
  const all = blocks.join("\n");
  expect(all).toContain(`*Pedido nuevo ${folio}*`);
  // Nombre, teléfono y dirección, sin menciones que Slack ejecute.
  expect(all).toContain(`Laura &lt;!channel&gt; Gómez · 33 ${STAMP.slice(0, 4)} ${STAMP.slice(4)}`);
  expect(all).not.toContain("<!channel>");
  // Con la zona de envío (Administración → Envíos) junto a la entrega.
  expect(all).toMatch(/Envío a domicilio · [^\n]+\nAv\. Chapultepec 123, Col\. Americana/);
  // "Única" no se repite; las demás variantes sí.
  expect(all).toMatch(new RegExp(`• 2 × Collar Slack ${STAMP} — \\$300\\.00`));
  expect(all).toMatch(new RegExp(`• 1 × Collar Slack ${STAMP} \\(Grande\\) — \\$200\\.00`));
  expect(all).toMatch(/\*Total \$\d/);
  expect(all).toContain("*Notas:* Tocar el timbre &lt;@U123&gt;");
  expect(msg.text).toContain(`Pedido nuevo ${folio}`);
});

test("si Slack borró el webhook, el pedido entra igual y Configuración muestra el error", async ({ page, request }) => {
  await db.slackConfig.update({ where: { branchId: BRANCH }, data: { webhookUrl: GONE } });
  const variant = await db.productVariant.findFirstOrThrow({ where: { name: "Grande", product: { name: `Collar Slack ${STAMP}` } } });
  const res = await request.post(`${PUBLIC}/api/tienda/pedido`, {
    headers: { "cf-connecting-ip": `10.97.${STAMP.slice(-2)}.1` },
    data: { items: [{ variantId: variant.id, quantity: 1 }], fulfillment: "ENVIO", name: "Pedro Slack", phone: `34${STAMP}`, address: "Calle 1", privacyAccepted: true },
  });
  expect(res.status()).toBe(200);
  const { folio } = await res.json();
  expect(await db.onlineOrder.count({ where: { folio } })).toBe(1);
  await expect.poll(async () => (await db.slackConfig.findUniqueOrThrow({ where: { branchId: BRANCH } })).lastError).toMatch(/ya no reconoce esa URL/);

  await loginAdmin(page);
  await page.goto("/configuracion/slack");
  await expect(page.getByText(/Último error.*ya no reconoce esa URL/)).toBeVisible();

  // Borrar la URL apaga los avisos.
  await page.getByRole("button", { name: "Borrar URL" }).click();
  await expect(page.getByText("Sin conectar")).toBeVisible();
  expect(await db.slackConfig.findUniqueOrThrow({ where: { branchId: BRANCH } })).toMatchObject({ enabled: false, webhookUrl: null });
});
