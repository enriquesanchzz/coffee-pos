import { expect, test } from "@playwright/test";
import { db } from "./helpers";
import { creditExpiry, expireCustomerPoints, expireDuePoints, EXPIRY_NOTE, nextExpiries } from "../lib/loyalty-expiry";
import { DEFAULT_BRANCH_ID as BRANCH } from "../lib/constants";

// Vencimiento de los puntos canjeables (lib/loyalty-expiry.ts): 90 días por
// movimiento, se gastan primero los más viejos.
const RUN = Date.now() % 1000000;
const DAY = 86_400_000;
const ago = (days: number) => new Date(Date.now() - days * DAY);
const ahead = (days: number) => new Date(Date.now() + days * DAY);
const customerIds: string[] = [];

async function customerWith(available: number, lots: { points: number; expiresAt: Date | null; createdAt?: Date }[]) {
  const customer = await db.customer.create({ data: { name: `Vencimiento ${RUN} ${customerIds.length}` } });
  customerIds.push(customer.id);
  await db.loyaltyBalance.create({ data: { customerId: customer.id, program: "PET_SHOP", available } });
  await db.loyaltyWalletEntry.createMany({
    data: lots.map((l) => ({ customerId: customer.id, program: "PET_SHOP" as const, reason: "AJUSTE" as const, note: "e2e", ...l })),
  });
  return customer.id;
}

const available = async (customerId: string) =>
  (await db.loyaltyBalance.findUniqueOrThrow({ where: { customerId_program: { customerId, program: "PET_SHOP" } } })).available;

test.describe.serial("Vencimiento de puntos", () => {
  test.beforeAll(async () => {
    await db.branch.update({ where: { id: BRANCH }, data: { loyaltyPointsValidDays: 90 } });
  });

  test.afterAll(async () => {
    await db.loyaltyWalletEntry.deleteMany({ where: { customerId: { in: customerIds } } });
    await db.loyaltyBalance.deleteMany({ where: { customerId: { in: customerIds } } });
    await db.customer.deleteMany({ where: { id: { in: customerIds } } });
  });

  test("los puntos nuevos vencen a los 90 días", async () => {
    const expiry = await creditExpiry(db);
    expect(Math.round((expiry!.getTime() - Date.now()) / DAY)).toBe(90);
  });

  test("se quita solo lo vencido, una vez, y queda registrado", async () => {
    const id = await customerWith(100, [
      { points: 60, expiresAt: ago(1) },
      { points: 40, expiresAt: ahead(30) },
    ]);
    expect(await db.$transaction((tx) => expireCustomerPoints(tx, id))).toBe(60);
    expect(await available(id)).toBe(40);
    expect(await db.$transaction((tx) => expireCustomerPoints(tx, id))).toBe(0);
    const entry = await db.loyaltyWalletEntry.findFirstOrThrow({ where: { customerId: id, note: EXPIRY_NOTE } });
    expect([entry.points, entry.reason]).toEqual([-60, "AJUSTE"]);
  });

  test("se gastan primero los más viejos: si ya se usaron, no vence nada", async () => {
    // Ganó 100 (ya vencidos) y 50 (vigentes), usó 120: le quedan 30 de los nuevos.
    const id = await customerWith(30, [
      { points: 100, expiresAt: ago(5) },
      { points: 50, expiresAt: ahead(60) },
    ]);
    expect(await db.$transaction((tx) => expireCustomerPoints(tx, id))).toBe(0);
    expect(await available(id)).toBe(30);
  });

  test("un movimiento sin fecha (versión anterior) vence a los 90 días de creado", async () => {
    const id = await customerWith(25, [{ points: 25, expiresAt: null, createdAt: ago(91) }]);
    expect(await db.$transaction((tx) => expireCustomerPoints(tx, id))).toBe(25);
    expect(await available(id)).toBe(0);
  });

  test("la corrida de cada hora vence a quien le toca", async () => {
    const id = await customerWith(10, [{ points: 10, expiresAt: ago(1) }]);
    expect(await expireDuePoints()).toBeGreaterThanOrEqual(10);
    expect(await available(id)).toBe(0);
  });

  test("próximo vencimiento: de lo que queda, lo más viejo", async () => {
    const soon = ahead(10);
    const id = await customerWith(70, [
      { points: 50, expiresAt: soon },
      { points: 50, expiresAt: ahead(80) },
    ]);
    const next = (await nextExpiries(db, id)).PET_SHOP;
    expect(next?.points).toBe(20);
    expect(next?.date.toISOString()).toBe(soon.toISOString());
  });

  test("con 0 días no vence nada", async () => {
    await db.branch.update({ where: { id: BRANCH }, data: { loyaltyPointsValidDays: 0 } });
    try {
      const id = await customerWith(15, [{ points: 15, expiresAt: ago(1) }]);
      expect(await db.$transaction((tx) => expireCustomerPoints(tx, id))).toBe(0);
      expect(await creditExpiry(db)).toBeNull();
    } finally {
      await db.branch.update({ where: { id: BRANCH }, data: { loyaltyPointsValidDays: 90 } });
    }
  });
});
