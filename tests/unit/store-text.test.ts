import { test } from "node:test";
import assert from "node:assert/strict";
import {
  displayPhone,
  formatDays,
  fulfillmentPhrase,
  openingHours,
  payMomentPhrase,
  paymentMethodsPhrase,
  publicAddress,
  storeFacts,
} from "../../lib/store-text";

// Regla 0 (15/12/2026): los textos del negocio salen de la configuración.

test("días del horario", () => {
  assert.equal(formatDays([1, 2, 3, 4, 5, 6]), "Lunes a sábado");
  assert.equal(formatDays([0, 1, 2, 3, 4, 5, 6]), "Todos los días");
  assert.equal(formatDays([1, 3, 5]), "Lunes, miércoles y viernes");
  assert.equal(formatDays([1, 2, 3, 4, 5, 0]), "Lunes a viernes y domingo");
  assert.equal(formatDays([6, 0]), "Sábado y domingo");
  assert.equal(formatDays([]), "");
});

test("horario armado o texto libre", () => {
  const base = { publicHoursDays: [1, 2, 3, 4, 5, 6], publicHoursOpen: "09:00", publicHoursClose: "21:00", publicHours: "Lun-Sab de 9 a 9" };
  assert.equal(openingHours(base), "Lunes a sábado · 9:00 a 21:00");
  assert.equal(openingHours({ ...base, publicHoursDays: [] }), "Lun-Sab de 9 a 9");
  assert.equal(openingHours({ ...base, publicHoursDays: [], publicHours: null }), null);
});

test("domicilio con ciudad, sin repetirla", () => {
  assert.equal(publicAddress({ publicFullAddress: null, address: "AV JUAREZ 10", publicCity: "Villa Ejemplo" }), "Av Juarez 10, Villa Ejemplo");
  assert.equal(
    publicAddress({ publicFullAddress: "Calle 1, Villa Ejemplo, Jal.", address: "x", publicCity: "Villa Ejemplo" }),
    "Calle 1, Villa Ejemplo, Jal."
  );
  assert.equal(publicAddress({ publicFullAddress: null, address: null, publicCity: "X" }), null);
});

test("entrega: solo lo que está encendido", () => {
  const off = { storePickupEnabled: false, storeDeliveryEnabled: true };
  assert.equal(fulfillmentPhrase(off), "Pide en línea y te lo llevamos a domicilio.");
  assert.doesNotMatch(fulfillmentPhrase(off), /recog/i);
  assert.equal(payMomentPhrase(off), "al recibir");
  assert.equal(payMomentPhrase({ storePickupEnabled: true, storeDeliveryEnabled: true }), "al recoger o al recibir");
  assert.equal(fulfillmentPhrase({ storePickupEnabled: true, storeDeliveryEnabled: false }), "Pide en línea y recoge en tienda.");
});

test("formas de pago y teléfonos", () => {
  assert.equal(paymentMethodsPhrase(["EFECTIVO", "TARJETA", "TRANSFERENCIA"]), "efectivo, tarjeta o transferencia");
  assert.equal(paymentMethodsPhrase(["EFECTIVO", "TRANSFERENCIA"]), "efectivo o transferencia");
  assert.equal(paymentMethodsPhrase(["EFECTIVO"]), "efectivo");
  assert.equal(displayPhone("3331112222"), "333 111 2222");
  assert.equal(displayPhone("+52 333 111 2222"), "333 111 2222");
  assert.equal(displayPhone("123"), "123");
});

test("los tres datos de la portada salen de la configuración", () => {
  const base = { storePickupEnabled: false, storeDeliveryEnabled: true, deliveryZones: [{ fee: 35 }], storeReturnDays: 7 };
  const texts = (s: Partial<typeof base>, online = false) => storeFacts({ ...base, ...s }, online).map((f) => f.text);
  assert.deepEqual(texts({}), ["Pagas al recibir", "A tu casa por $35", "7 días para cambiarlo"]);
  assert.equal(texts({ deliveryZones: [{ fee: 50 }, { fee: 35.5 }] })[1], "Envío desde $35.50");
  assert.equal(texts({ deliveryZones: [{ fee: 0 }] })[1], "Envío gratis");
  assert.deepEqual(texts({ storeDeliveryEnabled: false, storePickupEnabled: true, storeReturnDays: 1 }), [
    "Pagas al recoger",
    "Recoge en tienda",
    "1 día para cambiarlo",
  ]);
  assert.equal(texts({}, true)[0], "Pagas en línea o al recibir");
});
