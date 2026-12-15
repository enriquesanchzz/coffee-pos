import { test } from "node:test";
import assert from "node:assert/strict";
import { PENDING, proposeCopy, standardizeName, type CopyInput } from "../../lib/store-copy";

const p = (x: Partial<CopyInput>): CopyInput => ({
  id: "x",
  name: "Producto",
  category: "Varios",
  description: null,
  variants: [{ name: "Única" }],
  ...x,
});

test("nombre: sin gritos, sin rellenos al inicio, sin emojis, marcas intactas", () => {
  // Acentos que no tienen duda se devuelven; los nombres propios se marcan para revisión.
  assert.equal(standardizeName("CAMA ORTOPEDICA SOFA NANUYA"), "Cama ortopédica sofá nanuya");
  assert.ok(proposeCopy(p({ name: "CAMA ORTOPEDICA SOFA NANUYA" })).flags.includes("revisar_mayusculas"));
  assert.equal(standardizeName("limpiador enzimatico para areas de mascotas"), "Limpiador enzimático para áreas de mascotas");
  assert.equal(standardizeName("Para perro: Juguete dispensador Vaso de Café BARK 🐶!!!"), "Juguete dispensador Vaso de Café BARK");
  assert.equal(standardizeName("Para tu mascota - Premios relajantes masticables para perro"), "Premios relajantes masticables para perro");
  assert.equal(standardizeName("Juguete de peluche Cardenal Rojo 2 en 1 ***NUEVO***"), "Juguete de peluche Cardenal Rojo 2 en 1");
  assert.equal(standardizeName("Juguete de peluche ***SUPER*** resistente"), "Juguete de peluche super resistente");
  assert.equal(standardizeName("  limpiador   enzimático  "), "Limpiador enzimático");
  assert.equal(standardizeName("Shampoo 500 ml"), "Shampoo 500 ml");
});

test("nombre: talla única al final, y 'talla xl' en su forma", () => {
  assert.equal(standardizeName("Cama ortopédica sofá Nanuya", ["XL"]), "Cama ortopédica sofá Nanuya (Talla XL)");
  assert.equal(standardizeName("Suéter tejido talla xl", ["XL"]), "Suéter tejido Talla XL");
  assert.equal(standardizeName("Suéter tejido", ["S", "M"]), "Suéter tejido");
});

test("nombre largo: quita relleno interno y si sigue largo lo marca", () => {
  const long = proposeCopy(p({ name: "Juguete de peluche con forma de cardenal rojo con chirriador para tu mascota" }));
  assert.equal(long.name.after, "Juguete de peluche con forma de cardenal rojo con chirriador");
  const veryLong = proposeCopy(p({ name: "Juguete de peluche con forma de cardenal rojo, chirriador y cuerda trenzada extra" }));
  assert.ok(veryLong.flags.includes("nombre_largo"));
});

test("cama: gancho, medidas, relleno y cuidado del registro; nada inventado", () => {
  const r = proposeCopy(
    p({
      name: "Cama ortopédica sofá Nanuya",
      category: "Camas",
      description:
        "Cama tipo sofá con respaldo para que tu perro descanse estirado. Soporta articulaciones. Medidas 101 x 81 cm, espuma viscoelástica y funda desmontable lavable en lavadora. Ideal para perros grandes que gustan apoyar la cabeza.",
      variants: [{ name: "XL", size: "XL" }],
    })
  );
  assert.equal(r.name.after, "Cama ortopédica sofá Nanuya (Talla XL)");
  const lines = r.description.after!.split("\n");
  assert.equal(lines[0], "Cama tipo sofá con respaldo para que tu perro descanse estirado. Soporta articulaciones.");
  // Las oraciones que solo repiten un dato no van en el gancho.
  const g = proposeCopy(p({ category: "Camas", description: "Descanso firme!! Medidas 90 x 60 cm. Funda lavable." }));
  assert.equal(g.description.after!.split("\n")[0], "Descanso firme!");
  assert.ok(lines.includes("Medidas: Talla XL · Medidas aprox.: 101 x 81 cm"));
  assert.ok(lines.includes("Relleno y soporte: Espuma viscoelástica (memory foam)"));
  assert.ok(lines.includes("Cuidado: Funda desmontable y lavable en lavadora"));
  const toy = proposeCopy(p({ name: "Peluche cardenal 2 en 1", category: "Juguetes", description: "Peluche con chirriador y cuerda." }));
  assert.ok(toy.description.after!.includes("Tipo: Peluche y cuerda · con chirriador, 2 en 1"));
  assert.ok(lines.some((l) => l.startsWith("Ideal para: Perros grandes")));
  assert.ok(!r.description.after!.includes(PENDING));
});

test("sin datos: marcadores en la vista previa, solo lo verificado al aplicar", () => {
  const r = proposeCopy(p({ name: "Peluche zorro", category: "Juguetes", description: null }));
  assert.match(r.descriptionPreview, /^\[PENDIENTE_DATO\]\nTipo: Peluche\nResistencia: \[PENDIENTE_DATO\]/);
  assert.equal(r.description.after, "Tipo: Peluche");
  assert.ok(r.flags.includes("datos_pendientes"));
  const withMarks = proposeCopy(p({ name: "Peluche zorro", category: "Juguetes" }), { keepPending: true });
  assert.equal(withMarks.description.after, withMarks.descriptionPreview);
});

test("segunda mano: condición y estado solo si el registro lo dice", () => {
  const r = proposeCopy(
    p({ name: "Chamarra impermeable", category: "Ropa de segunda mano", description: "Chamarra amarilla. En excelente estado.", variants: [{ name: "M" }] })
  );
  assert.ok(r.description.after!.startsWith("Chamarra amarilla.\n"));
  assert.ok(r.description.after!.includes("Condición: Segunda mano · pieza única. Estado: excelente estado"));
  assert.ok(r.description.after!.includes("Talla: M\n"));
  const sinEstado = proposeCopy(p({ name: "Chamarra", category: "Ropa de segunda mano", variants: [{ name: "M" }] }));
  assert.match(sinEstado.descriptionPreview, /Estado: \[PENDIENTE_DATO\]/);
  assert.ok(sinEstado.description.after!.includes("Condición: Segunda mano · pieza única."));
  assert.ok(!sinEstado.description.after!.includes("Estado:"));
});

test("bienestar y limpieza: presentación y avisos de seguridad fijos", () => {
  const b = proposeCopy(p({ name: "Premios relajantes masticables", category: "Bienestar", variants: [{ name: "Bolsa 120 g" }] }));
  assert.ok(b.description.after!.includes("Presentación: 120 g"));
  assert.ok(b.description.after!.includes("Uso: Consulta a tu veterinario"));
  const l = proposeCopy(
    p({ name: "Limpiador enzimático", category: "Limpieza", description: "Elimina manchas y olores de pisos y alfombras. Fórmula biodegradable.", variants: [{ name: "500 ml" }] })
  );
  assert.ok(l.description.after!.includes("Presentación: 500 ml"));
  assert.ok(l.description.after!.includes("Superficies: Pisos y alfombras"));
  assert.ok(l.description.after!.split("\n")[0] === "Elimina manchas y olores de pisos y alfombras.");
  assert.ok(l.description.after!.includes("Precauciones: Mantén el producto fuera del alcance"));
});

test("volver a correrlo no cambia nada (idempotente)", () => {
  const first = proposeCopy(
    p({
      name: "CAMA ORTOPÉDICA",
      category: "Camas",
      description: "Cama firme para descansar. Medidas 90 x 60 cm. Funda lavable.",
      variants: [{ name: "L" }],
    })
  );
  const second = proposeCopy(p({ name: first.name.after, category: "Camas", description: first.description.after, variants: [{ name: "L" }] }));
  assert.equal(second.name.after, first.name.after);
  assert.equal(second.description.after, first.description.after);
  assert.deepEqual(second.omitted, []);
});

test("limpieza y bienestar: los avisos fijos no se duplican al volver a correrlo", () => {
  for (const [category, name, description] of [
    ["Limpieza", "Limpiador enzimático", "Elimina olores de pisos. Precaución: no mezclar con cloro."],
    ["Bienestar", "Premios dentales", "Premio para higiene bucal. Dar 1 al día."],
  ]) {
    const first = proposeCopy(p({ name, category, description, variants: [{ name: "500 ml" }] }));
    const again = proposeCopy(p({ name, category, description: first.description.after, variants: [{ name: "500 ml" }] }));
    assert.equal(again.description.after, first.description.after);
  }
});

test("texto original que no cabe se reporta", () => {
  const r = proposeCopy(p({ name: "Collar", category: "Paseo", description: "Collar de nylon.\nGarantía: 30 días con ticket." }));
  assert.deepEqual(r.omitted, ["Garantía: 30 días con ticket."]);
  assert.ok(r.flags.includes("texto_original_omitido"));
});
