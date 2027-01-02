import { test } from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { cutoutImage } from "../../workers/photo-cutout.mjs";

// Foto de producto: un objeto oscuro al centro sobre fondo blanco.
test("recorte: quita el fondo liso y deja el producto", async () => {
  const disc = Buffer.from(
    '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600"><rect width="600" height="600" fill="#fff"/><rect x="180" y="150" width="240" height="300" rx="40" fill="#7a3b1d"/><circle cx="300" cy="240" r="50" fill="#e0a040"/></svg>'
  );
  const result = await cutoutImage(await sharp(disc).png().toBuffer());
  assert.ok(result, "no hubo recorte");
  assert.equal(result.plain, true);
  const { data, info } = await sharp(result.image).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const alpha = (x: number, y: number) => data[(Math.floor(y * info.height) * info.width + Math.floor(x * info.width)) * 4 + 3];
  assert.ok(alpha(0.5, 0.5) > 240, "el producto se borró");
  assert.ok(alpha(0.01, 0.01) < 15, "quedó fondo en la esquina");
});
