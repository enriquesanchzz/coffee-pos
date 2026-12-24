import { test } from "node:test";
import assert from "node:assert/strict";
import {
  countdownWords,
  flashPrice,
  flashSaleState,
  formatCountdown,
  parseFlashSaleInput,
  remainingUnits,
  windowsOverlap,
} from "../../lib/flash-sales-shared";

const now = new Date("2026-12-24T18:00:00Z");
const h = (n: number) => new Date(now.getTime() + n * 3600000);

test("precio de oferta: pesos enteros, nunca menos de $1", () => {
  assert.equal(flashPrice(180, 20), 144);
  assert.equal(flashPrice(15, 10), 14); // 13.5 → 14
  assert.equal(flashPrice(99.9, 15), 85);
  assert.equal(flashPrice(1, 90), 1);
});

test("estado de la oferta según la hora", () => {
  const sale = { startsAt: h(1), endsAt: h(3), cancelledAt: null };
  assert.equal(flashSaleState(sale, now), "programada");
  assert.equal(flashSaleState(sale, h(1)), "activa");
  assert.equal(flashSaleState(sale, h(3)), "terminada");
  assert.equal(flashSaleState({ ...sale, cancelledAt: now }, h(2)), "cancelada");
});

test("piezas que quedan y cuenta regresiva", () => {
  assert.equal(remainingUnits(null, 40), null);
  assert.equal(remainingUnits(10, 3), 7);
  assert.equal(remainingUnits(10, 12), 0);
  assert.equal(formatCountdown(3 * 3600000 + 14 * 60000 + 5000), "03:14:05");
  assert.equal(formatCountdown(2 * 86400000 + 60000), "2 d 00:01:00");
  assert.equal(formatCountdown(-5), "00:00:00");
  assert.equal(countdownWords(2 * 86400000 + 3 * 3600000 + 14 * 60000), "2 días, 3 horas y 14 minutos");
  assert.equal(countdownWords(45 * 1000), "1 minuto");
  assert.equal(countdownWords(3600000), "1 hora");
});

test("validación de una oferta nueva", () => {
  const base = { name: "  Navidad   peluda ", discountPercent: 20, startsAt: h(-1).toISOString(), endsAt: h(5).toISOString(), productIds: ["a", "a", "b"] };
  const ok = parseFlashSaleInput(base, now);
  assert.equal(ok.name, "Navidad peluda");
  assert.deepEqual(ok.productIds, ["a", "b"]);
  assert.equal(ok.startsAt.getTime(), now.getTime()); // empezó antes: empieza ya
  assert.equal(ok.unitLimit, null);
  assert.equal(parseFlashSaleInput({ ...base, unitLimit: "12" }, now).unitLimit, 12);

  const bad: [Record<string, unknown>, RegExp][] = [
    [{ ...base, name: " " }, /nombre/],
    [{ ...base, discountPercent: 3 }, /5% a 90%/],
    [{ ...base, discountPercent: 12.5 }, /5% a 90%/],
    [{ ...base, endsAt: h(-0.5).toISOString() }, /futuro/],
    [{ ...base, startsAt: h(6).toISOString() }, /después de empezar/],
    [{ ...base, endsAt: h(24 * 15).toISOString() }, /14 días/],
    [{ ...base, unitLimit: 0 }, /1 a 999/],
    [{ ...base, productIds: [] }, /al menos un producto/],
    [{ ...base, startsAt: "mañana" }, /cuándo empieza/],
  ];
  for (const [input, msg] of bad) assert.throws(() => parseFlashSaleInput(input, now), msg);
});

test("ventanas encimadas", () => {
  assert.equal(windowsOverlap(h(0), h(2), h(1), h(3)), true);
  assert.equal(windowsOverlap(h(0), h(2), h(2), h(3)), false);
  assert.equal(windowsOverlap(h(1), h(2), h(0), h(5)), true);
});
