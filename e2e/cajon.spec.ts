import { expect, test } from "@playwright/test";
import { createServer, type Server } from "node:net";
import { addProduct, db, loginAdmin, loginPin, payExactCash, PIN } from "./helpers";

// Cajón de dinero (lib/cash-drawer.ts): una impresora de tickets falsa
// escucha en 127.0.0.1; se configura en Configuración → Caja y turnos, se
// prueba, se abre sola al cobrar en efectivo y a mano desde Caja (con motivo
// en la Bitácora).
const BRANCH = "branch-principal";
const PULSE = [0x1b, 0x70, 0x00, 0x19, 0xfa];
const STAMP = String(Date.now() % 100000000).padStart(8, "0");
let server: Server;
let port = 0;
let pulses = 0;

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  server = createServer((socket) => {
    const chunks: Buffer[] = [];
    socket.on("data", (d) => chunks.push(d));
    socket.on("end", () => {
      if (Buffer.concat(chunks).equals(Buffer.from(PULSE))) pulses += 1;
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  port = (server.address() as { port: number }).port;
});

test.afterAll(async () => {
  await db.cashDrawerConfig.updateMany({ where: { branchId: BRANCH }, data: { mode: "APAGADO", host: null, lastError: null, lastErrorAt: null } });
  await new Promise((r) => server.close(r));
});

async function expectPulses(n: number) {
  await expect.poll(() => pulses, { timeout: 10_000 }).toBe(n);
}

test("configurar el cajón en red y probarlo", async ({ page }) => {
  await loginAdmin(page);
  await page.goto("/configuracion/caja");
  await page.selectOption("#drawer-mode", "RED");
  await page.fill("#drawer-host", "8.8.8.8");
  await page.fill("#drawer-port", String(port));
  // La tarjeta del cajón es la última de la página.
  const save = page.getByRole("button", { name: "Guardar", exact: true }).last();
  await save.click();
  await expect(page.getByText(/red del negocio/)).toBeVisible();

  await page.fill("#drawer-host", "127.0.0.1");
  await save.click();
  await expect(page.getByRole("button", { name: "Probar: abrir el cajón" })).toBeEnabled();
  await page.getByRole("button", { name: "Probar: abrir el cajón" }).click();
  await expect(page.getByText("Se mandó la señal: el cajón debió abrirse.")).toBeVisible();
  await expectPulses(1);
  await expect(page.getByText(/Última vez que abrió:/)).toBeVisible();

  const audit = await db.auditLog.findFirst({ where: { action: "configuracion.cambiar", summary: { startsWith: "Cajón de dinero" } }, orderBy: { createdAt: "desc" } });
  expect(audit).not.toBeNull();
});

test("se abre solo al cobrar en efectivo", async ({ page }) => {
  await loginPin(page, PIN.ana);
  await addProduct(page, "Latte", ["Chico", "Caliente"]);
  const before = pulses;
  await payExactCash(page);
  await expectPulses(before + 1);
});

test("abrir a mano desde Caja pide motivo y queda en la Bitácora", async ({ page }) => {
  await loginPin(page, PIN.ana);
  await page.goto("/caja");
  await page.getByRole("button", { name: "Abrir cajón" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Abrir cajón" }).click();
  await expect(dialog.getByText(/para qué abres el cajón/)).toBeVisible();
  const before = pulses;
  await page.fill("#drawer-reason", `Dar cambio ${STAMP}`);
  await dialog.getByRole("button", { name: "Abrir cajón" }).click();
  await expect(dialog).toBeHidden();
  await expectPulses(before + 1);
  const log = await db.auditLog.findFirstOrThrow({ where: { action: "caja.cajon", summary: { contains: STAMP } } });
  expect(log.summary).toBe(`Abrió el cajón sin venta: Dar cambio ${STAMP}`);
});

test("si la impresora no responde, se ve el error en Configuración", async ({ page }) => {
  // Puerto donde no escucha nadie.
  const closed = createServer();
  await new Promise<void>((r) => closed.listen(0, "127.0.0.1", r));
  const deadPort = (closed.address() as { port: number }).port;
  await new Promise((r) => closed.close(r));
  await db.cashDrawerConfig.update({ where: { branchId: BRANCH }, data: { port: deadPort } });

  await loginAdmin(page);
  await page.goto("/configuracion/caja");
  await page.getByRole("button", { name: "Probar: abrir el cajón" }).click();
  await expect(page.getByText(/rechazó la conexión/).first()).toBeVisible();
  await page.reload();
  await expect(page.getByText(/Último error .*rechazó la conexión/)).toBeVisible();
});
