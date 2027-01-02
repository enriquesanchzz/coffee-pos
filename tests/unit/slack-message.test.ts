import { test } from "node:test";
import assert from "node:assert/strict";
import { buildOrderSlackMessage, formatPhoneMx, isSlackWebhookUrl, slackEscape } from "../../lib/slack-message";

test("solo acepta URLs de Incoming Webhook de Slack", () => {
  assert.equal(isSlackWebhookUrl("https://hooks.slack.com/services/T01ABC/B02DEF/xyzXYZ123"), true);
  assert.equal(isSlackWebhookUrl("  https://hooks.slack.com/services/T01ABC/B02DEF/xyzXYZ123  "), true);
  assert.equal(isSlackWebhookUrl("http://hooks.slack.com/services/T01ABC/B02DEF/xyz"), false);
  assert.equal(isSlackWebhookUrl("https://hooks.slack.com.evil.com/services/T01ABC/B02DEF/xyz"), false);
  assert.equal(isSlackWebhookUrl("https://hooks.slack.com/services/T01ABC/B02DEF/xyz?x=1"), false);
});

test("escapa lo que Slack convertiría en menciones o links", () => {
  assert.equal(slackEscape("A&B <!channel> <@U1>"), "A&amp;B &lt;!channel&gt; &lt;@U1&gt;");
});

test("teléfono de 10 dígitos con espacios", () => {
  assert.equal(formatPhoneMx("3312345678"), "33 1234 5678");
  assert.equal(formatPhoneMx("+52 1 33"), "+52 1 33");
});

test("mensaje de pedido: recoger, sin envío ni notas, variante Única omitida", () => {
  const msg = buildOrderSlackMessage(
    {
      folio: "PDP-1001",
      name: "Ana López",
      phone: "3312345678",
      fulfillment: "RECOGER",
      address: null,
      notes: "  ",
      subtotal: 250,
      deliveryFee: 0,
      items: [
        { productName: "Pelota", variantName: "Única", quantity: 2, unitPrice: 50 },
        { productName: "Arnés", variantName: "Chico", quantity: 1, unitPrice: 150 },
      ],
    },
    "Pata de Perro",
  );
  const all = msg.blocks.map((b) => b.text?.text ?? b.elements?.map((e) => e.text).join(" ")).join("\n");
  assert.match(msg.text, /^Pedido nuevo PDP-1001 — \$250\.00 \(Ana López\)$/);
  assert.match(all, /\*Entrega:\* Recoger en tienda/);
  assert.match(all, /• 2 × Pelota — \$100\.00/);
  assert.match(all, /• 1 × Arnés \(Chico\) — \$150\.00/);
  assert.match(all, /^\*Total \$250\.00\*$/m);
  assert.doesNotMatch(all, /Notas|Subtotal/);
});

test("mensaje de pedido con envío: dirección y desglose", () => {
  const msg = buildOrderSlackMessage(
    {
      folio: "PDP-1002",
      name: "Luis",
      phone: "3311112222",
      fulfillment: "ENVIO",
      address: "Calle 5 #10",
      notes: "Sin timbre",
      subtotal: 1000,
      deliveryFee: 60,
      items: [{ productName: "Cama", variantName: "Grande", quantity: 1, unitPrice: 1000 }],
    },
    "Pata de Perro",
  );
  const all = msg.blocks.map((b) => b.text?.text ?? "").join("\n");
  assert.match(all, /Envío a domicilio\nCalle 5 #10/);
  assert.match(all, /Subtotal \$1,000\.00 · Envío \$60\.00 · \*Total \$1,060\.00\*/);
  assert.match(all, /\*Notas:\* Sin timbre/);
});

test("punto de entrega con día y horario", () => {
  const text = JSON.stringify(
    buildOrderSlackMessage(
      {
        folio: "W-1", name: "Ana", phone: "5512345678", fulfillment: "ENVIO", address: "Punto de entrega: Kiosco", zoneName: "Guzmán",
        point: true, deliveryDate: "2026-12-24", deliveryTime: "10:00-12:00", notes: null, subtotal: 10, deliveryFee: 0, items: [],
      },
      "Tienda"
    )
  );
  assert.match(text, /Envío · Guzmán\\nPunto de entrega: Kiosco\\njueves 24 de diciembre, de 10:00 a 12:00/);
  assert.doesNotMatch(text, /a domicilio/);
});
