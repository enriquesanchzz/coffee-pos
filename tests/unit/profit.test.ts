import { test } from "node:test";
import assert from "node:assert/strict";
import { buildProfitReport, type ProfitSaleInput } from "@/lib/profit";

// S1 (auditoría 10/12/2026): Utilidad sobre ingresos sin IVA y productos
// sin costo fuera del margen.
const latte = (lineTotal: number, cost: number | null, quantity = 1) => ({
  key: "latte",
  productName: "Latte",
  variantName: "Chico",
  quantity,
  lineTotal,
  cost,
});

test("el margen se calcula sobre ingresos sin IVA", () => {
  // $116 con IVA 16 % incluido = $100 + $16.
  const report = buildProfitReport([{ subtotal: 116, total: 116, taxAmount: 16, items: [latte(116, 40)] }]);
  assert.equal(report.revenue, 100);
  assert.equal(report.taxTotal, 16);
  assert.equal(report.margin, 60);
  assert.equal(report.marginPct, 60);
  assert.equal(report.lines[0].revenue, 100);
});

test("sin desglose de IVA el ingreso es el total", () => {
  const report = buildProfitReport([{ subtotal: 50, total: 50, taxAmount: 0, items: [latte(50, 20)] }]);
  assert.equal(report.revenue, 50);
  assert.equal(report.marginPct, 60);
});

test("el descuento de la venta se reparte entre sus líneas", () => {
  const sale: ProfitSaleInput = {
    subtotal: 200,
    total: 174, // −$26 de descuento
    taxAmount: 24,
    items: [latte(100, 30), { key: "pan", productName: "Pan", variantName: "", quantity: 1, lineTotal: 100, cost: 20 }],
  };
  const report = buildProfitReport([sale]);
  assert.equal(report.revenue, 150);
  // 100 × 150/200 = 75 por línea; la suma cuadra con el total sin IVA.
  assert.deepEqual(report.lines.map((l) => l.revenue).sort(), [75, 75]);
  assert.equal(report.margin, 100);
});

test("productos sin costo van aparte y no inflan el margen", () => {
  const report = buildProfitReport([
    {
      subtotal: 232,
      total: 232,
      taxAmount: 32,
      items: [latte(116, 40), { key: "collar", productName: "Collar", variantName: "M", quantity: 2, lineTotal: 116, cost: null }],
    },
  ]);
  assert.equal(report.revenue, 200);
  assert.equal(report.costedRevenue, 100);
  assert.equal(report.margin, 60);
  assert.equal(report.marginPct, 60);
  assert.equal(report.uncostedRevenue, 100);
  assert.deepEqual(report.uncosted, [
    { productVariantId: "collar", productName: "Collar", variantName: "M", quantitySold: 2, revenue: 100 },
  ]);
  assert.equal(report.lines.length, 1);
});

test("acumula varias ventas del mismo producto", () => {
  const sale = { subtotal: 58, total: 58, taxAmount: 8, items: [latte(58, 15)] };
  const report = buildProfitReport([sale, sale]);
  assert.equal(report.lines[0].quantitySold, 2);
  assert.equal(report.lines[0].revenue, 100);
  assert.equal(report.lines[0].cogs, 30);
});

test("sin ventas no divide entre cero", () => {
  const report = buildProfitReport([]);
  assert.equal(report.marginPct, 0);
  assert.equal(report.revenue, 0);
});
