import test from "node:test";
import assert from "node:assert/strict";
import { amountDue, isClipCheckoutUrl, readCheckout, type ClipCheckout } from "../../lib/online-payments-shared";
import { buildOrderSlackMessage } from "../../lib/slack-message";
import { payOptionsPhrase } from "../../lib/store-text";
import { diffFields } from "../../lib/audit-shared";

const expected = { amount: 349.9, reference: "PDP-12345" };
const checkout = (over: Partial<ClipCheckout> = {}): ClipCheckout => ({
  status: "CHECKOUT_COMPLETED",
  amount: 349.9,
  currency: "MXN",
  receiptNo: "abc123",
  reference: "PDP-12345",
  ...over,
});

test("readCheckout: pagado solo si monto, moneda y folio coinciden", () => {
  assert.equal(readCheckout(checkout(), expected), "pagado");
  assert.equal(readCheckout(checkout({ reference: null }), expected), "pagado");
  assert.equal(readCheckout(checkout({ amount: 1 }), expected), "revisar");
  assert.equal(readCheckout(checkout({ amount: NaN }), expected), "revisar");
  assert.equal(readCheckout(checkout({ currency: "USD" }), expected), "revisar");
  assert.equal(readCheckout(checkout({ reference: "PDP-99999" }), expected), "revisar");
});

test("readCheckout: vencido, cancelado y lo que todavía no termina", () => {
  assert.equal(readCheckout(checkout({ status: "CHECKOUT_EXPIRED" }), expected), "vencido");
  assert.equal(readCheckout(checkout({ status: "CHECKOUT_CANCELLED" }), expected), "vencido");
  for (const status of ["CHECKOUT_CREATED", "CHECKOUT_PENDING", "", "ALGO_NUEVO"]) {
    assert.equal(readCheckout(checkout({ status }), expected), "esperar");
  }
});

test("amountDue: lo pagado no se vuelve a cobrar", () => {
  assert.equal(amountDue(384, null), 384);
  assert.equal(amountDue(384, { status: "PAGADO", amount: 384 }), 0);
  assert.equal(amountDue(0.3, { status: "PAGADO", amount: 0.1 }), 0.2);
  for (const status of ["PENDIENTE", "VENCIDO", "REEMBOLSANDO", "REEMBOLSADO"] as const) {
    assert.equal(amountDue(384, { status, amount: 384 }), 384);
  }
});

test("isClipCheckoutUrl: solo páginas https de Clip", () => {
  assert.equal(isClipCheckoutUrl("https://pago.clip.mx/abc"), true);
  assert.equal(isClipCheckoutUrl("https://checkout.payclip.com/abc"), true);
  for (const url of ["http://pago.clip.mx/abc", "https://pago.clip.mx.malo.com/", "https://miclip.mx/", "javascript:alert(1)", ""]) {
    assert.equal(isClipCheckoutUrl(url), false, url);
  }
});

test("payOptionsPhrase: agrega 'en línea' a cuándo se paga", () => {
  const pickup = { storePickupEnabled: true, storeDeliveryEnabled: false };
  const both = { storePickupEnabled: true, storeDeliveryEnabled: true };
  assert.equal(payOptionsPhrase(pickup, false), "al recoger");
  assert.equal(payOptionsPhrase(pickup, true), "en línea o al recoger");
  assert.equal(payOptionsPhrase(both, true), "en línea, al recoger o al recibir");
});

test("Slack: el pedido pagado en línea lo dice", () => {
  const order = {
    folio: "PDP-1",
    name: "Ana",
    phone: "3312345678",
    fulfillment: "RECOGER" as const,
    address: null,
    notes: null,
    subtotal: 100,
    deliveryFee: 0,
    items: [{ productName: "Collar", variantName: "Única", quantity: 1, unitPrice: 100 }],
  };
  assert.match(JSON.stringify(buildOrderSlackMessage({ ...order, paidOnline: true }, "Tienda")), /Pagado en línea/);
  assert.doesNotMatch(JSON.stringify(buildOrderSlackMessage(order, "Tienda")), /pagado en línea/i);
});

test("Bitácora: las claves de Clip no se guardan ni cifradas", () => {
  const changes = JSON.stringify(diffFields({ apiKey: null, secretKey: null }, { apiKey: "v1.sellada", secretKey: "v1.sellada" }));
  assert.doesNotMatch(changes, /sellada/);
});
