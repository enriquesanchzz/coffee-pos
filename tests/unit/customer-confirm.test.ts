import assert from "node:assert/strict";
import { test } from "node:test";
import { checkCard, checkPhone, phoneDigits, phoneEnding } from "../../lib/customer-confirm";

const PHONE = "3410000101";

test("celular: compara los últimos 10 dígitos, sin espacios ni lada", () => {
  for (const typed of [PHONE, "341 000 0101", "+52 341 000 0101", "52 3410000101", "+521 341 000 0101"]) {
    assert.equal(checkPhone(typed, PHONE), "coincide", typed);
  }
  assert.equal(checkPhone(PHONE, "+52 341 000 0101"), "coincide");
});

test("celular: incompleto no es error; otro número no coincide", () => {
  assert.equal(checkPhone("", PHONE), "incompleto");
  assert.equal(checkPhone("341000010", PHONE), "incompleto");
  assert.equal(checkPhone("+52 341 000 01", PHONE), "incompleto");
  assert.equal(checkPhone("3410000102", PHONE), "no-coincide");
  assert.equal(checkPhone("+52 341 000 0102", PHONE), "no-coincide");
  assert.equal(checkPhone(PHONE, null), "no-coincide");
});

test("un celular registrado incompleto no sirve para confirmar", () => {
  assert.equal(phoneDigits("0101"), null);
  assert.equal(checkPhone("0101", "0101"), "incompleto");
  assert.equal(phoneDigits(null), null);
});

test("en el buscador solo se ve la terminación", () => {
  assert.equal(phoneEnding(PHONE), "··· 01");
  assert.equal(phoneEnding(null), null);
  assert.equal(phoneEnding("01"), null);
});

test("tarjeta: código o enlace del mismo cliente; otra tarjeta y otros QR no", () => {
  const code = "cmabc123XYZ";
  assert.equal(checkCard(code, code), "coincide");
  assert.equal(checkCard(` ${code.toLowerCase()} `, code), "coincide");
  assert.equal(checkCard(`https://patadeperro.club/lealtad/${code}`, code), "coincide");
  assert.equal(checkCard("https://patadeperro.club/lealtad/cmotro99999", code), "otro-cliente");
  assert.equal(checkCard("cmotro99999", null), "otro-cliente");
  assert.equal(checkCard("WIFI:S:Cafe;T:WPA;P:1234;;", code), "otra-cosa");
  assert.equal(checkCard("https://example.com/menu", code), "otra-cosa");
});
