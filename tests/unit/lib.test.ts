import { test } from "node:test";
import assert from "node:assert/strict";
import { addDaysToKey, setAppTimeZone, zonedClock, zonedDateKey, zonedEndOfDay, zonedStartOfDay } from "@/lib/time";
import { birthMonthDay, birthdayInYear, isBirthdayOn } from "@/lib/birthday-dates";
import { matchesSearch, normalizeSearch, sortByRelevance } from "@/lib/search";
import { generateInternalEan13, gs1CheckDigit, looksLikeBarcode, normalizeBarcode } from "@/lib/barcode";
import { assertMoney, normalizeEmail, normalizeImageUrl, normalizePhoneMx, normalizeRfc } from "@/lib/validation";
import { resolvePurchasePresentation, roundQty, standardFactor } from "@/lib/units";
import { findAllergyConflicts, normalizeAllergenTags } from "@/lib/allergens";
import { expirySummary, lotStatus } from "@/lib/pet-expiry";

// Pruebas de lib/ (auditoría del sistema 10/12/2026): funciones puras que
// usan el POS, la tienda y los reportes. 19 pruebas.

// ---- Tiempo (zona de la sucursal) ------------------------------------
setAppTimeZone("America/Mexico_City");

test("tiempo: una venta de la noche cuenta para su día en la sucursal, no el de UTC", () => {
  // 23:30 del 10 de dic. en Guadalajara = 05:30 UTC del 11.
  const sale = new Date("2026-12-11T05:30:00Z");
  assert.equal(zonedDateKey(sale), "2026-12-10");
  assert.deepEqual(zonedClock(sale), { hour: 23, minute: 30, weekday: 4 });
});

test("tiempo: inicio y fin del día en la sucursal (UTC−6, sin horario de verano)", () => {
  assert.equal(zonedStartOfDay("2026-12-10").toISOString(), "2026-12-10T06:00:00.000Z");
  assert.equal(zonedEndOfDay("2026-12-10").toISOString(), "2026-12-11T05:59:59.999Z");
});

test("tiempo: sumar días cruza meses, años y el 29 de febrero", () => {
  assert.equal(addDaysToKey("2026-12-31", 1), "2027-01-01");
  assert.equal(addDaysToKey("2028-02-28", 1), "2028-02-29");
  assert.equal(addDaysToKey("2026-03-01", -1), "2026-02-28");
  assert.equal(addDaysToKey("2026-12-10", -30), "2026-11-10");
});

// ---- Cumpleaños --------------------------------------------------------
test("cumpleaños: se lee el día guardado (UTC), no la hora local", () => {
  const birth = new Date("1990-07-04T00:00:00Z");
  assert.equal(birthMonthDay(birth), "07-04");
  assert.equal(isBirthdayOn(birth, "2026-07-04"), true);
  assert.equal(isBirthdayOn(birth, "2026-07-03"), false);
  assert.equal(isBirthdayOn(null, "2026-07-04"), false);
});

test("cumpleaños: el 29 de febrero se festeja el 28 en años no bisiestos", () => {
  assert.equal(birthdayInYear("02-29", 2027), "2027-02-28");
  assert.equal(birthdayInYear("02-29", 2028), "2028-02-29");
  assert.equal(isBirthdayOn("2000-02-29", "2026-02-28"), true);
});

// ---- Búsqueda ----------------------------------------------------------
test("búsqueda: sin acentos ni mayúsculas, también por categoría", () => {
  assert.equal(normalizeSearch("  Café FRÍO "), "cafe frio");
  assert.equal(matchesSearch("cafe frio", "Americano", "Café frío"), true);
  assert.equal(matchesSearch("pan", "Latte", null, undefined), false);
});

test("búsqueda: primero el nombre exacto y luego el que empieza igual", () => {
  const names = ["Café Espresso Romano", "Espresso doble", "Espresso"];
  assert.deepEqual(sortByRelevance("espresso", names, (n) => n), ["Espresso", "Espresso doble", "Café Espresso Romano"]);
});

// ---- Códigos de barras ------------------------------------------------
test("códigos de barras: dígito verificador GS1", () => {
  assert.equal(gs1CheckDigit("400638133393"), 1); // EAN-13 4006381333931
  assert.equal(gs1CheckDigit("7501055"), 3); // EAN-8 75010553
});

test("códigos de barras: los internos empiezan con 20 y son EAN-13 válidos", () => {
  let n = 0;
  const code = generateInternalEan13(() => (n++ % 10) / 10);
  assert.match(code, /^20\d{11}$/);
  assert.deepEqual(normalizeBarcode(code), { code, error: null });
});

test("códigos de barras: se limpia lo capturado y se rechaza un verificador incorrecto", () => {
  assert.deepEqual(normalizeBarcode(" 4006381 333931 "), { code: "4006381333931", error: null });
  assert.equal(normalizeBarcode("4006381333932").code, null);
  assert.match(normalizeBarcode("ab").error ?? "", /4 a 32/);
  assert.deepEqual(normalizeBarcode(""), { code: null, error: null });
  assert.equal(looksLikeBarcode("4006381333931"), true);
  assert.equal(looksLikeBarcode("latte"), false);
});

// ---- Validaciones -----------------------------------------------------
test("validaciones: teléfono de México a 10 dígitos", () => {
  assert.equal(normalizePhoneMx("(33) 1234-5678"), "3312345678");
  assert.equal(normalizePhoneMx("+52 33 1234 5678"), "3312345678");
  assert.equal(normalizePhoneMx("523312345678"), "3312345678");
  assert.equal(normalizePhoneMx("  "), null);
  assert.throws(() => normalizePhoneMx("12345", "Tu teléfono"), /Tu teléfono debe tener 10 dígitos/);
});

test("validaciones: email en minúsculas o error", () => {
  assert.equal(normalizeEmail(" Ana@Nomada.Cafe "), "ana@nomada.cafe");
  assert.equal(normalizeEmail(""), null);
  assert.throws(() => normalizeEmail("ana@"), /no es válido/);
});

test("validaciones: montos sin negativos y con tope", () => {
  assert.doesNotThrow(() => assertMoney(0, "El precio"));
  assert.doesNotThrow(() => assertMoney(null, "El precio"));
  assert.throws(() => assertMoney(-1, "El precio"), /mayor o igual a cero/);
  assert.throws(() => assertMoney(0, "El precio", { allowZero: false }), /mayor a cero/);
  assert.throws(() => assertMoney(60_000, "El precio"), /no puede ser mayor/);
});

test("validaciones: RFC y fotos", () => {
  assert.equal(normalizeRfc("xaxx-010101-000"), "XAXX010101000");
  assert.throws(() => normalizeRfc("ABC"), /formato válido/);
  const media = "/media/123e4567-e89b-12d3-a456-426614174000.webp";
  assert.equal(normalizeImageUrl(media), media);
  assert.equal(normalizeImageUrl(""), null);
  assert.throws(() => normalizeImageUrl("foto.jpg"), /https:\/\//);
});

// ---- Unidades ---------------------------------------------------------
test("unidades: conversiones estándar", () => {
  assert.equal(standardFactor("L", "ML"), 1000);
  assert.equal(standardFactor("KG", "G"), 1000);
  assert.equal(standardFactor("G", "G"), 1);
  assert.equal(standardFactor("ML", "G"), null);
  assert.equal(roundQty(1000 / 18), 55.5556);
});

test("unidades: presentación de compra (explícita, estándar o ninguna)", () => {
  const base = { purchasePresentationName: null, purchasePresentationSize: null };
  assert.deepEqual(
    resolvePurchasePresentation({ baseUnit: "ML", purchaseUnit: "ML", purchasePresentationName: "Caja 12 L", purchasePresentationSize: 12000 }),
    { name: "Caja 12 L", size: 12000 }
  );
  assert.deepEqual(resolvePurchasePresentation({ baseUnit: "ML", purchaseUnit: "L", ...base }), { name: "L", size: 1000 });
  assert.equal(resolvePurchasePresentation({ baseUnit: "PIEZA", purchaseUnit: "PIEZA", ...base }), null);
});

// ---- Alergias ---------------------------------------------------------
test("alergias: minúsculas, sin vacíos ni repetidos aunque cambien los acentos", () => {
  assert.deepEqual(normalizeAllergenTags([" Pollo ", "lácteos", "LACTEOS", ""]), ["pollo", "lácteos"]);
  assert.deepEqual(normalizeAllergenTags(undefined), []);
  assert.throws(() => normalizeAllergenTags("pollo"), /formato inválido/);
  assert.throws(() => normalizeAllergenTags(["x".repeat(41)]), /demasiado largo/);
});

test("alergias: avisa qué mascota es alérgica a qué producto de la cuenta", () => {
  const conflicts = findAllergyConflicts(
    [
      { name: "Firulais", allergies: ["pollo"] },
      { name: "Michi", allergies: [] },
    ],
    [
      { key: "a", productName: "Croquetas de pollo", allergenTags: ["Pollo", "granos"] },
      { key: "b", productName: "Collar", allergenTags: [] },
    ]
  );
  assert.deepEqual(conflicts, [{ key: "a", productName: "Croquetas de pollo", petName: "Firulais", allergens: ["pollo"] }]);
});

// ---- Caducidad --------------------------------------------------------
test("caducidad: vencido, pronto (30 días), ok y sin fecha", () => {
  const today = "2026-12-10";
  assert.equal(lotStatus("2026-12-09", today), "vencido");
  assert.equal(lotStatus("2027-01-09", today), "pronto");
  assert.equal(lotStatus("2027-01-10", today), "ok");
  assert.equal(lotStatus(null, today), "sin-fecha");
  assert.deepEqual(
    expirySummary(
      [
        { date: "2026-12-01", quantity: 2 },
        { date: "2026-12-20", quantity: 3 },
        { date: "2027-06-01", quantity: 5 },
        { date: "2026-12-15", quantity: 0 },
        { date: null, quantity: 4 },
      ],
      today
    ),
    { expired: 2, soon: 3, nextDate: "2026-12-20" }
  );
});
