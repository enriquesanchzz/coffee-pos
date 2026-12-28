import { test } from "node:test";
import assert from "node:assert/strict";
import bwipjs from "bwip-js";
import { withPawToes } from "../../lib/paw-label";

for (const [bcid, text] of [
  ["ean13", "7501234567893"],
  ["upca", "036000291452"],
  ["ean8", "96385074"],
  ["code128", "PATA-123"],
] as const) {
  test(`pata de perro (${bcid}): 4 dedos arriba y las barras intactas`, () => {
    const svg = bwipjs.toSVG({ bcid, text, height: 7, includetext: true });
    const paw = withPawToes(svg, 7, 3.3);
    assert.equal(paw.match(/<ellipse data-toe/g)?.length, 4);
    // Todo lo original sigue igual, solo cambia el viewBox (crece hacia arriba).
    const body = (s: string) => s.replace(/viewBox="[^"]+"/, "").replace(/<ellipse[^>]+\/>/g, "");
    assert.equal(body(paw), body(svg));
    const [, minY, , h] = paw.match(/viewBox="([-\d.]+) ([-\d.]+) ([\d.]+) ([\d.]+)"/)!.slice(1).map(Number) as number[];
    assert.ok(minY < 0);
    assert.equal(h, Number(svg.match(/viewBox="0 0 [\d.]+ ([\d.]+)"/)![1]) - minY);
    // Los dedos quedan arriba de las barras (y < 0) y dentro del lienzo.
    for (const m of paw.matchAll(/cy="([-\d.]+)" rx="[\d.]+" ry="([\d.]+)"/g)) {
      assert.ok(Number(m[1]) + Number(m[2]) <= 0.5);
      assert.ok(Number(m[1]) - Number(m[2]) >= minY - 0.5);
    }
  });
}

test("pata de perro: un SVG inesperado se deja igual", () => {
  assert.equal(withPawToes("<svg></svg>", 7, 3), "<svg></svg>");
});
