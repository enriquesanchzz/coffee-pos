import { test } from "node:test";
import assert from "node:assert/strict";
import { isCashKey, pressCashKey } from "@/lib/cash-keypad";
import { saleWhatsAppHref } from "@/lib/sale-whatsapp";

const type = (keys: string, start = "", preset = false) =>
  [...keys].reduce((acc, key) => ({ value: pressCashKey(acc.value, key, acc.preset), preset: false }), { value: start, preset }).value;

test("teclado del cobro: cifras, centavos y borrar", () => {
  assert.equal(type("500"), "500");
  assert.equal(type("05"), "5");
  assert.equal(type("12.345"), "12.34");
  assert.equal(type(".5"), "0.5");
  assert.equal(type("1.2.3"), "1.23");
  assert.equal(type("12345678"), "123456");
  assert.equal(pressCashKey("500", "Backspace"), "50");
  assert.equal(pressCashKey("", "Backspace"), "");
});

test("teclado del cobro: después de Exacto la cifra empieza de nuevo", () => {
  assert.equal(pressCashKey("27.00", "5", true), "5");
  assert.equal(pressCashKey("27.00", "Backspace", true), "");
});

test("teclado del cobro: solo cifras, punto y retroceso", () => {
  assert.equal(["0", "9", ".", "Backspace"].every(isCashKey), true);
  assert.equal(["a", "Enter", "-", "F2"].some(isCashKey), false);
});

test("WhatsApp de la venta: folio, productos y total, sin enlaces internos", () => {
  const sale = { businessName: "Pata", folio: "ABC", items: [{ name: "Latte · Chico", quantity: 2 }], total: 90 };
  const href = saleWhatsAppHref({ ...sale, phone: "55 1234 5678" });
  assert.ok(href?.startsWith("https://wa.me/525512345678?text="));
  const text = decodeURIComponent(href!.split("text=")[1]);
  assert.match(text, /Folio ABC/);
  assert.match(text, /2 × Latte · Chico/);
  assert.match(text, /Total \$90\.00/);
  assert.doesNotMatch(text, /http|\/pos/);
  assert.equal(saleWhatsAppHref({ ...sale, phone: null }), null);
  assert.equal(saleWhatsAppHref({ ...sale, phone: "123" }), null);
});
