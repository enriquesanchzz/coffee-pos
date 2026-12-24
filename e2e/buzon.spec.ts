import { createServer, type Server } from "node:http";
import { expect, test } from "@playwright/test";
import { db, loginAdmin } from "./helpers";
import { PUBLIC_PORT, SLACK_MOCK_PORT } from "../playwright.config";

// Buzón de quejas y sugerencias: el cliente escribe por la puerta pública
// (/tienda/buzon), llega aviso a Slack, y se atiende en Clientes → Buzón.
const PUBLIC = `http://127.0.0.1:${PUBLIC_PORT}`;
const BRANCH = "branch-principal";
const STAMP = String(Date.now() % 100000000).padStart(8, "0");
const WEBHOOK = `https://hooks.slack.com/services/T0E2E/B0BUZON${STAMP}/buzonSecreto${STAMP}`;
const COMPLAINT = `El repartidor llegó una hora tarde ${STAMP}`;
const IDEA = `Pongan más mesas afuera ${STAMP}`;

const posted: string[] = [];
let mock: Server;

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  mock = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      posted.push(body);
      res.end("ok");
    });
  });
  await new Promise<void>((resolve) => mock.listen(SLACK_MOCK_PORT, "127.0.0.1", resolve));
  await db.slackConfig.upsert({
    where: { branchId: BRANCH },
    update: { enabled: true, webhookUrl: WEBHOOK },
    create: { branchId: BRANCH, enabled: true, webhookUrl: WEBHOOK },
  });
});

test.afterAll(async () => {
  await db.slackConfig.updateMany({ data: { enabled: false, webhookUrl: null, lastSentAt: null, lastError: null, lastErrorAt: null } });
  await new Promise((resolve) => mock.close(resolve));
});

test("el cliente deja una sugerencia anónima y una queja con WhatsApp", async ({ page, request }) => {
  // El link está al pie de las páginas para clientes.
  await page.goto(`${PUBLIC}/privacidad`);
  await page.getByRole("link", { name: "Quejas y sugerencias" }).click();
  await expect(page.getByRole("heading", { name: "Quejas y sugerencias" })).toBeVisible();

  // Sugerencia sin contacto.
  const form = page.getByTestId("buzon-form");
  await form.getByRole("button", { name: "Sugerencia" }).click();
  await expect(form.getByRole("button", { name: "Sugerencia" })).toHaveAttribute("aria-pressed", "true");
  await form.getByLabel("¿De qué se trata?").selectOption({ label: "Cafetería" });
  await form.getByLabel("Tu mensaje").fill("corto");
  await form.getByLabel(/Quiero que me respondan/).uncheck();
  await expect(form.getByLabel("Tu WhatsApp")).toHaveCount(0);
  await form.getByRole("button", { name: "Enviar" }).click();
  await expect(form.getByText(/Cuéntanos un poco más/)).toBeVisible();
  await form.getByLabel("Tu mensaje").fill(IDEA);
  await form.getByRole("button", { name: "Enviar" }).click();
  await expect(page.getByTestId("buzon-listo")).toHaveText("¡Gracias! Recibimos tu mensaje.");

  // Queja con WhatsApp y número de pedido.
  await page.reload();
  await form.getByRole("button", { name: "Queja" }).click();
  await form.getByLabel("¿De qué se trata?").selectOption({ label: "Entrega o recolección" });
  await form.getByLabel("Tu mensaje").fill(COMPLAINT);
  await form.getByLabel("Número de pedido (opcional)").fill("web-0042");
  await form.getByLabel("Tu nombre", { exact: true }).fill("Rosa Buzón");
  await form.getByLabel("Tu WhatsApp").fill("341 555 0199");
  await form.getByRole("button", { name: "Enviar" }).click();
  await expect(page.getByTestId("buzon-listo")).toContainText("Te escribimos por WhatsApp");

  const idea = await db.feedback.findFirstOrThrow({ where: { message: IDEA } });
  expect([idea.kind, idea.topic, idea.name, idea.phone, idea.status]).toEqual(["SUGERENCIA", "CAFETERIA", null, null, "NUEVO"]);
  const complaint = await db.feedback.findFirstOrThrow({ where: { message: COMPLAINT } });
  expect([complaint.kind, complaint.topic, complaint.name, complaint.phone, complaint.orderFolio]).toEqual([
    "QUEJA",
    "ENTREGA",
    "Rosa Buzón",
    "3415550199",
    "WEB-0042",
  ]);

  // Aviso al canal de Slack, con el mensaje escapado y sin la URL secreta.
  await expect.poll(() => posted.find((p) => p.includes(STAMP) && p.includes("Queja en el buz")) ?? "").toContain("Rosa Buz");
  expect(posted.join("")).not.toContain(`buzonSecreto${STAMP}`);

  // Un bot (campo trampa lleno) recibe "ok" pero no se guarda nada.
  const bot = await request.post(`${PUBLIC}/api/tienda/buzon`, {
    data: { kind: "SUGERENCIA", topic: "OTRO", message: `Compra seguidores baratos ${STAMP}`, website: "spam.example" },
  });
  expect(bot.ok()).toBeTruthy();
  expect(await db.feedback.count({ where: { message: { contains: `seguidores baratos ${STAMP}` } } })).toBe(0);
});

test("Clientes → Buzón: responder, pedir la nota y resolver", async ({ page }) => {
  const complaint = await db.feedback.findFirstOrThrow({ where: { message: COMPLAINT } });
  await loginAdmin(page);
  await page.goto("/administracion");
  await expect(page.getByTestId("buzon-resumen")).toContainText("queja");
  await page.getByTestId("buzon-resumen").getByRole("link", { name: "Ver buzón" }).click();
  await expect(page.getByRole("heading", { name: "Buzón de quejas y sugerencias" })).toBeVisible();

  const card = page.getByTestId(`buzon-${complaint.id}`);
  await expect(card).toContainText(COMPLAINT);
  await expect(card).toContainText("pedido WEB-0042");
  const reply = card.getByRole("link", { name: "Responder por WhatsApp" });
  await expect(reply).toHaveAttribute("href", /^https:\/\/wa\.me\/523415550199\?text=Hola%20Rosa%2C/);

  // Resolver pide anotar qué se hizo.
  await card.getByRole("button", { name: "Marcar resuelto" }).click();
  await expect(card.getByText("Anota qué se hizo antes de marcarlo resuelto.")).toBeVisible();
  await card.getByRole("button", { name: "En proceso" }).click();
  await expect(card).toContainText("En proceso");
  await card.getByLabel("Qué se hizo").fill("Le hablamos y le mandamos un cupón.");
  await card.getByRole("button", { name: "Marcar resuelto" }).click();
  await expect(card).toHaveCount(0);

  await page.getByRole("link", { name: /^Resueltos/ }).click();
  await expect(page.getByTestId(`buzon-${complaint.id}`)).toContainText("Le hablamos y le mandamos un cupón.");
  const saved = await db.feedback.findUniqueOrThrow({ where: { id: complaint.id } });
  expect(saved.status).toBe("RESUELTO");
  expect(saved.resolvedAt).not.toBeNull();
});
