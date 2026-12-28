import { test } from "node:test";
import assert from "node:assert/strict";
import { deliveryFeeFor, deliveryFeeSummary, freeDeliverySummary, zoneLabel, zonesPhrase } from "../../lib/delivery-zones-shared";
import { buildOrderSlackMessage } from "../../lib/slack-message";

test("el envío cuesta lo de la zona, salvo que llegue al envío gratis general", () => {
  assert.equal(deliveryFeeFor(500, 35, 1200), 35);
  assert.equal(deliveryFeeFor(1200, 35, 1200), 0);
  assert.equal(deliveryFeeFor(5000, 70, null), 70);
});

test("la ficha dice 'Envío $X' o 'Envío desde $X' según las zonas", () => {
  assert.deepEqual(deliveryFeeSummary([]), { fee: 0, varies: false });
  assert.deepEqual(deliveryFeeSummary([{ fee: 35 }]), { fee: 35, varies: false });
  assert.deepEqual(deliveryFeeSummary([{ fee: 50 }, { fee: 35 }]), { fee: 35, varies: true });
});

test("las zonas se nombran en una frase corta", () => {
  assert.equal(zonesPhrase([]), null);
  assert.equal(zonesPhrase([{ name: "Centro" }]), "Centro");
  assert.equal(zonesPhrase([{ name: "Centro" }, { name: "Norte" }]), "Centro y Norte");
  assert.equal(zonesPhrase([{ name: "Centro" }, { name: "Norte" }, { name: "Sur" }]), "Centro, Norte y Sur");
  assert.equal(zonesPhrase([{ name: "A" }, { name: "B" }, { name: "C" }, { name: "D" }]), "4 zonas");
});

test("el aviso de Slack dice la zona del envío", () => {
  const msg = buildOrderSlackMessage(
    {
      folio: "PDP-1",
      name: "Ana",
      phone: "3312345678",
      fulfillment: "ENVIO",
      address: "Calle 5",
      zoneName: "Norte",
      notes: null,
      subtotal: 100,
      deliveryFee: 50,
      items: [{ productName: "Collar", variantName: "Única", quantity: 1, unitPrice: 100 }],
    },
    "Pata de Perro"
  );
  assert.match(JSON.stringify(msg.blocks), /Envío a domicilio · Norte\\nCalle 5/);
});

test("'Zona X' sin repetir 'Zona' cuando el nombre ya empieza así", () => {
  assert.equal(zoneLabel("Centro y colonias"), "Zona Centro y colonias");
  assert.equal(zoneLabel("Zona Urbana de Ciudad Guzmán"), "Zona Urbana de Ciudad Guzmán");
  assert.equal(zoneLabel("  zona norte "), "zona norte");
  // "Zonas" o "Zonamérica" no son el prefijo.
  assert.equal(zoneLabel("Zonas altas"), "Zona Zonas altas");
});

test("envío gratis por zona: el más bajo y si cambia entre zonas", () => {
  assert.deepEqual(freeDeliverySummary([]), { from: null, varies: false });
  assert.deepEqual(freeDeliverySummary([{ freeFrom: null }, { freeFrom: null }]), { from: null, varies: false });
  assert.deepEqual(freeDeliverySummary([{ freeFrom: 1200 }, { freeFrom: 1200 }]), { from: 1200, varies: false });
  assert.deepEqual(freeDeliverySummary([{ freeFrom: 1200 }, { freeFrom: 800 }]), { from: 800, varies: true });
  assert.deepEqual(freeDeliverySummary([{ freeFrom: 1200 }, { freeFrom: null }]), { from: 1200, varies: true });
});
