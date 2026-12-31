import assert from "node:assert/strict";
import test from "node:test";
import { ADDRESS_MAX, addressRoom, joinAddress, splitAddress } from "../../lib/delivery-address";

test("junta la calle y cómo llegar, y las vuelve a separar", () => {
  const saved = joinAddress(" Calle Uno 123, Centro. ", " Portón verde ");
  assert.equal(saved, "Calle Uno 123, Centro. Cómo llegar: Portón verde");
  assert.deepEqual(splitAddress(saved), { street: "Calle Uno 123, Centro", hint: "Portón verde" });
  assert.equal(joinAddress("Calle Uno 123", "  "), "Calle Uno 123");
  assert.equal(joinAddress("  ", "Portón verde"), "");
  assert.deepEqual(splitAddress(null), { street: "", hint: "" });
});

test("las dos partes juntas nunca pasan del tope del servidor", () => {
  const street = "a".repeat(200);
  const hint = "b".repeat(addressRoom(street));
  assert.equal(joinAddress(street, hint).length, ADDRESS_MAX);
  assert.equal(addressRoom(""), ADDRESS_MAX);
  assert.equal(addressRoom("a".repeat(ADDRESS_MAX)), 0);
});
