import assert from "node:assert/strict";
import { test } from "node:test";
import { couponCard } from "../../lib/coupon-label";
import { termsFacts } from "../../lib/store-text";
import { confirmPhoneHref, webSignupsLabel } from "../../lib/web-signups-shared";

test("alerta de registros por confirmar y WhatsApp para preguntar", () => {
  assert.equal(webSignupsLabel(1), "1 cliente por confirmar");
  assert.equal(webSignupsLabel(3), "3 clientes por confirmar");
  const href = confirmPhoneHref({ name: "Ana López", phone: "3312345678" }, "Mi Tienda")!;
  assert.match(href, /^https:\/\/wa\.me\/523312345678\?text=/);
  assert.match(decodeURIComponent(href), /Hola Ana, te registraste en Mi Tienda/);
  assert.equal(confirmPhoneHref({ name: "Ana", phone: "" }, "Mi Tienda"), null);
});

test("cupón en la tarjeta: cantidad y detalle", () => {
  const base = { businessUnit: null, isReusable: false, productVariant: null };
  assert.deepEqual(couponCard({ ...base, code: "BIENVENIDA-ABC123", type: "MONTO_FIJO", value: 20, minPurchase: 400 }), {
    amount: "$20",
    detail: "Regalo de bienvenida, en compras desde $400",
  });
  assert.deepEqual(
    couponCard({ ...base, code: "CUMPLE-1", type: "PORCENTAJE", value: 5, maxDiscount: 30, businessUnit: "PET_SHOP", birthdayGrant: { pet: { name: "Firulais" } } }),
    { amount: "5%", detail: "Regalo de cumpleaños de Firulais en Pet Shop, hasta $30" }
  );
  assert.deepEqual(couponCard({ ...base, code: "X", type: "PORCENTAJE", value: 10, isReusable: true }), {
    amount: "10%",
    detail: "De descuento, en cada compra",
  });
});

test("los cuatro datos de Términos salen de la configuración", () => {
  const s = { storePickupEnabled: false, storeDeliveryEnabled: true, deliveryZones: [{ fee: 35, freeFrom: 1200 }], storeReturnDays: 7 };
  assert.deepEqual(termsFacts(s, false), [
    { big: "7 días", small: "para cambiarlo" },
    { big: "$35", small: "de envío. Gratis desde $1,200" },
    { big: "$0", small: "hasta que lo recibes" },
    { big: "Cancela", small: "sin costo antes de recibir" },
  ]);
  // Con pago en línea no se promete "$0 hasta que lo recibes".
  assert.deepEqual(termsFacts(s, true)[2], { big: "Tú eliges", small: "pagas en línea o al recibir" });
  assert.equal(termsFacts({ ...s, storePickupEnabled: true, storeDeliveryEnabled: false }, false)[1].big, "Recoges");
});
