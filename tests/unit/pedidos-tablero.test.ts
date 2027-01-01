import assert from "node:assert/strict";
import { test } from "node:test";
import { orderChips, sortOpenOrders } from "../../lib/order-board";
import { dueText } from "../../lib/layaways-shared";
import { layawayReminderHref } from "../../lib/sale-whatsapp";
import { openForText } from "../../lib/cash-count";

const TODAY = "2026-12-30";
const order = (id: string, over: Partial<Parameters<typeof orderChips>[0]> = {}) => ({
  id,
  status: "NUEVO" as const,
  fulfillment: "ENVIO" as const,
  deliveryDate: null,
  deliveryFailedAt: null,
  createdAt: "2026-12-29T10:00:00.000Z",
  ...over,
});

test("pedidos por atender: no entregados, atrasados y luego por día de entrega", () => {
  const list = [
    order("viernes", { deliveryDate: "2027-01-01" }),
    order("recoge", { fulfillment: "RECOGER", createdAt: "2026-12-30T10:00:00.000Z" }),
    order("hoy", { deliveryDate: TODAY }),
    order("atrasado", { deliveryDate: "2026-12-28" }),
    order("fallido", { status: "LISTO", deliveryDate: "2026-12-30", deliveryFailedAt: "2026-12-30T18:00:00.000Z" }),
  ];
  assert.deepEqual(
    sortOpenOrders(list, TODAY).map((o) => o.id),
    ["fallido", "atrasado", "hoy", "recoge", "viernes"]
  );
  // No cambia la lista original.
  assert.equal(list[0].id, "viernes");
});

test("etiquetas de cada pedido", () => {
  const labels = (over: Parameters<typeof order>[1]) => orderChips(order("x", over), TODAY).map((c) => c.label);
  assert.deepEqual(labels({ deliveryDate: TODAY }), ["Nuevo", "Entregar hoy"]);
  assert.deepEqual(labels({ deliveryDate: "2026-12-31" }), ["Nuevo", "Entregar mañana"]);
  assert.deepEqual(labels({ status: "LISTO", deliveryDate: "2027-01-02" }), ["Listo para entregar", "Entregar el sáb 2 ene"]);
  assert.deepEqual(labels({ deliveryDate: "2026-12-28" }), ["Nuevo", "Atrasado, era el lun 28 dic"]);
  assert.deepEqual(labels({ fulfillment: "RECOGER" }), ["Nuevo", "Recoge en tienda"]);
  assert.deepEqual(labels({ fulfillment: "RECOGER", status: "LISTO" }), ["Listo para recoger"]);
  assert.deepEqual(labels({ status: "LISTO", deliveryFailedAt: "2026-12-30T18:00:00.000Z" }), ["No se pudo entregar", "Acordar otro día"]);
  assert.deepEqual(labels({ status: "POR_PAGAR" }), ["Esperando pago"]);
});

test("vencimiento del apartado en palabras", () => {
  assert.deepEqual([-2, -1, -0, 1, 3, 4].map(dueText), [
    "Venció hace 2 días",
    "Venció hace 1 día",
    "Vence hoy",
    "Vence en 1 día",
    "Vence en 3 días",
    null,
  ]);
});

test("WhatsApp del apartado: lo que falta; sin teléfono no hay enlace", () => {
  const base = { name: "Laura Méndez", businessName: "Mi tienda", folio: "A-1", items: [{ name: "Casa chica", quantity: 1 }], dueAt: "2026-12-31T18:00:00Z" };
  const text = decodeURIComponent(layawayReminderHref({ ...base, phone: "5512345678", remaining: 219 })!);
  assert.match(text, /^https:\/\/wa\.me\/525512345678\?text=¡Hola, Laura!/);
  assert.match(text, /Te queda por pagar \$219\.00\.\nTu fecha límite es el 31 de diciembre de 2026\./);
  assert.match(decodeURIComponent(layawayReminderHref({ ...base, phone: "5512345678", remaining: 0 })!), /Ya está pagado/);
  assert.equal(layawayReminderHref({ ...base, phone: null, remaining: 219 }), null);
});

test("cuánto lleva abierta la caja", () => {
  assert.deepEqual([1, 26, 48, 340].map(openForText), ["1 hora", "26 horas", "2 días", "14 días"]);
});
