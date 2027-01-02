import { test } from "node:test";
import assert from "node:assert/strict";
import { descriptionBlocks, inlineText, plainDescription } from "../../lib/description-text";

test("descripción: títulos, negritas y listas", () => {
  assert.deepEqual(descriptionBlocks("## Materiales\n**Madera** natural\n\n- Lavable\n- Ligera\n1. Lava\n2. Seca"), [
    { kind: "heading", text: [{ text: "Materiales" }] },
    { kind: "paragraph", text: [{ text: "Madera", bold: true }, { text: " natural" }] },
    { kind: "list", ordered: false, items: [[{ text: "Lavable" }], [{ text: "Ligera" }]] },
    { kind: "list", ordered: true, items: [[{ text: "Lava" }], [{ text: "Seca" }]] },
  ]);
});

test("descripción: lo que no es formato se queda igual", () => {
  assert.deepEqual(inlineText("Mide 20*30*10 cm y pesa 2 kg"), [{ text: "Mide 20*30*10 cm y pesa 2 kg" }]);
  assert.deepEqual(descriptionBlocks("<b>hola</b>"), [{ kind: "paragraph", text: [{ text: "<b>hola</b>" }] }]);
  assert.deepEqual(descriptionBlocks("  \n\n---\n"), []);
});

test("descripción: etiquetas en negritas y textos pegados", () => {
  const [first, second] = descriptionBlocks("Ideal para el juego.Cuidado dental: limpia los dientes");
  assert.deepEqual(first, { kind: "paragraph", text: [{ text: "Ideal para el juego." }] });
  assert.deepEqual(second, { kind: "paragraph", text: [{ text: "Cuidado dental:", bold: true }, { text: " " }, { text: "limpia los dientes" }] });
});

test("descripción sin marcas para Google", () => {
  assert.equal(plainDescription("# Cama\n**Suave** y *tibia*\n- Lavable"), "Cama Suave y tibia Lavable");
});
