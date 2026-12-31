import { test } from "node:test";
import assert from "node:assert/strict";
import { chooseGroupLabel, isQuickAddProduct, isTypingTarget, notesPlaceholder } from "@/lib/pos-quick";
import type { CatalogModifierGroup, CatalogProduct, CatalogVariant } from "@/lib/catalog";

// Rediseño UX del POS, fase 1: un toque para productos de tienda, ejemplo
// de nota por tipo de producto y atajos de teclado.

const milk: CatalogModifierGroup = {
  id: "g1",
  name: "Tipo de leche",
  isRequired: true,
  allowMultiple: false,
  options: [{ id: "o1", name: "Entera", priceDelta: 0, isSubstitution: false }],
};

function variant(overrides: Partial<CatalogVariant> = {}): CatalogVariant {
  return { id: "v", name: "Única", price: 100, sizeLabel: "Única", temperature: null, barcode: null, stock: null, modifierGroups: [], ...overrides };
}

function product(overrides: Partial<CatalogProduct> = {}): CatalogProduct {
  return {
    id: "p",
    name: "Pelota",
    imageUrl: null,
    categoryIcon: null,
    isRetail: false,
    businessUnit: "PET_SHOP",
    allergenTags: [],
    outOfStock: false,
    variants: [variant()],
    ...overrides,
  };
}

test("un toque: producto de Pet Shop con una sola presentación y sin opciones", () => {
  assert.equal(isQuickAddProduct(product({ isRetail: true })), true);
});

test("un toque: no si hay que elegir presentación u opciones, ni para bebidas", () => {
  assert.equal(isQuickAddProduct(product({ variants: [variant({ id: "a" }), variant({ id: "b", name: "Grande" })] })), false);
  assert.equal(isQuickAddProduct(product({ variants: [variant({ modifierGroups: [milk] })] })), false);
  // Cafetería: el preparado ofrece extras y la comida de reventa usa la nota
  // para elegir ("Bagel de jamón o de pavo").
  assert.equal(isQuickAddProduct(product({ businessUnit: "CAFE", isRetail: false })), false);
  assert.equal(isQuickAddProduct(product({ businessUnit: "CAFE", isRetail: true })), false);
  assert.equal(isQuickAddProduct(product({ variants: [] })), false);
});

test("nota: el ejemplo depende del tipo de producto", () => {
  assert.match(notesPlaceholder(product()), /regalo/);
  assert.match(
    notesPlaceholder(product({ businessUnit: "CAFE", variants: [variant({ temperature: "CALIENTE" })] })),
    /sin azúcar/
  );
  assert.match(notesPlaceholder(product({ businessUnit: "CAFE", variants: [variant({ modifierGroups: [milk] })] })), /sin azúcar/);
  const food = notesPlaceholder(product({ businessUnit: "CAFE", isRetail: true }));
  assert.doesNotMatch(food, /azúcar|caliente|regalo/);
});

test("atajos: no se disparan mientras se escribe en un campo", () => {
  const el = (tagName: string, extra: Record<string, unknown> = {}) => ({ tagName, ...extra }) as unknown as EventTarget;
  assert.equal(isTypingTarget(el("INPUT", { type: "text" })), true);
  assert.equal(isTypingTarget(el("INPUT", { type: "number" })), true);
  assert.equal(isTypingTarget(el("TEXTAREA")), true);
  assert.equal(isTypingTarget(el("INPUT", { type: "checkbox" })), false);
  assert.equal(isTypingTarget(el("BUTTON")), false);
  assert.equal(isTypingTarget(el("DIV", { isContentEditable: true })), true);
  assert.equal(isTypingTarget(null), false);
});

test("botón de opciones: artículo según el grupo que falta", () => {
  assert.equal(chooseGroupLabel("Sabor"), "Elige el sabor");
  assert.equal(chooseGroupLabel("Tipo de leche"), "Elige el tipo de leche");
  assert.equal(chooseGroupLabel("Leche"), "Elige la leche");
  assert.equal(chooseGroupLabel("Temperatura"), "Elige la temperatura");
  assert.equal(chooseGroupLabel("Porción"), "Elige la porción");
  assert.equal(chooseGroupLabel("Sabores"), "Elige los sabores");
  assert.equal(chooseGroupLabel("Salsas"), "Elige las salsas");
  assert.equal(chooseGroupLabel("Pan"), "Elige el pan");
});
