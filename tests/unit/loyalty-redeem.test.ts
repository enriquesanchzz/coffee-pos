import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_REDEEM_RULE,
  earnableByUnit,
  effectiveEarnPercent,
  quoteRedemption,
  redeemRuleProblem,
  redemptionTotal,
  type RedeemConfig,
  type RedeemLine,
} from "@/lib/loyalty-redeem-shared";
import { pointsFor } from "@/lib/loyalty-earn";

const config: RedeemConfig = { pointValue: 1, rules: { CAFE: DEFAULT_REDEEM_RULE, PET_SHOP: DEFAULT_REDEEM_RULE } };
const pet = (amount: number, extra: Partial<RedeemLine> = {}): RedeemLine => ({ unit: "PET_SHOP", amount, discountable: true, earnPercent: 100, ...extra });

test("ejemplo del dueño: $1,000 con $300 en puntos → solo $50", () => {
  const [q] = quoteRedemption([pet(1000)], { CAFE: 0, PET_SHOP: 300 }, config);
  assert.equal(q.points, 50);
  assert.equal(q.amount, 50);
  assert.equal(q.reason, null);
});

test("tope de $100 por compra aunque el 5% dé más", () => {
  const [q] = quoteRedemption([pet(5000)], { CAFE: 0, PET_SHOP: 1000 }, config);
  assert.equal(q.amount, 100);
});

test("compra mínima de $200: $199.99 no canjea", () => {
  const [q] = quoteRedemption([pet(199.99)], { CAFE: 0, PET_SHOP: 300 }, config);
  assert.equal(q.points, 0);
  assert.match(q.reason ?? "", /desde \$200/);
  assert.equal(quoteRedemption([pet(200)], { CAFE: 0, PET_SHOP: 300 }, config)[0].points, 10);
});

test("con menos saldo que el tope usa todo el saldo", () => {
  const [q] = quoteRedemption([pet(1000)], { CAFE: 0, PET_SHOP: 12 }, config);
  assert.equal(q.points, 12);
  assert.equal(q.amount, 12);
});

test("saldo negativo o cero no canjea", () => {
  assert.equal(quoteRedemption([pet(1000)], { CAFE: 0, PET_SHOP: -5 }, config)[0].points, 0);
});

test("cada negocio usa su saldo solo en sus líneas", () => {
  const quotes = quoteRedemption(
    [pet(400), { unit: "CAFE", amount: 300, discountable: true, earnPercent: 100 }],
    { CAFE: 100, PET_SHOP: 0 },
    config
  );
  const cafe = quotes.find((q) => q.unit === "CAFE")!;
  const petQ = quotes.find((q) => q.unit === "PET_SHOP")!;
  assert.equal(cafe.amount, 15); // 5% de $300
  assert.equal(petQ.points, 0);
  assert.deepEqual(redemptionTotal(quotes), { points: 15, amount: 15 });
});

test("excluidos y con promoción no cuentan para la base", () => {
  const lines = [pet(1000, { earnPercent: 0 }), pet(1000, { discountable: false }), pet(400)];
  const [q] = quoteRedemption(lines, { CAFE: 0, PET_SHOP: 300 }, config);
  assert.equal(q.base, 400);
  assert.equal(q.amount, 20);
});

test("negocio sin canje", () => {
  const off: RedeemConfig = { ...config, rules: { ...config.rules, PET_SHOP: { ...DEFAULT_REDEEM_RULE, enabled: false } } };
  assert.equal(quoteRedemption([pet(1000)], { CAFE: 0, PET_SHOP: 300 }, off)[0].points, 0);
});

test("punto de $0.50: el tope en pesos se respeta", () => {
  const half: RedeemConfig = { ...config, pointValue: 0.5 };
  const [q] = quoteRedemption([pet(1000)], { CAFE: 0, PET_SHOP: 300 }, half);
  assert.equal(q.points, 100);
  assert.equal(q.amount, 50);
});

test("% de puntos: producto manda sobre categoría", () => {
  assert.equal(effectiveEarnPercent(null, null), 100);
  assert.equal(effectiveEarnPercent(null, 50), 50);
  assert.equal(effectiveEarnPercent(0, 50), 0);
  assert.equal(effectiveEarnPercent(150, null), 100);
});

test("no se ganan puntos sobre lo pagado con puntos", () => {
  // $1,000 de Pet Shop, $50 pagados con puntos: ganan sobre $950 → 19.
  const earn = earnableByUnit([{ unit: "PET_SHOP", amount: 1000, earnPercent: 100 }], { CAFE: 0, PET_SHOP: 1000 }, { CAFE: 0, PET_SHOP: 50 });
  assert.equal(earn.PET_SHOP, 950);
  assert.equal(pointsFor(earn.PET_SHOP, { method: "POR_MONTO", value: 50 }), 19);
});

test("excluidos no dan puntos y bajo margen da la mitad", () => {
  const earn = earnableByUnit(
    [
      { unit: "PET_SHOP", amount: 500, earnPercent: 0 },
      { unit: "PET_SHOP", amount: 400, earnPercent: 50 },
      { unit: "PET_SHOP", amount: 100, earnPercent: 100 },
    ],
    { CAFE: 0, PET_SHOP: 1000 },
    { CAFE: 0, PET_SHOP: 0 }
  );
  assert.equal(earn.PET_SHOP, 300); // 400 × 50% + 100
});

test("cupón (unitNet menor) reduce en proporción", () => {
  const earn = earnableByUnit([{ unit: "CAFE", amount: 200, earnPercent: 100 }], { CAFE: 180, PET_SHOP: 0 }, { CAFE: 0, PET_SHOP: 0 });
  assert.equal(earn.CAFE, 180);
});

test("1 punto por cada $50, siempre hacia abajo", () => {
  assert.equal(pointsFor(49.99, { method: "POR_MONTO", value: 50 }), 0);
  assert.equal(pointsFor(99.99, { method: "POR_MONTO", value: 50 }), 1);
  assert.equal(pointsFor(1000, { method: "POR_MONTO", value: 50 }), 20);
});

test("validación de la configuración", () => {
  assert.equal(redeemRuleProblem(DEFAULT_REDEEM_RULE, "Pet Shop"), null);
  assert.match(redeemRuleProblem({ ...DEFAULT_REDEEM_RULE, maxPercent: 150 }, "Pet Shop") ?? "", /porcentaje/);
  assert.match(redeemRuleProblem({ ...DEFAULT_REDEEM_RULE, minPurchase: NaN }, "Pet Shop") ?? "", /mínima/);
});

test("solo la compra chica avisa cuánto falta para usar puntos", () => {
  const quote = (lines: RedeemLine[], points: number, rule = DEFAULT_REDEEM_RULE) =>
    quoteRedemption(lines, { CAFE: 0, PET_SHOP: points }, { ...config, rules: { ...config.rules, PET_SHOP: rule } })[0];
  assert.equal(quote([pet(150)], 85).belowMinimum, DEFAULT_REDEEM_RULE.minPurchase);
  assert.equal(quote([pet(400)], 85).belowMinimum, null);
  assert.equal(quote([pet(150)], 0).belowMinimum, null);
  assert.equal(quote([pet(150)], 85, { ...DEFAULT_REDEEM_RULE, enabled: false }).belowMinimum, null);
});
