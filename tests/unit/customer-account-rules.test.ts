import { test } from "node:test";
import assert from "node:assert/strict";
import { passwordProblem } from "../../lib/customer-account-rules";

test("reglas de la contraseña del cliente", () => {
  assert.match(passwordProblem("corta", null)!, /al menos 8/);
  assert.equal(passwordProblem("pelota-2026", "3411234567"), null);
  assert.match(passwordProblem("3411234567", "3411234567")!, /teléfono/);
  assert.match(passwordProblem("341-123-4567", "3411234567")!, /teléfono/);
  assert.match(passwordProblem("aaaaaaaaaa", null)!, /difícil/);
  assert.match(passwordProblem("x".repeat(129) + "y", null)!, /máximo/);
});
