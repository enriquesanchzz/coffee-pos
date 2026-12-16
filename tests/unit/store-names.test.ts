import { test } from "node:test";
import assert from "node:assert/strict";
import { proposeNames, sizesInName, standardizeName } from "../../lib/store-names";

test("nombre: sin gritos, sin rellenos al inicio, sin emojis, marcas intactas", () => {
  assert.equal(standardizeName("CAMA ORTOPEDICA SOFA NANUYA"), "Cama ortopédica sofá nanuya");
  assert.equal(standardizeName("limpiador enzimatico para areas de mascotas"), "Limpiador enzimático para áreas de mascotas");
  assert.equal(standardizeName("Para perro: Juguete dispensador Vaso de Café BARK 🐶!!!"), "Juguete dispensador Vaso de Café BARK");
  assert.equal(standardizeName("Para tu mascota - Premios relajantes masticables"), "Premios relajantes masticables");
  assert.equal(standardizeName("Juguete de peluche Cardenal Rojo 2 en 1 ***NUEVO***"), "Juguete de peluche Cardenal Rojo 2 en 1");
  assert.equal(standardizeName("  pelota   kong  "), "Pelota KONG");
  assert.equal(standardizeName("Shampoo 500 ml"), "Shampoo 500 ml");
  // Guion largo de los nombres con detalle se respeta.
  assert.equal(
    standardizeName("Pack de 3 Mordedores Dentales de Madera Natural — Hueso, Aro y Horqueta"),
    "Pack de 3 Mordedores Dentales de Madera Natural — Hueso, Aro y Horqueta"
  );
});

test("talla en el nombre: en su forma, sin agregarla", () => {
  assert.equal(standardizeName("Suéter tejido talla xl"), "Suéter tejido Talla XL");
  assert.equal(standardizeName("Vestido navideno talla 03"), "Vestido navideño Talla 3");
  assert.equal(standardizeName("Suéter tejido"), "Suéter tejido");
  assert.deepEqual(sizesInName("Suéter Talla 3"), ["3"]);
});

test("avisos: largo, gritos, talla distinta y nombre repetido", () => {
  const [largo, gritado, talla, ok, rep1, rep2] = proposeNames([
    { id: "a", name: "Juguete de peluche con forma de cardenal rojo, chirriador y cuerda trenzada extra larga", sizes: [] },
    { id: "b", name: "SUETER NAVIDENO", sizes: ["M"] },
    { id: "c", name: "Suéter Talla 4", sizes: ["Talla 03"] },
    { id: "d", name: "Suéter talla 03", sizes: ["3"] },
    { id: "e", name: "Pack de mordedores", sizes: [] },
    { id: "f", name: "PACK DE MORDEDORES", sizes: [] },
  ]);
  assert.ok(largo.flags.includes("nombre_largo"));
  assert.equal(gritado.after, "Suéter navideño");
  assert.ok(gritado.flags.includes("revisar_mayusculas"));
  assert.ok(talla.flags.includes("talla_distinta"));
  assert.deepEqual(ok.flags, []);
  assert.equal(ok.after, "Suéter Talla 3");
  assert.ok(rep1.flags.includes("nombre_repetido") && rep2.flags.includes("nombre_repetido"));
});

test("idempotente: una segunda pasada no cambia nada", () => {
  for (const raw of ["CAMA ORTOPEDICA SOFA", "Para perro - Pelota kong talla xl NUEVO", "Suéter navideño (Talla 3)"]) {
    const once = standardizeName(raw);
    assert.equal(standardizeName(once), once);
  }
});
