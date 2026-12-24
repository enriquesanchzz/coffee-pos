import { test } from "node:test";
import assert from "node:assert/strict";
import {
  cleanCorrectionReason,
  customerCorrectionBlock,
  paymentCorrectionBlock,
  paymentLineBlock,
  planPaymentChanges,
  type CorrectionContext,
} from "../../lib/sale-corrections-shared";

const OK: CorrectionContext = { status: "COMPLETADA", shiftOpen: true, returns: 0, fromOnlineOrder: false, usedCustomerCoupon: false };

test("cuándo se puede corregir la forma de pago", () => {
  assert.equal(paymentCorrectionBlock(OK), null);
  assert.match(paymentCorrectionBlock({ ...OK, shiftOpen: false })!, /turno/);
  assert.match(paymentCorrectionBlock({ ...OK, status: "CANCELADA" })!, /cobradas/);
  // Las devoluciones no impiden corregir el pago.
  assert.equal(paymentCorrectionBlock({ ...OK, returns: 2 }), null);
});

test("cuándo se puede corregir el cliente", () => {
  assert.equal(customerCorrectionBlock(OK), null);
  // El turno cerrado no importa para el cliente.
  assert.equal(customerCorrectionBlock({ ...OK, shiftOpen: false }), null);
  assert.match(customerCorrectionBlock({ ...OK, returns: 1 })!, /devoluciones/);
  assert.match(customerCorrectionBlock({ ...OK, fromOnlineOrder: true })!, /pedido en línea/);
  assert.match(customerCorrectionBlock({ ...OK, usedCustomerCoupon: true })!, /cupón/);
  assert.match(customerCorrectionBlock({ ...OK, status: "ABIERTA" })!, /cobradas/);
});

test("pagos que no se tocan", () => {
  assert.equal(paymentLineBlock({ method: "EFECTIVO", verified: false }), null);
  assert.equal(paymentLineBlock({ method: "VALE", verified: false }), "Pagado con vale");
  assert.equal(paymentLineBlock({ method: "TRANSFERENCIA", verified: true }), "Ya confirmado en Conciliación");
});

test("plan de cambios de pago", () => {
  const payments = [
    { id: "a", method: "EFECTIVO" as const, amount: 120, verified: false },
    { id: "b", method: "TARJETA" as const, amount: 80.5, verified: false },
    { id: "v", method: "VALE" as const, amount: 50, verified: false },
  ];
  const { plan, summary } = planPaymentChanges(payments, [
    { paymentId: "a", method: "TARJETA" },
    { paymentId: "b", method: "TARJETA" },
  ]);
  assert.equal(plan.length, 1);
  assert.equal(summary, "Pago de $120.00: Efectivo → Tarjeta");
  assert.throws(() => planPaymentChanges(payments, [{ paymentId: "b", method: "TARJETA" }]), /ninguna/);
  assert.throws(() => planPaymentChanges(payments, [{ paymentId: "v", method: "EFECTIVO" }]), /vale/);
  assert.throws(() => planPaymentChanges(payments, [{ paymentId: "x", method: "EFECTIVO" }]), /no es de esta venta/);
  assert.throws(
    () => planPaymentChanges(payments, [{ paymentId: "a", method: "VALE" as never }]),
    /efectivo, tarjeta o transferencia/
  );
  assert.throws(
    () =>
      planPaymentChanges(payments, [
        { paymentId: "a", method: "TARJETA" },
        { paymentId: "a", method: "TRANSFERENCIA" },
      ]),
    /repetido/
  );
});

test("motivo", () => {
  assert.equal(cleanCorrectionReason("  Se marcó   efectivo "), "Se marcó efectivo");
  assert.throws(() => cleanCorrectionReason("x"), /motivo/);
  assert.throws(() => cleanCorrectionReason("x".repeat(201)), /200/);
});
