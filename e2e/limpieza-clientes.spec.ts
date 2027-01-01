import { expect, test } from "@playwright/test";
import { db, loginAdmin } from "./helpers";

// Clientes → Limpieza: fusionar duplicados (todo el historial pasa al que se
// queda), descartar una pareja, importar un CSV y filtrar por etiqueta.
const STAMP = String(Date.now() % 100000000).padStart(8, "0");
const NAME = `Rosa Prueba${STAMP}`;
const phone = (n: number) => `34${STAMP.slice(1)}${n}`;
let keepId = "";
let dropId = "";

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  const keep = await db.customer.create({
    data: {
      name: NAME,
      phone: phone(1),
      loyaltyCard: { create: { stamps: 2 } },
      loyaltyBalances: { create: { program: "CAFE", points: 10, lifetimePoints: 10 } },
    },
  });
  // Un segundo después: el que se queda por omisión es el más antiguo.
  const drop = await db.customer.create({
    data: {
      name: `rosa  PRUEBA${STAMP}`,
      email: `rosa${STAMP}@prueba.com`,
      birthDate: new Date("1990-05-21T00:00:00Z"),
      tags: ["vecina"],
      createdAt: new Date(Date.now() + 1000),
      loyaltyCard: { create: { stamps: 3 } },
      loyaltyBalances: { create: { program: "CAFE", points: 5, lifetimePoints: 5, available: 7 } },
      walletEntries: { create: { program: "CAFE", points: 7, reason: "RECALCULO" } },
      pets: { create: { name: `Firulais${STAMP}` } },
      discountCodes: { create: { code: `BIENV${STAMP}`, type: "PORCENTAJE", value: 10 } },
    },
  });
  keepId = keep.id;
  dropId = drop.id;
});

test("fusionar dos registros de la misma persona", async ({ page }) => {
  await loginAdmin(page);
  await page.goto("/clientes/limpieza");
  const pair = page.getByTestId("duplicate-pair").filter({ hasText: NAME });
  await expect(pair).toContainText("Mismo nombre");
  await expect(pair.getByLabel(`Conservar a ${NAME}`, { exact: true })).toBeChecked();
  await pair.getByRole("button", { name: "Fusionar" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Fusionar" }).click();
  await expect(page.getByText(/quedó dentro de Rosa Prueba/)).toBeVisible();
  await expect(pair).toHaveCount(0);

  const keep = await db.customer.findUniqueOrThrow({
    where: { id: keepId },
    include: { loyaltyCard: true, loyaltyBalances: true, pets: true, discountCodes: true },
  });
  expect(keep.email).toBe(`rosa${STAMP}@prueba.com`);
  expect(keep.birthDate?.toISOString().slice(0, 10)).toBe("1990-05-21");
  expect(keep.tags).toEqual(["vecina"]);
  expect(keep.loyaltyCard?.stamps).toBe(5);
  expect(keep.loyaltyBalances.find((b) => b.program === "CAFE")?.points).toBe(15);
  // El saldo para usar pasa con sus movimientos.
  expect(keep.loyaltyBalances.find((b) => b.program === "CAFE")?.available).toBe(7);
  expect((await db.loyaltyWalletEntry.findMany({ where: { customerId: keepId } })).map((e) => e.points)).toEqual([7]);
  expect(keep.pets.map((p) => p.name)).toEqual([`Firulais${STAMP}`]);
  expect(keep.discountCodes.map((c) => c.code)).toContain(`BIENV${STAMP}`);
  const drop = await db.customer.findUniqueOrThrow({ where: { id: dropId } });
  expect(drop.mergedIntoId).toBe(keepId);
  expect(drop.email).toBeNull();
  expect(await db.auditLog.count({ where: { action: "clientes.fusionar", entityId: keepId } })).toBe(1);

  // La ficha del repetido manda a la del que se quedó, y ya no sale en la lista.
  await page.goto(`/clientes/${dropId}`);
  await expect(page).toHaveURL(new RegExp(`/clientes/${keepId}$`));
  await page.goto(`/clientes?q=${encodeURIComponent(`Prueba${STAMP}`)}`);
  await expect(page.getByText("1 resultado")).toBeVisible();
});

test("no son la misma persona: la pareja deja de salir", async ({ page }) => {
  const name = `Juan Homonimo${STAMP}`;
  const [a, b] = await Promise.all([db.customer.create({ data: { name } }), db.customer.create({ data: { name } })]);
  await loginAdmin(page);
  await page.goto("/clientes/limpieza");
  const pair = page.getByTestId("duplicate-pair").filter({ hasText: name });
  await pair.getByRole("button", { name: "No son la misma persona" }).click();
  await expect(pair).toHaveCount(0);
  expect(await db.customerDuplicateDismissal.count({ where: { pairKey: [a.id, b.id].sort().join("|") } })).toBe(1);
  await page.reload();
  await expect(page.getByTestId("duplicate-pair").filter({ hasText: name })).toHaveCount(0);
});

test("importar un CSV con vista previa y filtrar por etiqueta", async ({ page }) => {
  const tag = `expo${STAMP}`;
  const csv = [
    "Nombre;Teléfono;Email;Cumpleaños",
    `Laura Nueva${STAMP};${phone(7)};;21/05/1991`,
    `Rosa otra vez;${phone(1)};;`,
    `Sin Telefono Bueno${STAMP};123;;`,
  ].join("\n");
  await loginAdmin(page);
  await page.goto("/clientes/limpieza");
  await page.fill("#import-text", csv);
  await page.fill("#import-tags", tag);
  await page.getByRole("button", { name: "Revisar antes de importar" }).click();
  const preview = page.getByTestId("import-preview");
  await expect(preview).toContainText("1 nuevo(s)");
  await expect(preview).toContainText(`Ya existe: ${NAME}`);
  await expect(preview).toContainText("10 dígitos");
  expect(await db.customer.count({ where: { name: `Laura Nueva${STAMP}` } })).toBe(0);
  await preview.getByRole("button", { name: "Importar 2 cliente(s)" }).click();
  await expect(page.getByText("Importados: 1 nuevo(s), 1 actualizado(s).")).toBeVisible();

  const laura = await db.customer.findFirstOrThrow({ where: { name: `Laura Nueva${STAMP}` }, include: { loyaltyCard: true } });
  expect(laura.source).toBe("IMPORTADO");
  expect(laura.tags).toEqual([tag]);
  expect(laura.birthDate?.toISOString().slice(0, 10)).toBe("1991-05-21");
  expect(laura.loyaltyCard).not.toBeNull();
  expect((await db.customer.findUniqueOrThrow({ where: { id: keepId } })).tags).toEqual(["vecina", tag]);

  await page.goto("/clientes");
  await page.getByRole("navigation", { name: "Filtrar por etiqueta" }).getByRole("link", { name: `${tag} · 2` }).click();
  await expect(page.getByText(`2 clientes con la etiqueta “${tag}”`)).toBeVisible();
});

test("etiquetas desde la ficha del cliente", async ({ page }) => {
  await loginAdmin(page);
  await page.goto(`/clientes/${keepId}`);
  await page.getByText("Etiquetas y mayoreo", { exact: true }).click();
  const tags = page.getByTestId("customer-tags");
  await expect(tags).toContainText("vecina");
  await page.getByLabel("Nueva etiqueta").fill("Mayoreo");
  await page.getByRole("button", { name: "Agregar etiqueta" }).click();
  await expect(tags).toContainText("mayoreo");
  await page.getByRole("button", { name: "Quitar etiqueta vecina" }).click();
  await expect(tags).not.toContainText("vecina");
  await expect.poll(async () => (await db.customer.findUniqueOrThrow({ where: { id: keepId } })).tags).toEqual([`expo${STAMP}`, "mayoreo"]);
});
