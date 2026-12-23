import { test } from "node:test";
import assert from "node:assert/strict";
import {
  base32Decode,
  base32Encode,
  generateRecoveryCodes,
  generateTotpSecret,
  normalizeRecoveryCode,
  otpauthUrl,
  totpCode,
  totpStep,
  verifyTotp,
} from "../../lib/totp";
import { describeUserAgent } from "../../lib/user-agent";

test("TOTP coincide con los vectores del RFC 6238 (SHA-1)", () => {
  const key = Buffer.from("12345678901234567890");
  const vectors: [number, string][] = [
    [59, "94287082"],
    [1111111109, "07081804"],
    [1111111111, "14050471"],
    [1234567890, "89005924"],
    [2000000000, "69279037"],
    [20000000000, "65353130"],
  ];
  for (const [seconds, expected] of vectors) {
    assert.equal(totpCode(key, Math.floor(seconds / 30), 8), expected);
  }
});

test("base32 ida y vuelta, y la clave generada es de 160 bits", () => {
  const bytes = Buffer.from("hola café ☕");
  assert.deepEqual(base32Decode(base32Encode(bytes)), bytes);
  assert.equal(base32Encode(Buffer.from("12345678901234567890")), "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
  const secret = generateTotpSecret();
  assert.equal(secret.length, 32);
  assert.equal(base32Decode(secret).length, 20);
  // Con espacios y minúsculas (como se teclea a mano) también.
  assert.deepEqual(base32Decode(secret.toLowerCase().replace(/(.{4})/g, "$1 ")), base32Decode(secret));
});

test("verifyTotp acepta el paso actual y ±1, nada más", () => {
  const secret = generateTotpSecret();
  const now = Date.UTC(2026, 11, 23, 12, 0, 10);
  const step = totpStep(now);
  assert.equal(verifyTotp(secret, totpCode(secret, step), now), step);
  assert.equal(verifyTotp(secret, totpCode(secret, step - 1), now), step - 1);
  assert.equal(verifyTotp(secret, totpCode(secret, step + 1), now), step + 1);
  assert.equal(verifyTotp(secret, totpCode(secret, step - 2), now), null);
  assert.equal(verifyTotp(secret, "12345", now), null);
  assert.equal(verifyTotp(secret, "abcdef", now), null);
  // Con espacio en medio (algunas apps lo muestran "123 456").
  const code = totpCode(secret, step);
  assert.equal(verifyTotp(secret, `${code.slice(0, 3)} ${code.slice(3)}`, now), step);
});

test("otpauth incluye emisor, cuenta y clave", () => {
  const url = otpauthUrl("ABCDEF", "ana@cafe.mx", "Nómada Café");
  assert.ok(url.startsWith("otpauth://totp/N%C3%B3mada%20Caf%C3%A9%3Aana%40cafe.mx?"));
  const params = new URL(url).searchParams;
  assert.equal(params.get("secret"), "ABCDEF");
  assert.equal(params.get("issuer"), "Nómada Café");
  assert.equal(params.get("digits"), "6");
});

test("códigos de respaldo: únicos, formato XXXXX-XXXXX y normalización", () => {
  const codes = generateRecoveryCodes();
  assert.equal(codes.length, 8);
  assert.equal(new Set(codes).size, 8);
  for (const code of codes) assert.match(code, /^[A-HJ-NP-Z2-9]{5}-[A-HJ-NP-Z2-9]{5}$/);
  assert.equal(normalizeRecoveryCode("abcde fgh23"), "ABCDE-FGH23");
  assert.equal(normalizeRecoveryCode("ABCDE-FGH23"), "ABCDE-FGH23");
  assert.equal(normalizeRecoveryCode("123456"), null);
});

test("describeUserAgent reconoce navegador y sistema", () => {
  assert.equal(
    describeUserAgent("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"),
    "Chrome en Mac"
  );
  assert.equal(
    describeUserAgent("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1"),
    "Safari en iPhone"
  );
  assert.equal(describeUserAgent("Mozilla/5.0 (Windows NT 10.0) Chrome/131.0 Safari/537.36 Edg/131.0"), "Edge en Windows");
  assert.equal(describeUserAgent(null), "Equipo desconocido");
});
