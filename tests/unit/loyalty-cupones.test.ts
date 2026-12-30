import { test } from "node:test";
import assert from "node:assert/strict";
import { storedTierReward, tierRewardAmount, tierRewardKind } from "@/lib/loyalty-tier-reward";
import { couponLabel } from "@/lib/coupon-label";
import { birthdayCouponText, welcomeCouponPhrase, welcomeCouponValue } from "@/lib/settings-shared";

test("nivel con cupón en pesos: se guarda como CUPON_PORCENTAJE sin % y se lee como CUPON_MONTO", () => {
  assert.equal(storedTierReward("CUPON_MONTO"), "CUPON_PORCENTAJE");
  assert.equal(storedTierReward("PRODUCTO_GRATIS"), "PRODUCTO_GRATIS");
  const stored = { rewardType: "CUPON_PORCENTAJE" as const, rewardPercent: null, rewardAmount: 20 };
  assert.equal(tierRewardKind(stored), "CUPON_MONTO");
  assert.equal(tierRewardAmount(stored), 20);
});

test("nivel de % sigue siendo de % aunque traiga un monto viejo", () => {
  const tier = { rewardType: "CUPON_PORCENTAJE" as const, rewardPercent: 10, rewardAmount: 20 };
  assert.equal(tierRewardKind(tier), "CUPON_PORCENTAJE");
  assert.equal(tierRewardAmount(tier), null);
  assert.equal(tierRewardKind({ rewardType: "NINGUNA", rewardPercent: null, rewardAmount: null }), "NINGUNA");
  assert.equal(tierRewardKind({ rewardType: "CUPON_PORCENTAJE", rewardPercent: null, rewardAmount: 0 }), "CUPON_PORCENTAJE");
});

test("texto del cupón: compra mínima y tope", () => {
  const base = { businessUnit: null, isReusable: false, productVariant: null };
  assert.equal(couponLabel({ ...base, type: "MONTO_FIJO", value: 20, minPurchase: 400 }), "$20.00 · compra mínima $400");
  assert.equal(
    couponLabel({ ...base, type: "PORCENTAJE", value: 5, businessUnit: "PET_SHOP", maxDiscount: 50, birthdayGrant: { pet: { name: "Toby" } } }),
    "5% en Pet Shop (máx. $50) · cumpleaños de Toby"
  );
  assert.equal(couponLabel({ ...base, type: "PORCENTAJE", value: 10 }), "10%");
});

test("bienvenida: en pesos manda sobre el %", () => {
  assert.equal(welcomeCouponValue({ welcomeCouponAmount: 20, welcomeCouponPercent: 10, welcomeCouponMinPurchase: 400 }), "$20");
  assert.equal(
    welcomeCouponPhrase({ welcomeCouponAmount: 20, welcomeCouponPercent: 0, welcomeCouponMinPurchase: 400 }),
    "un cupón de $20 (en compras desde $400)"
  );
  assert.equal(welcomeCouponPhrase({ welcomeCouponAmount: 0, welcomeCouponPercent: 10, welcomeCouponMinPurchase: 400 }), "un cupón de 10%");
  assert.equal(welcomeCouponValue({ welcomeCouponAmount: 0, welcomeCouponPercent: 0, welcomeCouponMinPurchase: 0 }), null);
});

test("cumpleaños: % con tope", () => {
  assert.equal(birthdayCouponText(5, 30), "5% (hasta $30)");
  assert.equal(birthdayCouponText(5, null), "5%");
});
