import { test } from "node:test";
import assert from "node:assert/strict";
import { computeReturnRefund, netOfReturns } from "../../lib/return-math";

// Devoluciones y cambios en caja (actions/pos.ts createSaleReturn).

const items = [
  { id: "collar", quantity: 2, lineTotal: 200, returnedBefore: 0, returnable: true },
  { id: "correa", quantity: 1, lineTotal: 100, returnedBefore: 0, returnable: true },
];

test("devolución sin descuento: regresa el precio de las piezas", () => {
  const r = computeReturnRefund({ saleTotal: 300, saleSubtotal: 300, alreadyRefunded: 0, items, request: [{ saleItemId: "collar", quantity: 1 }] });
  assert.equal(r.total, 100);
  assert.equal(r.completesSale, false);
});

test("con descuento de la venta, cada pieza regresa su parte (10% menos)", () => {
  const r = computeReturnRefund({ saleTotal: 270, saleSubtotal: 300, alreadyRefunded: 0, items, request: [{ saleItemId: "correa", quantity: 1 }] });
  assert.equal(r.total, 90);
});

test("al completar la venta se regresa exactamente lo que faltaba (sin centavos sueltos)", () => {
  const three = [{ id: "a", quantity: 3, lineTotal: 100, returnedBefore: 0, returnable: true }];
  const first = computeReturnRefund({ saleTotal: 100, saleSubtotal: 100, alreadyRefunded: 0, items: three, request: [{ saleItemId: "a", quantity: 1 }] });
  assert.equal(first.total, 33.33);
  const rest = computeReturnRefund({
    saleTotal: 100,
    saleSubtotal: 100,
    alreadyRefunded: first.total,
    items: [{ ...three[0], returnedBefore: 1 }],
    request: [{ saleItemId: "a", quantity: 2 }],
  });
  assert.equal(rest.total, 66.67);
  assert.equal(rest.completesSale, true);
});

test("no deja devolver más piezas de las que quedan ni renglones de otra venta", () => {
  const base = { saleTotal: 300, saleSubtotal: 300, alreadyRefunded: 0 };
  assert.throws(
    () => computeReturnRefund({ ...base, items: [{ ...items[0], returnedBefore: 2 }], request: [{ saleItemId: "collar", quantity: 1 }] }),
    /ya se devolvió completo/
  );
  assert.throws(() => computeReturnRefund({ ...base, items, request: [{ saleItemId: "collar", quantity: 3 }] }), /Solo quedan 2/);
  assert.throws(() => computeReturnRefund({ ...base, items, request: [{ saleItemId: "otro", quantity: 1 }] }), /no es de esta venta/);
  assert.throws(() => computeReturnRefund({ ...base, items, request: [{ saleItemId: "collar", quantity: 1.5 }] }), /no es válida/);
  assert.throws(() => computeReturnRefund({ ...base, items, request: [] }), /al menos una pieza/);
});

test("el envío no se devuelve y la venta con envío nunca reembolsa más de lo cobrado", () => {
  const withDelivery = [...items, { id: "envio", quantity: 1, lineTotal: 35, returnedBefore: 0, returnable: false }];
  assert.throws(
    () => computeReturnRefund({ saleTotal: 335, saleSubtotal: 335, alreadyRefunded: 0, items: withDelivery, request: [{ saleItemId: "envio", quantity: 1 }] }),
    /no se puede devolver/
  );
  const all = computeReturnRefund({
    saleTotal: 335,
    saleSubtotal: 335,
    alreadyRefunded: 0,
    items: withDelivery,
    request: [
      { saleItemId: "collar", quantity: 2 },
      { saleItemId: "correa", quantity: 1 },
    ],
  });
  assert.equal(all.total, 300);
  assert.equal(all.completesSale, false);
});

test("reportes: la venta se ve sin lo devuelto", () => {
  const net = netOfReturns(
    { total: 300, items: [{ id: "collar", quantity: 2, lineTotal: 200 }, { id: "correa", quantity: 1, lineTotal: 100 }] },
    [{ refundAmount: 100, items: [{ saleItemId: "collar", quantity: 1 }] }]
  );
  assert.equal(net.total, 200);
  assert.equal(net.fullyReturned, false);
  assert.deepEqual(net.items.map((i) => [i.netQuantity, i.netLineTotal]), [[1, 100], [1, 100]]);
  const all = netOfReturns({ total: 100, items: [{ id: "a", quantity: 1, lineTotal: 100 }] }, [
    { refundAmount: 100, items: [{ saleItemId: "a", quantity: 1 }] },
  ]);
  assert.equal(all.fullyReturned, true);
});
