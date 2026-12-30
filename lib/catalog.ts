import type { BusinessUnit, VariantTemperature } from "@prisma/client";
import { kitAvailability } from "./kits-shared";
import { prisma } from "./prisma";
import { DEFAULT_BRANCH_ID, DEFAULT_STOCK_LOCATION_ID, DELIVERY_CATEGORY_ID } from "./constants";
import { DEFAULT_PRICE_ROUNDING_STEP, roundPrice } from "./price-rounding";
import { currentPrice, promoActive, promoFields } from "./promo-price-shared";

// Paso de redondeo de leches y extras calculados (Configuración → Costos y
// precios). Lo usan getCatalog/getExtraIngredientOptions y el cobro
// (actions/pos.ts) para que la vista previa y el total coincidan.
export async function getPriceRoundingStep(branchId: string = DEFAULT_BRANCH_ID): Promise<number> {
  const branch = await prisma.branch.findUnique({ where: { id: branchId }, select: { priceRoundingStep: true } });
  return branch?.priceRoundingStep.toNumber() ?? DEFAULT_PRICE_ROUNDING_STEP;
}

export type { VariantTemperature };

export type CatalogModifierOption = {
  id: string;
  name: string;
  priceDelta: number;
  isSubstitution: boolean;
};

export type CatalogModifierGroup = {
  id: string;
  name: string;
  isRequired: boolean;
  allowMultiple: boolean;
  options: CatalogModifierOption[];
};

export type CatalogVariant = {
  id: string;
  name: string;
  // El que se cobra hoy (con precio promocional vigente, ese).
  price: number;
  // Precio normal cuando hay promocional vigente (lib/promo-price-shared.ts).
  regularPrice?: number;
  // sizeLabel es siempre el `name` de la variante (ej. "Chico") —
  // temperature es un campo real (ProductVariant.temperature), no un
  // sufijo en el nombre. Si un producto tiene variantes con ambos
  // tamaño y temperatura, el POS puede mostrar dos selectores en vez de
  // una lista plana; si no usa el eje de temperatura (como Capuccino),
  // temperature queda null y el comportamiento es idéntico al de un
  // producto con un solo eje.
  sizeLabel: string | null;
  temperature: VariantTemperature | null;
  // Para agregarla escaneando su código en el POS.
  barcode: string | null;
  // Piezas en existencia de Pet Shop (su artículo de inventario,
  // lib/pet-stock.ts). null = no se lleva por pieza (bebidas, comida).
  stock: number | null;
  modifierGroups: CatalogModifierGroup[];
};

export type CatalogProduct = {
  id: string;
  name: string;
  imageUrl: string | null;
  // Ícono de su categoría (o, si la categoría no tiene uno propio, el de
  // su categoría padre) — para que ProductCard muestre algo reconocible
  // en vez de una inicial cuando el producto no tiene foto.
  categoryIcon: string | null;
  // Reventa directa (pechera, taza…): no se le agregan ingredientes.
  isRetail: boolean;
  // Cafetería / Pet Shop (el de su categoría).
  businessUnit: BusinessUnit;
  // Lo que contiene (Product.allergenTags), para la alerta de alergias.
  allergenTags: string[];
  variants: CatalogVariant[];
  // True cuando algún insumo directo de la receta de TODAS las variantes
  // tiene existencia registrada en 0 o menos. Solo informativo: el POS no
  // bloquea la venta, porque el conteo puede estar desfasado.
  outOfStock: boolean;
};

// parentId/parentName: árbol de 2 niveles (ver ProductCategory en el
// schema). Una categoría sin padre (parentId null) es su propio nivel
// superior en la nav — ej. "Café en grano", que no tiene hijas.
export type CatalogCategory = {
  id: string;
  name: string;
  icon: string | null;
  // Cafetería / Pet Shop (selector del POS).
  businessUnit: BusinessUnit;
  parentId: string | null;
  parentName: string | null;
  products: CatalogProduct[];
};

// Resuelve la variante exacta para una combinación tamaño×temperatura.
// Si el producto no usa esos ejes (sizeLabel/temperature en null en todas
// sus variantes), regresa la primera. Si los usa pero la combinación
// pedida no existe como variante real (grid incompleto), regresa `null`
// — nunca cae en variants[0] por error (bug real corregido: ver
// docs/CONTINUE.md, "Cambios Punto de Venta"). Compartida por
// ProductCard y ProductOptions para no duplicar esta lógica sensible.
export function resolveProductVariant(
  product: CatalogProduct,
  sizeLabel: string | null,
  temperature: VariantTemperature | null
): CatalogVariant | null {
  const hasSizes = product.variants.some((v) => v.sizeLabel !== null);
  const hasTemperatures = product.variants.some((v) => v.temperature !== null);

  if (!hasSizes && !hasTemperatures) {
    return product.variants[0] ?? null;
  }

  return (
    product.variants.find(
      (v) =>
        (!hasSizes || v.sizeLabel === sizeLabel) &&
        (!hasTemperatures || v.temperature === temperature)
    ) ?? null
  );
}

// Catálogo disponible para vender: categorías -> productos activos y
// habilitados en la sucursal (BranchProduct.isActive) -> variantes activas
// -> grupos de modificadores con sus opciones. Categorías/productos sin
// nada vendible se omiten para no ensuciar la UI del POS.
export async function getCatalog(
  branchId: string = DEFAULT_BRANCH_ID
): Promise<CatalogCategory[]> {
  const categories = await prisma.productCategory.findMany({
    // El envío no va en la cuadrícula: se agrega por zona en la venta a
    // domicilio (o lo trae el pedido en línea).
    where: { id: { not: DELIVERY_CATEGORY_ID } },
    orderBy: { name: "asc" },
    include: {
      parent: true,
      products: {
        where: {
          isActive: true,
          branchProducts: { some: { branchId, isActive: true } },
        },
        orderBy: { name: "asc" },
        include: {
          variants: {
            where: { isActive: true },
            orderBy: { price: "asc" },
            include: {
              modifierGroups: {
                include: { options: { orderBy: { name: "asc" } } },
              },
              kitComponents: { select: { quantity: true, component: { select: { stockItemId: true } } } },
            },
          },
        },
      },
    },
  });

  const variantIds = categories.flatMap((c) => c.products.flatMap((p) => p.variants.map((v) => v.id)));
  const [recipes, stocks, roundingStep] = await Promise.all([
    prisma.recipe.findMany({
      where: { productVariantId: { in: variantIds }, kind: "PRODUCTO_VENDIBLE" },
      include: {
        versions: {
          where: { isActive: true },
          take: 1,
          include: { ingredients: { select: { ingredientId: true } } },
        },
      },
    }),
    prisma.inventoryStock.findMany({
      where: { stockLocationId: DEFAULT_STOCK_LOCATION_ID },
      select: { ingredientId: true, quantity: true },
    }),
    getPriceRoundingStep(branchId),
  ]);

  const stockByIngredient = new Map(stocks.map((s) => [s.ingredientId, Number(s.quantity)]));
  const kitStock = (variant: { kitComponents: { quantity: number; component: { stockItemId: string | null } }[] }) =>
    kitAvailability(
      variant.kitComponents.map((c) => ({
        quantity: c.quantity,
        available: Math.floor(stockByIngredient.get(c.component.stockItemId ?? "") ?? 0),
      }))
    );
  const unavailableVariantIds = new Set<string>();
  for (const recipe of recipes) {
    if (!recipe.productVariantId) continue;
    const ingredients = recipe.versions[0]?.ingredients ?? [];
    const depleted = ingredients.some(
      (line) => line.ingredientId !== null && (stockByIngredient.get(line.ingredientId) ?? 1) <= 0
    );
    if (depleted) unavailableVariantIds.add(recipe.productVariantId);
  }
  // Pet Shop de reventa: sin piezas de su propio inventario (lib/pet-stock.ts).
  for (const category of categories) {
    for (const product of category.products) {
      for (const variant of product.variants) {
        if (variant.stockItemId && (stockByIngredient.get(variant.stockItemId) ?? 0) <= 0) {
          unavailableVariantIds.add(variant.id);
        }
        // Kit: sin piezas para armar uno (lib/kits-shared.ts).
        if (variant.kitComponents.length > 0 && kitStock(variant) <= 0) unavailableVariantIds.add(variant.id);
      }
    }
  }

  return categories
    .filter((category) => category.products.length > 0)
    .map((category) => ({
      id: category.id,
      name: category.name,
      icon: category.icon,
      businessUnit: category.businessUnit,
      parentId: category.parentId,
      parentName: category.parent?.name ?? null,
      products: category.products.map((product) => ({
        id: product.id,
        name: product.name,
        imageUrl: product.imageUrl,
        categoryIcon: category.icon ?? category.parent?.icon ?? null,
        isRetail: product.type === "REVENTA_DIRECTA",
        businessUnit: category.businessUnit,
        allergenTags: product.allergenTags,
        outOfStock:
          product.variants.length > 0 && product.variants.every((v) => unavailableVariantIds.has(v.id)),
        variants: product.variants.map((variant) => {
          return {
            id: variant.id,
            name: variant.name,
            price: currentPrice(promoFields(variant)),
            ...(promoActive(promoFields(variant)) ? { regularPrice: Number(variant.price) } : {}),
            barcode: variant.barcode,
            stock: variant.stockItemId
              ? Math.max(0, Math.floor(stockByIngredient.get(variant.stockItemId) ?? 0))
              : variant.kitComponents.length > 0
                ? kitStock(variant)
                : null,
            sizeLabel: variant.name,
            temperature: variant.temperature,
            modifierGroups: variant.modifierGroups.map((group) => ({
              id: group.id,
              name: group.name,
              isRequired: group.isRequired,
              allowMultiple: group.allowMultiple,
              options: group.options.map((option) => ({
                id: option.id,
                name: option.name,
                // Leches y extras del grupo salen de costo ÷ % de food cost:
                // se redondean (lib/price-rounding.ts), igual que al cobrar.
                priceDelta: roundPrice(Number(option.priceDelta), roundingStep),
                isSubstitution: option.isSubstitution,
              })),
            })),
          };
        }),
      })),
    }));
}

export type ExtraIngredientOption = {
  id: string;
  // Nombre del botón rápido (Ingredient.extraName, o su nombre).
  name: string;
  baseUnit: string;
  // Costo cotizado en Compras (IngredientSupplier.isSelected), 0 si
  // nadie lo ha cotizado — YA convertido a costo por standardDoseUnit
  // cuando existe (ver abajo), para que "cantidad × unitCost" en el
  // cliente sea correcto sin que el cliente necesite conocer factores de
  // conversión.
  unitCost: number;
  // Precio al cliente por la misma unidad que unitCost: extraUnitPrice del
  // ingrediente, o unitCost ÷ % de food cost objetivo redondeado (mínimo
  // un paso) si no tiene.
  unitPrice: number;
  // Dosis estándar de captura (ej. "1 pump" de vainilla, "30 ml" de
  // leche) — el diálogo de "agregar otro ingrediente" la usa como valor
  // inicial en vez de "1" del baseUnit crudo. null = sigue usando
  // baseUnit con cantidad "1", como antes.
  standardDoseQuantity: number | null;
  standardDoseUnit: string | null;
};

// Para "agregar otro ingrediente" libre en el POS (fuera de los
// ModifierOption curados) — el precio que ve el barista aquí es solo vista
// previa, actions/pos.ts recalcula el precio real con el mismo criterio al
// confirmar la venta.
export async function getExtraIngredientOptions(): Promise<ExtraIngredientOption[]> {
  const [ingredients, conversions, targetFoodCostPercent, roundingStep] = await Promise.all([
    prisma.ingredient.findMany({
      // Solo los marcados "Se vende como extra" (Inventario): antes salían
      // todos, incluidos agua, hielo y vasos. Nunca los de Pet Shop.
      where: { isActive: true, soldAsExtra: true, retailVariant: { is: null } },
      orderBy: { name: "asc" },
      include: { suppliers: { where: { isSelected: true }, take: 1 } },
    }),
    prisma.unitConversion.findMany(),
    // Mismo default (30%) que getTargetFoodCostPercent en lib/recipes.ts —
    // no se importa de ahí porque este módulo también lo cargan componentes
    // cliente (tipos) y lib/recipes arrastra código server-only.
    prisma.branch
      .findUnique({ where: { id: DEFAULT_BRANCH_ID } })
      .then((branch) => branch?.targetFoodCostPercent?.toNumber() ?? 30),
    getPriceRoundingStep(),
  ]);

  return ingredients.map((ingredient) => {
    const costPerBaseUnit = ingredient.suppliers[0]?.cost.toNumber() ?? 0;
    // fromUnit * factor = toUnit (ver UnitConversion en el schema) — si
    // standardDoseUnit -> baseUnit tiene un factor, "costo por dosis" =
    // "costo por baseUnit" × ese factor (1 dosis = factor baseUnits).
    const doseFactor = ingredient.standardDoseUnit
      ? conversions.find(
          (c) => c.fromUnit === ingredient.standardDoseUnit && c.toUnit === ingredient.baseUnit
        )?.factor
      : null;
    const unitCost = doseFactor ? costPerBaseUnit * doseFactor.toNumber() : costPerBaseUnit;
    // Mismo criterio que extraPriceDelta en actions/pos.ts (el servidor
    // recalcula el precio real al cobrar; esto es la vista previa).
    const unitPrice =
      ingredient.extraUnitPrice?.toNumber() ?? extraComputedPrice(unitCost, targetFoodCostPercent, roundingStep);

    return {
      id: ingredient.id,
      name: ingredient.extraName?.trim() || ingredient.name,
      baseUnit: ingredient.baseUnit,
      unitCost,
      unitPrice,
      standardDoseQuantity: ingredient.standardDoseQuantity?.toNumber() ?? null,
      standardDoseUnit: ingredient.standardDoseUnit,
    };
  });
}

// Turno ABIERTO de la sucursal, si existe. `Sale.shiftId` es obligatorio en
// el schema — el POS no puede vender sin esto.
export async function getOpenShift(branchId: string = DEFAULT_BRANCH_ID) {
  return prisma.shift.findFirst({
    where: { branchId, status: "ABIERTO" },
    orderBy: { openedAt: "desc" },
    include: { cashier: { select: { name: true } } },
  });
}

// "Más vendidos" del POS: productos con más piezas vendidas (ventas
// completadas) en los últimos `days` días, de más a menos. Solo ids: el
// POS los cruza con el catálogo, así que un producto ya inactivo o sin
// existencias no aparece.
export async function getTopSellerProductIds(
  branchId: string = DEFAULT_BRANCH_ID,
  { days = 30, limit = 8 }: { days?: number; limit?: number } = {}
): Promise<string[]> {
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  const rows = await prisma.saleItem.groupBy({
    by: ["productVariantId"],
    where: {
      productVariantId: { not: null },
      sale: { branchId, status: "COMPLETADA", createdAt: { gte: since } },
    },
    _sum: { quantity: true },
  });
  const variants = await prisma.productVariant.findMany({
    where: { id: { in: rows.map((r) => r.productVariantId!) } },
    select: { id: true, productId: true },
  });
  const productByVariant = new Map(variants.map((v) => [v.id, v.productId]));
  const totals = new Map<string, number>();
  for (const row of rows) {
    const productId = productByVariant.get(row.productVariantId!);
    if (!productId) continue;
    totals.set(productId, (totals.get(productId) ?? 0) + (row._sum.quantity ?? 0));
  }
  return [...totals.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([id]) => id);
}

// Precio de un extra sin precio propio, por dosis: costo ÷ % de food cost,
// redondeado y nunca gratis. Mismo cálculo en actions/pos.ts (cobro).
export function extraComputedPrice(unitCost: number, targetFoodCostPercent: number, roundingStep: number): number {
  return roundPrice(unitCost / (targetFoodCostPercent / 100), roundingStep, true);
}
