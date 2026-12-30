import { test } from "node:test";
import assert from "node:assert/strict";
import { searchRank, sortByRelevance } from "@/lib/search";

// H7 (auditoría dic 2026): orden de resultados del buscador del POS.
test("rango: exacto, empieza con, palabra que empieza, contiene, otro campo", () => {
  assert.equal(searchRank("espresso", "Espresso"), 0);
  assert.equal(searchRank("Espresso", "espresso doble"), 1);
  assert.equal(searchRank("espresso", "Café Espresso Romano"), 2);
  assert.equal(searchRank("presso", "Espresso"), 3);
  assert.equal(searchRank("frio", "Latte"), 4);
  // Sin acentos ni mayúsculas.
  assert.equal(searchRank("cafe", "Café"), 0);
});

test("ordena por relevancia y respeta el orden original en empates", () => {
  const names = ["Affogato con espresso", "Americano", "Café Espresso Romano", "Espresso", "Espresso doble", "Latte espresso"];
  const sorted = sortByRelevance("espresso", names, (n) => n);
  assert.deepEqual(sorted, [
    "Espresso",
    "Espresso doble",
    "Affogato con espresso",
    "Café Espresso Romano",
    "Latte espresso",
    "Americano",
  ]);
});

// Búsqueda tolerante (dic 2026): ortografía, plurales, inglés y errores de dedo.
import { matchesSearch, matchesSearchFuzzy, searchFilter } from "@/lib/search";

test("suena igual: kama, baso, jugete, elado, sapato", () => {
  assert.ok(matchesSearch("kama", "Cama para perro Nanuya Memory Foam"));
  assert.ok(matchesSearch("baso", "Vaso térmico"));
  assert.ok(matchesSearch("jugete", "Juguete mordedor"));
  assert.ok(matchesSearch("elado", "Helado de vainilla"));
  assert.ok(matchesSearch("sapato", "Zapatos para perro"));
  assert.ok(matchesSearch("kafe", "Café de olla"));
});

test("plurales y sinónimos en inglés", () => {
  assert.ok(matchesSearch("camas", "Cama para perro"));
  assert.ok(matchesSearch("lemon", "Pie de Limón"));
  assert.ok(matchesSearch("limones", "Pie de Limón"));
  assert.ok(matchesSearch("dog bed", "Cama para perro"));
  assert.ok(matchesSearch("strawberry", "Malteada", "Fresa"));
  assert.ok(matchesSearch("coffee", "Café y Espresso"));
});

test("no se vuelve demasiado suelta", () => {
  // "tea" (sinónimo corto "te") no encuentra Tequila ni Latte.
  assert.ok(!matchesSearch("tea", "Tequila"));
  assert.ok(!matchesSearch("tea", "Latte"));
  assert.ok(!matchesSearch("lemon", "Lima para uñas"));
  assert.ok(!matchesSearch("gato", "Pato de hule"));
  // Lo de antes sigue igual.
  assert.ok(matchesSearch("latte grande", "Latte", "Grande"));
  assert.ok(matchesSearch("", "Lo que sea"));
  assert.ok(!matchesSearch("pelota", "Cama para perro"));
});

test("errores de dedo solo cuando nada coincide", () => {
  assert.ok(matchesSearchFuzzy("pelotta", "Pelota de tenis"));
  assert.ok(matchesSearchFuzzy("croqetas", "Croquetas de salmón"));
  assert.ok(matchesSearchFuzzy("colar", "Collar ajustable"));
  assert.ok(matchesSearchFuzzy("lemmon", "Pie de Limón"));
  assert.ok(matchesSearchFuzzy("malteda", "Malteada"));
  assert.ok(matchesSearchFuzzy("capuchino", "Capuccino"));
  // Bien escrita y conocida: no se “corrige” a otra palabra.
  assert.ok(!matchesSearchFuzzy("lemon", "Sudadera León"));
  assert.ok(!matchesSearchFuzzy("croquetas", "Comedero para comida"));

  const names = ["Gato de peluche", "Pato de hule", "Pelota de tenis"];
  // "gato" sí existe: no trae "Pato".
  assert.deepEqual(searchFilter("gato", names, (n) => [n]), ["Gato de peluche"]);
  // "pelotta" no existe tal cual: trae la más parecida.
  assert.deepEqual(searchFilter("pelotta", names, (n) => [n]), ["Pelota de tenis"]);
  // Algo sin parecido no trae nada.
  assert.deepEqual(searchFilter("xyzw", names, (n) => [n]), []);
});

test("rango: lo que suena igual cuenta como escrito bien", () => {
  assert.equal(searchRank("kama", "Cama para perro"), 1);
  assert.equal(searchRank("lemon", "Pie de Limón"), 4);
});
