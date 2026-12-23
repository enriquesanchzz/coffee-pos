import { test } from "node:test";
import assert from "node:assert/strict";
import {
  daysBetweenKeys,
  expiryIssues,
  hasDescription,
  hasPhoto,
  marginIssue,
  marginPercent,
  sortIssues,
} from "../../lib/catalog-quality-shared";

test("margen sobre el precio sin IVA", () => {
  const sinIva = { taxMode: "NINGUNO", taxRatePercent: 16 };
  const conIva = { taxMode: "INCLUIDO", taxRatePercent: 16 };
  assert.equal(marginPercent(100, 60, sinIva), 40);
  // $116 con IVA = $100 sin IVA.
  assert.equal(marginPercent(116, 60, conIva), 40);
  assert.equal(marginPercent(0, 10, sinIva), null);
  assert.equal(marginIssue(marginPercent(90, 95, sinIva)), "margen-negativo");
  assert.equal(marginIssue(marginPercent(100, 85, sinIva)), "margen-bajo");
  assert.equal(marginIssue(marginPercent(100, 80, sinIva)), null);
  assert.equal(marginIssue(null), null);
});

test("foto y descripción", () => {
  assert.equal(hasPhoto({ imageUrl: null, imageUrls: [] }), false);
  assert.equal(hasPhoto({ imageUrl: " ", imageUrls: [] }), false);
  assert.equal(hasPhoto({ imageUrl: null, imageUrls: ["/media/a.webp"] }), true);
  assert.equal(hasDescription({ onlineDescription: "Bonito", keyPoints: [] }), false);
  assert.equal(hasDescription({ onlineDescription: "Collar de nylon ajustable y lavable.", keyPoints: [] }), true);
  assert.equal(hasDescription({ onlineDescription: null, keyPoints: ["Lavable", "Ajustable"] }), true);
});

test("caducidad por lote", () => {
  assert.equal(daysBetweenKeys("2026-12-24", "2027-01-03"), 10);
  const r = expiryIssues(
    [
      { date: "2026-12-20", quantity: 2 },
      { date: "2027-01-10", quantity: 3 },
      { date: "2027-01-05", quantity: 1 },
      { date: "2027-06-01", quantity: 5 },
      { date: null, quantity: 4 },
    ],
    "2026-12-24",
    30
  );
  assert.deepEqual(r, { expired: 2, soon: 4, soonest: "2027-01-05" });
});

test("orden: lo más grave primero", () => {
  const sorted = sortIssues([
    { kind: "sin-foto", productId: "a", productName: "Arnés", detail: "" },
    { kind: "margen-negativo", productId: "b", productName: "Bolsa", detail: "" },
    { kind: "sin-foto", productId: "c", productName: "Abrigo", detail: "" },
  ]);
  assert.deepEqual(sorted.map((i) => i.productId), ["b", "c", "a"]);
});
