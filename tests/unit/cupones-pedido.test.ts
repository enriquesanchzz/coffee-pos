import { test } from "node:test";
import assert from "node:assert/strict";
import { Prisma, type BusinessUnit } from "@prisma/client";
import { DiscountError, discountAmountFor, type DiscountLine, type DiscountScope } from "../../lib/discount-rules";
import { acceptedOrderDiscount, acceptedOrderPoints, buildOrderPriceCaps, onlineOrderTotal, takeOrderPrice } from "../../lib/online-order-price";
import { computeReturnRefund } from "../../lib/return-math";
import { buildOrderSlackMessage } from "../../lib/slack-message";

// Cupones en pedidos de la tienda: una sola regla para tienda y caja, y el
// mismo total desde el carrito hasta el ticket.

const D = (n: number) => new Prisma.Decimal(n);
const line = (id: string, price: number, qty = 1, extra: Partial<DiscountLine> = {}): DiscountLine => ({
  productVariantId: id,
  businessUnit: "PET_SHOP",
  unitPrice: D(price),
  variantPrice: D(price),
  lineTotal: D(price * qty),
  discountable: true,
  ...extra,
});
const code = (type: DiscountScope["type"], value: number, scope: { businessUnit?: BusinessUnit; productVariantId?: string } = {}): DiscountScope => ({
  type,
  value: D(value),
  businessUnit: scope.businessUnit ?? null,
  productVariantId: scope.productVariantId ?? null,
});
const amount = (...args: Parameters<typeof discountAmountFor>) => discountAmountFor(...args).toNumber();

test("porcentaje, monto fijo y precio final, a centavos", () => {
  assert.equal(amount(code("PORCENTAJE", 10), [line("a", 349.5)]), 34.95);
  assert.equal(amount(code("PORCENTAJE", 15), [line("a", 33.33)]), 5);
  assert.equal(amount(code("MONTO_FIJO", 50), [line("a", 100, 2)]), 50);
  assert.equal(amount(code("PRECIO_FINAL", 150), [line("a", 100, 2)]), 50);
});

test("ni el envío ni una línea con promoción reciben el descuento", () => {
  const lines = [line("collar", 200), line("oferta", 80, 1, { discountable: false }), line("envio", 60, 1, { isDelivery: true })];
  assert.equal(amount(code("PORCENTAJE", 10), lines), 20);
  assert.throws(() => amount(code("PORCENTAJE", 10), lines.slice(1), "tienda"), /ya traen promoción/);
});

test("alcance: solo su negocio, o una pieza de su producto", () => {
  const lines = [line("collar", 200, 2), line("latte", 60, 1, { businessUnit: "CAFE" })];
  assert.equal(amount(code("PORCENTAJE", 10, { businessUnit: "CAFE" }), lines), 6);
  assert.throws(() => amount(code("PORCENTAJE", 10, { businessUnit: "CAFE" }), [lines[0]], "tienda"), /solo para productos de Cafetería/);
  // Producto gratis: una sola pieza, sin sus extras.
  assert.equal(amount(code("MONTO_FIJO", 0, { productVariantId: "collar" }), lines), 200);
  assert.equal(amount(code("MONTO_FIJO", 0, { productVariantId: "x" }), [line("x", 75, 1, { variantPrice: D(60) })]), 60);
  assert.throws(() => amount(code("MONTO_FIJO", 0, { productVariantId: "otro" }), lines, "tienda", "Hueso"), /es para Hueso: agrégalo a tu carrito/);
});

test("nunca descuenta más de lo que cuesta", () => {
  assert.throws(() => amount(code("MONTO_FIJO", 500), [line("a", 100)], "tienda"), DiscountError);
});

test("total del pedido: el descuento no toca el envío", () => {
  assert.equal(onlineOrderTotal({ subtotal: 349.5, discountTotal: 34.95, deliveryFee: 60 }), 374.55);
  assert.equal(onlineOrderTotal({ subtotal: D(200), discountTotal: D(0), deliveryFee: D(0) }), 200);
});

test("en caja, un pedido con cupón se cobra al precio aceptado aunque baje", () => {
  const items = [{ productVariantId: "a", unitPrice: 100, quantity: 2 }];
  assert.equal(takeOrderPrice(buildOrderPriceCaps(items, true), "a", 2, 80, true), 100);
  assert.equal(takeOrderPrice(buildOrderPriceCaps(items, true), "a", 2, 120, true), 100);
  // Sin cupón sigue igual que antes: el más bajo de los dos.
  assert.equal(takeOrderPrice(buildOrderPriceCaps(items), "a", 2, 80, true), 80);
});

test("descuento del pedido al entregarlo: completo, con piezas de menos y con piezas agregadas", () => {
  const items = [
    { productVariantId: "a", unitPrice: 100, quantity: 2, eligible: true },
    { productVariantId: "oferta", unitPrice: 50, quantity: 1, eligible: false },
  ];
  const sold = (a: number, oferta = 1) => [{ productVariantId: "a", quantity: a }, { productVariantId: "oferta", quantity: oferta }];
  assert.equal(acceptedOrderDiscount(20, items, sold(2)), 20);
  assert.equal(acceptedOrderDiscount(20, items, [...sold(2), { productVariantId: "extra", quantity: 3 }]), 20);
  assert.equal(acceptedOrderDiscount(20, items, sold(2, 0)), 20);
  assert.equal(acceptedOrderDiscount(20, items, sold(1)), 10);
  assert.equal(acceptedOrderDiscount(20, items, sold(0)), 0);
  // Producto gratis: todo o nada.
  assert.equal(acceptedOrderDiscount(100, items, sold(1), "a"), 100);
  assert.equal(acceptedOrderDiscount(100, items, sold(0), "a"), 0);
});

test("devolución de un pedido con cupón y envío: la pieza regresa lo que se pagó por ella", () => {
  const items = [
    { id: "collar", quantity: 1, lineTotal: 200, returnedBefore: 0, returnable: true },
    { id: "envio", quantity: 1, lineTotal: 60, returnedBefore: 0, returnable: false, undiscounted: true },
  ];
  const refund = computeReturnRefund({
    saleTotal: 240,
    saleSubtotal: 260,
    alreadyRefunded: 0,
    items,
    request: [{ saleItemId: "collar", quantity: 1 }],
  });
  assert.equal(refund.total, 180);
});

test("Slack dice el descuento y el mismo total", () => {
  const msg = buildOrderSlackMessage(
    {
      folio: "PDP-1003",
      name: "Ana",
      phone: "3311112222",
      fulfillment: "ENVIO",
      address: "Calle 5",
      notes: null,
      subtotal: 200,
      discount: 20,
      deliveryFee: 60,
      items: [{ productName: "Cama", variantName: "Única", quantity: 1, unitPrice: 200 }],
    },
    "Pata de Perro"
  );
  const all = msg.blocks.map((b) => b.text?.text ?? "").join("\n");
  assert.match(all, /^Subtotal \$200\.00 · Descuento −\$20\.00 · Envío \$60\.00 · \*Total \$240\.00\*$/m);
  assert.match(msg.text, /\$240\.00/);
});

test("puntos del pedido: completo no cambia; al quitar piezas, la parte en puntos enteros hacia abajo", () => {
  const items = [
    { productVariantId: "a", unitPrice: 200, quantity: 2, eligible: true },
    { productVariantId: "oferta", unitPrice: 500, quantity: 1, eligible: false },
  ];
  const sold = (a: number, oferta = 1) => [
    { productVariantId: "a", quantity: a },
    { productVariantId: "oferta", quantity: oferta },
  ];
  const held = { points: 15, amount: 15 };
  assert.deepEqual(acceptedOrderPoints(held, items, sold(2)), held);
  // Lo que se agrega en caja o la oferta que se quita no cambian los puntos.
  assert.deepEqual(acceptedOrderPoints(held, items, sold(5, 0)), held);
  assert.deepEqual(acceptedOrderPoints(held, items, sold(1)), { points: 7, amount: 7 });
  assert.deepEqual(acceptedOrderPoints(held, items, sold(0)), { points: 0, amount: 0 });
  // Con otro valor por punto, los pesos salen de los puntos enteros.
  assert.deepEqual(acceptedOrderPoints({ points: 15, amount: 7.5 }, items, sold(1)), { points: 7, amount: 3.5 });
});
