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
