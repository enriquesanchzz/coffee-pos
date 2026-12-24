import { test } from "node:test";
import assert from "node:assert/strict";
import {
  cleanMessage,
  describeConsoleArgs,
  fingerprintKey,
  firstAppFrame,
  normalizeForFingerprint,
  redact,
  shouldIgnore,
  sourceFromContext,
  sourceFromRequest,
  timesLabel,
} from "../../lib/error-log-shared";

test("quita contraseñas, tokens, correos y teléfonos", () => {
  assert.equal(redact("postgresql://pos:Sup3r@localhost:5432/db"), "postgresql://•••@localhost:5432/db");
  assert.equal(redact("Authorization: Bearer abc.def-123"), "Authorization: Bearer •••");
  assert.equal(redact('{"token":"xyz123","otro":1}'), '{"token":"•••","otro":1}');
  assert.equal(redact("api_key=AAA&x=1"), "api_key=•••&x=1");
  assert.equal(redact("cliente ana@example.com"), "cliente •••@•••");
  assert.equal(redact("tel 33 1234 5678 y +52 1 33-1234-5678"), "tel ••• y •••");
  assert.equal(redact("venta 12345 de $450.00"), "venta 12345 de $450.00");
});

test("mensajes recortados y nunca vacíos", () => {
  assert.equal(cleanMessage("   "), "(sin mensaje)");
  const long = cleanMessage("x".repeat(2000));
  assert.equal(long.length, 600);
  assert.ok(long.endsWith("…"));
});

test("mismo error con distintos ids o números se agrupa", () => {
  const a = normalizeForFingerprint('Venta clx0a1b2c3d4e5f6g7h8i9j0 no encontrada (intento 3) "Ana"');
  const b = normalizeForFingerprint('Venta clz9y8x7w6v5u4t3s2r1q0p9 no encontrada (intento 12) "Luis"');
  assert.equal(a, b);
  assert.notEqual(normalizeForFingerprint("No hay turno abierto"), normalizeForFingerprint("No hay caja"));
});

test("primer renglón del stack que es del proyecto", () => {
  const stack = [
    "TypeError: x is undefined",
    "    at Object.run (node:internal/process:1:1)",
    "    at foo (/home/pos/node_modules/next/dist/x.js:10:2)",
    "    at createSale (/home/pos/.next/server/chunks/123.js:45:9)",
  ].join("\n");
  assert.equal(firstAppFrame(stack), "at createSale (.next/server/chunks/123.js");
  assert.equal(firstAppFrame(null), "");
  const k1 = fingerprintKey({ source: "ACCION", context: "[acción] createSale", message: "x 1", stack });
  const k2 = fingerprintKey({ source: "ACCION", context: "[acción] createSale", message: "x 2", stack });
  assert.equal(k1, k2);
  assert.notEqual(k1, fingerprintKey({ source: "TAREA", context: "[acción] createSale", message: "x 1", stack }));
});

test("lee los argumentos de console.error", () => {
  const err = new Error("timeout");
  const d = describeConsoleArgs(["[whatsapp] pedido RECIBIDO", err])!;
  assert.equal(d.context, "[whatsapp] pedido RECIBIDO");
  assert.equal(d.message, "timeout");
  assert.equal(d.error, err);
  assert.equal(sourceFromContext(d.context), "TAREA");

  const t = describeConsoleArgs(["[acción] en /pos:", new TypeError("boom")])!;
  assert.equal(t.context, "[acción] en /pos");
  assert.equal(t.message, "TypeError: boom");
  assert.equal(sourceFromContext(t.context), "ACCION");

  const s = describeConsoleArgs(["[cajón] No respondió la impresora"])!;
  assert.equal(s.context, "[cajón]");
  assert.equal(s.message, "No respondió la impresora");

  const plain = describeConsoleArgs(["pedido en línea", new Error("x")])!;
  assert.equal(sourceFromContext(plain.context), "SERVIDOR");

  const withCause = describeConsoleArgs([new Error("falló", { cause: new Error("ECONNREFUSED") })])!;
  assert.equal(withCause.message, "falló (causa: ECONNREFUSED)");
  assert.equal(describeConsoleArgs([]), null);
});

test("ignora ruido que no es un error del sistema", () => {
  assert.ok(shouldIgnore(describeConsoleArgs(["prisma:error Invalid invocation"])!));
  assert.ok(shouldIgnore(describeConsoleArgs([new Error("NEXT_REDIRECT")])!));
  assert.ok(shouldIgnore(describeConsoleArgs(["[registro de errores] no se pudo guardar:", "x"])!));
  assert.ok(!shouldIgnore(describeConsoleArgs(["[whatsapp] x", new Error("y")])!));
});

test("origen por tipo de petición", () => {
  assert.equal(sourceFromRequest("render", "/ventas"), "PAGINA");
  assert.equal(sourceFromRequest("route", "/lealtad/icono/192"), "API");
  assert.equal(sourceFromRequest("render", "/api/x"), "API");
  assert.equal(sourceFromRequest("action", "/pos"), "ACCION");
  assert.equal(timesLabel(1), "1 vez");
  assert.equal(timesLabel(1200), "1,200 veces");
});
