import { test } from "node:test";
import assert from "node:assert/strict";
import { birthdayCouponUnit, isProgramVisible, isUnitVisible, normalizePublicUnits } from "../../lib/public-business";

test("negocios visibles: limpia, ordena y nunca deja la lista vacía", () => {
  assert.deepEqual(normalizePublicUnits(["PET_SHOP", "CAFE"]), ["CAFE", "PET_SHOP"]);
  assert.deepEqual(normalizePublicUnits(["PET_SHOP", "OTRO"]), ["PET_SHOP"]);
  assert.deepEqual(normalizePublicUnits([]), ["CAFE", "PET_SHOP"]);
  assert.deepEqual(normalizePublicUnits(null), ["CAFE", "PET_SHOP"]);
});

test("programas y cupones de un negocio oculto no se ven; los generales sí", () => {
  const soloPet = ["PET_SHOP"] as const;
  assert.equal(isProgramVisible("CAFE", soloPet), false);
  assert.equal(isProgramVisible("PET_SHOP", soloPet), true);
  assert.equal(isProgramVisible("GLOBAL", soloPet), true);
  assert.equal(isUnitVisible("CAFE", soloPet), false);
  assert.equal(isUnitVisible(null, soloPet), true);
});

test("cumpleaños: en su negocio si se ve; si no, en el otro", () => {
  assert.equal(birthdayCouponUnit("CAFE", ["CAFE", "PET_SHOP"]), "CAFE");
  assert.equal(birthdayCouponUnit("CAFE", ["PET_SHOP"]), "PET_SHOP");
  assert.equal(birthdayCouponUnit("PET_SHOP", ["PET_SHOP"]), "PET_SHOP");
  assert.equal(birthdayCouponUnit("PET_SHOP", ["CAFE"]), "CAFE");
});
