import { test } from "node:test";
import assert from "node:assert/strict";
import { formatPhoneInput, missingPhoneDigits } from "../../lib/form-check";

// Teléfono del registro mientras se escribe (components/publico/signup-form.tsx).
test("faltan N dígitos", () => {
  assert.equal(missingPhoneDigits(""), null);
  assert.equal(missingPhoneDigits("551 234 5"), "Faltan 3 dígitos");
  assert.equal(missingPhoneDigits("551 234 567"), "Falta 1 dígito");
  assert.equal(missingPhoneDigits("551 234 5678"), null);
});

test("agrupa el teléfono y quita la lada de país al pegarlo", () => {
  assert.equal(formatPhoneInput("5512"), "551 2");
  assert.equal(formatPhoneInput("5512345678"), "551 234 5678");
  assert.equal(formatPhoneInput("+52 55 1234 5678"), "551 234 5678");
  assert.equal(formatPhoneInput("5215512345678"), "551 234 5678");
  // Un dígito de más escrito a mano se ignora, aunque el número empiece con 52.
  assert.equal(formatPhoneInput("52123456789"), "521 234 5678");
});
