import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanFeedbackInput, feedbackCounts, feedbackReplyText } from "../../lib/feedback-shared";

const base = { kind: "QUEJA", topic: "ENTREGA", message: "El pedido llegó tarde y frío." };

test("valida tipo, tema y largo del mensaje", () => {
  assert.throws(() => cleanFeedbackInput({ ...base, kind: "OTRA" }), /queja, sugerencia/);
  assert.throws(() => cleanFeedbackInput({ ...base, topic: "X" }), /de qué se trata/);
  assert.throws(() => cleanFeedbackInput({ ...base, message: "  corto " }), /un poco más/);
  assert.throws(() => cleanFeedbackInput({ ...base, message: "a".repeat(1001) }), /muy largo/);
});

test("anónimo, con contacto y folio", () => {
  const anon = cleanFeedbackInput(base);
  assert.deepEqual(
    [anon.name, anon.phone, anon.orderFolio, anon.honeypot],
    [null, "", null, false]
  );
  assert.throws(() => cleanFeedbackInput({ ...base, phone: "3411234567" }), /tu nombre/);
  const full = cleanFeedbackInput({ ...base, name: "  Ana   López ", phone: "341 123 4567", orderFolio: " web-0012 ", website: "" });
  assert.deepEqual([full.name, full.phone, full.orderFolio], ["Ana López", "341 123 4567", "WEB-0012"]);
  assert.throws(() => cleanFeedbackInput({ ...base, orderFolio: "abc$%" }), /número de pedido/);
  assert.equal(cleanFeedbackInput({ ...base, website: "spam" }).honeypot, true);
  // Más de dos saltos de línea seguidos se juntan.
  assert.equal(cleanFeedbackInput({ ...base, message: "Hola\n\n\n\nmundo bonito" }).message, "Hola\n\nmundo bonito");
});

test("texto de respuesta por WhatsApp", () => {
  assert.equal(
    feedbackReplyText({ kind: "QUEJA", name: "Ana López" }, "Nomada"),
    "Hola Ana, te escribimos de Nomada por tu queja en nuestro buzón. Lamentamos lo que pasó, ¿nos cuentas un poco más para resolverlo?"
  );
  assert.match(feedbackReplyText({ kind: "SUGERENCIA", name: null }, "Nomada"), /^Hola, te escribimos de Nomada por tu sugerencia.*!$/);
});

test("conteos", () => {
  assert.deepEqual(
    feedbackCounts([
      { status: "NUEVO", kind: "QUEJA" },
      { status: "EN_PROCESO", kind: "QUEJA" },
      { status: "RESUELTO", kind: "QUEJA" },
      { status: "NUEVO", kind: "SUGERENCIA" },
    ]),
    { NUEVO: 2, EN_PROCESO: 1, RESUELTO: 1, openComplaints: 2 }
  );
});
