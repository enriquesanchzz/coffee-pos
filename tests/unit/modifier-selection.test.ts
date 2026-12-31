import { test } from "node:test";
import assert from "node:assert/strict";
import type { CatalogModifierGroup } from "@/lib/catalog";
import { carryModifierSelection, defaultModifierSelection, selectionFromLine } from "@/components/pos/modifier-selection";

// Grupos como los de la base: ids distintos por variante, mismos nombres.
function groups(variant: string): CatalogModifierGroup[] {
  return [
    {
      id: `${variant}-leche`,
      name: "Tipo de leche",
      isRequired: false,
      allowMultiple: false,
      options: [
        { id: `${variant}-entera`, name: "Entera", priceDelta: 0, isSubstitution: false },
        { id: `${variant}-soya`, name: "Soya", priceDelta: 3, isSubstitution: true },
      ],
    },
    {
      id: `${variant}-extras`,
      name: "Extras",
      isRequired: false,
      allowMultiple: true,
      options: [
        { id: `${variant}-shot`, name: "Shot extra", priceDelta: 10, isSubstitution: false },
        { id: `${variant}-crema`, name: "Crema", priceDelta: 5, isSubstitution: false },
      ],
    },
  ];
}

test("la leche base viene preseleccionada y los extras no", () => {
  const sel = defaultModifierSelection(groups("chico"));
  assert.deepEqual([...sel["chico-leche"]], ["chico-entera"]);
  assert.equal(sel["chico-extras"], undefined);
});

test("H1: al cambiar de variante la leche elegida se conserva por nombre", () => {
  const sel = carryModifierSelection(groups("chico"), { "chico-leche": new Set(["chico-soya"]) }, groups("mediano"));
  assert.deepEqual([...sel["mediano-leche"]], ["mediano-soya"]);
});

test("H1: los extras múltiples también se conservan", () => {
  const prev = { "chico-extras": new Set(["chico-shot", "chico-crema"]) };
  const sel = carryModifierSelection(groups("chico"), prev, groups("grande"));
  assert.deepEqual([...sel["grande-extras"]].sort(), ["grande-crema", "grande-shot"]);
});

test("H1: si la opción no existe en la nueva variante, vuelve a la leche base", () => {
  const prevGroups = groups("chico");
  prevGroups[0].options.push({ id: "chico-avena", name: "Avena", priceDelta: 4, isSubstitution: true });
  const sel = carryModifierSelection(prevGroups, { "chico-leche": new Set(["chico-avena"]) }, groups("mediano"));
  assert.deepEqual([...sel["mediano-leche"]], ["mediano-entera"]);
});

test("H1: una variante sin grupo de leche no hereda selección huérfana", () => {
  const sel = carryModifierSelection(groups("chico"), { "chico-leche": new Set(["chico-soya"]) }, [groups("x")[1]]);
  assert.deepEqual(Object.keys(sel), []);
});

test("Cambiar: la línea se abre con lo que tenía elegido", () => {
  const sel = selectionFromLine(groups("chico"), [
    { modifierOptionId: "chico-soya", name: "Soya" },
    { modifierOptionId: "chico-crema", name: "Crema" },
  ]);
  assert.deepEqual([...sel["chico-leche"]], ["chico-soya"]);
  assert.deepEqual([...sel["chico-extras"]], ["chico-crema"]);
});

test("Cambiar: si el catálogo cambió de ids se busca por nombre; lo que ya no existe se suelta", () => {
  const sel = selectionFromLine(groups("nuevo"), [
    { modifierOptionId: "viejo-soya", name: "Soya" },
    { modifierOptionId: "viejo-canela", name: "Canela" },
  ]);
  assert.deepEqual([...sel["nuevo-leche"]], ["nuevo-soya"]);
  assert.equal(sel["nuevo-extras"], undefined);
});
