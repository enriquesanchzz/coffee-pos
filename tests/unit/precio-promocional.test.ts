import { test } from "node:test";
import assert from "node:assert/strict";
import { currentPrice, parsePromoPrice, promoActive } from "../../lib/promo-price-shared";

const now = new Date("2027-01-05T18:00:00Z");
const base = { price: 100, promoPrice: 79, promoStartsAt: null, promoEndsAt: null };

test("promocional vigente: menor al normal y dentro de fechas", () => {
  assert.equal(currentPrice(base, now), 79);
  assert.equal(currentPrice({ ...base, promoPrice: null }, now), 100);
  assert.equal(currentPrice({ ...base, promoPrice: 120 }, now), 100);
  assert.ok(!promoActive({ ...base, promoStartsAt: new Date("2027-01-06T06:00:00Z") }, now));
  assert.ok(!promoActive({ ...base, promoEndsAt: new Date("2027-01-05T17:59:59Z") }, now));
  assert.ok(promoActive({ ...base, promoStartsAt: new Date("2027-01-05T06:00:00Z"), promoEndsAt: new Date("2027-01-06T05:59:59Z") }, now));
});

test("captura del precio promocional", () => {
  assert.equal(parsePromoPrice("", 100), null);
  assert.equal(parsePromoPrice("$79.50", 100), 79.5);
  assert.throws(() => parsePromoPrice("100", 100), /menor al precio normal/);
  assert.throws(() => parsePromoPrice("0", 100), /mayor a \$0/);
  assert.throws(() => parsePromoPrice("79.555", 100), /dos decimales/);
});
