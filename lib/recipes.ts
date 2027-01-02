import {
  Prisma,
  type BusinessUnit,
  type ChewLevel,
  type DogSize,
  type ItemCondition,
  type ProductTrait,
  type ProductType,
  type VariantTemperature,
} from "@prisma/client";
import type { GarmentMeasures } from "./store-sheet";
import { prisma } from "./prisma";
import { getVariantStockInfo, type VariantStockInfo } from "./pet-stock";
import { DEFAULT_BRANCH_ID, DELIVERY_CATEGORY_ID, DELIVERY_PRODUCT_ID } from "./constants";
import { calculateRecipeVersionCost } from "./recipe-cost";
import { getIngredientCategories, type IngredientCategoryOption } from "./inventory";
import { promoActive, promoFields } from "./promo-price-shared";
import { zonedDateKey } from "./time";
import { availableByVariant } from "./online-store";

export type { IngredientCategoryOption };

export type ProductCategoryOption = {
  id: string;
  name: string;
  icon: string | null;
  parentId: string | null;
  parentName: string | null;
  businessUnit: BusinessUnit;
  // Etiqueta corta de la tienda (tarjeta); null = el nombre.
  shortName: string | null;
  // Foto en la tienda; null = la de su primer producto.
  imageUrl: string | null;
  // Qué pide el alta de un producto (lib/product-traits.ts).
  traits: ProductTrait[];
  inheritTraits: boolean;
};

export type ProductBasicInfo = {
  id: string;
  name: string;
  type: ProductType;
  categoryName: string;
  // En qué cambian sus variantes (lib/variant-properties-shared.ts).
  variantProperties?: string[];
};

// Para la pantalla "+ Agregar variante" (punto 2, "Módulo Productos") —
// solo lo necesario para el encabezado, no trae variantes.
export async function getProductBasicInfo(productId: string): Promise<ProductBasicInfo> {
  const product = await prisma.product.findUniqueOrThrow({
    where: { id: productId },
    include: { category: true },
  });
  return {
    id: product.id,
    name: product.name,
    type: product.type,
    categoryName: product.category.name,
    variantProperties: product.variantProperties,
  };
}

// systemToo: incluye "Envíos", la categoría del producto de sistema "Envío a
// domicilio" (lib/online-store.ts) — para filtros de reportes; Productos y
// el alta no la muestran (las zonas van en Administración → Envíos).
export async function getProductCategories({ systemToo = false }: { systemToo?: boolean } = {}): Promise<ProductCategoryOption[]> {
  const categories = await prisma.productCategory.findMany({
    where: systemToo ? undefined : { id: { not: DELIVERY_CATEGORY_ID } },
    orderBy: { name: "asc" },
    include: { parent: true },
  });
  return categories.map((c) => ({
    id: c.id,
    name: c.name,
    icon: c.icon,
    parentId: c.parentId,
    parentName: c.parent?.name ?? null,
    businessUnit: c.businessUnit,
    shortName: c.shortName,
    imageUrl: c.imageUrl,
    traits: c.traits,
    inheritTraits: c.inheritTraits,
  }));
}

// % de costo de alimentos objetivo para el precio sugerido (precio =
// costo ÷ este %), configurable desde Administración (ver
// actions/settings.ts, CONFIGURACION_SISTEMA_GESTIONAR). null en DB
// (sucursal sin ajustar todavía) cae a 30 por defecto.
export async function getTargetFoodCostPercent(): Promise<number> {
  const branch = await prisma.branch.findUnique({ where: { id: DEFAULT_BRANCH_ID } });
  return branch?.targetFoodCostPercent?.toNumber() ?? 30;
}

export type IngredientOption = {
  id: string;
  name: string;
  categoryId: string;
  baseUnit: string;
  // Costo actual por baseUnit (IngredientSupplier.isSelected), null si
  // nadie lo ha cotizado todavía — mismo criterio que
  // calculateRecipeVersionCost (lib/recipe-cost.ts). Sin conversión de
  // unidad, misma limitación heredada.
  costPerUnit: number | null;
  // Dosis estándar de captura (ver Ingredient.standardDoseQuantity) —
  // RecipeLinesEditor/ModifierOptionsEditor la usan como unidad fija en
  // vez de baseUnit cuando existe.
  standardDoseQuantity: number | null;
  standardDoseUnit: string | null;
};

export type ComposedRecipeOption = { id: string; name: string; currentCost: number };

export type IngredientPickerOptions = {
  ingredients: IngredientOption[];
  composedRecipes: ComposedRecipeOption[];
  categories: IngredientCategoryOption[];
};

// Opciones para armar líneas de receta: ingredientes atómicos que se pueden
// referenciar por `ingredientId`, y recetas de ingrediente compuesto
// (jarabes caseros, etc.) que se referencian por `composedRecipeId`. Esta
// pantalla no permite crear recetas compuestas nuevas, solo usar las que ya
// existen.
//
// Se excluye la categoría INSUMOS (vasos, tapas, popotes...) — desde
// "Módulo Productos" el vaso ya no se agrega a mano como línea de receta,
// se descuenta automáticamente por ProductVariant.sizeOz (ver
// actions/pos.ts). Si hace falta registrar un vaso/insumo nuevo, sigue
// siendo posible vía "+ Nuevo ingrediente" (create-ingredient-dialog.tsx).
export async function getIngredientPickerOptions(): Promise<IngredientPickerOptions> {
  const [ingredients, composedRecipes, categories] = await Promise.all([
    prisma.ingredient.findMany({
      // Sin los artículos de inventario de Pet Shop (no son insumos de receta).
      where: { isActive: true, categoryId: { not: "INSUMOS" }, retailVariant: { is: null } },
      orderBy: { name: "asc" },
      include: { suppliers: { where: { isSelected: true }, take: 1 } },
    }),
    prisma.recipe.findMany({
      where: { kind: "INGREDIENTE_COMPUESTO" },
      orderBy: { name: "asc" },
      include: { versions: { where: { isActive: true }, take: 1 } },
    }),
    getIngredientCategories(),
  ]);

  // Costo de cada receta compuesta (jarabe casero, etc.) en un solo
  // $transaction — calculateRecipeVersionCost (lib/recipe-cost.ts) es
  // recursivo y ya se usa igual en lib/reports.ts.
  const composedCosts = await prisma.$transaction((tx) =>
    Promise.all(
      composedRecipes.map(async (r) => {
        const version = r.versions[0];
        if (!version) return new Prisma.Decimal(0);
        return calculateRecipeVersionCost(tx, version.id);
      })
    )
  );

  return {
    ingredients: ingredients.map((i) => ({
      id: i.id,
      name: i.name,
      categoryId: i.categoryId,
      baseUnit: i.baseUnit,
      costPerUnit: i.suppliers[0]?.cost.toNumber() ?? null,
      standardDoseQuantity: i.standardDoseQuantity?.toNumber() ?? null,
      standardDoseUnit: i.standardDoseUnit,
    })),
    composedRecipes: composedRecipes.map((r, idx) => ({
      id: r.id,
      name: r.name ?? "(sin nombre)",
      currentCost: composedCosts[idx].toNumber(),
    })),
    categories,
  };
}

export type RecipeOverviewVariant = {
  id: string;
  name: string;
  price: number;
  isActive: boolean;
  lineCount: number;
  temperature: VariantTemperature | null;
  sizeOz: number | null;
  size: string | null;
  color: string | null;
  note: string | null;
  // Valores de las propiedades del producto, en orden.
  propertyValues: string[];
  barcode: string | null;
  // Mayoreo (lib/wholesale-shared.ts).
  wholesalePrice: number | null;
  wholesaleMinQty: number | null;
  // Precio promocional (lib/promo-price-shared.ts). Fechas "YYYY-MM-DD" en la
  // zona del negocio; null = sin límite. promoActive: vigente ahora.
  promoPrice: number | null;
  promoStartsOn: string | null;
  promoEndsOn: string | null;
  promoActive: boolean;
  // Pet Shop de reventa: existencias propias (null si no lleva inventario
  // propio, p. ej. bebidas con receta).
  stock: VariantStockInfo | null;
  // Kit: cuántos alcanzan con sus piezas; null si no es kit.
  kitStock: number | null;
  // Pet Shop de reventa: costo por pieza (proveedor elegido); null = sin costo.
  cost: number | null;
} & GarmentMeasures;

export type RecipeOverviewProduct = {
  id: string;
  name: string;
  imageUrl: string | null;
  isActive: boolean;
  type: ProductType;
  categoryId: string;
  categoryName: string;
  parentCategoryName: string | null;
  businessUnit: BusinessUnit;
  tracksExpiration: boolean;
  // Tienda en línea (lib/online-store.ts).
  showOnline: boolean;
  featured: boolean;
  dogSizes: DogSize[];
  // Ficha de la tienda (lib/store-sheet.ts).
  condition: ItemCondition | null;
  conditionNote: string | null;
  breedExamples: string[];
  chewLevel: ChewLevel | null;
  keyPoints: string[];
  onlineDescription: string | null;
  tagline: string | null;
  brand: string | null;
  // Fotos adicionales (la principal es imageUrl).
  imageUrls: string[];
  // "Se llevan bien" elegidos a mano (lib/complements.ts).
  complementIds: string[];
  // En qué cambian sus variantes (lib/variant-properties-shared.ts).
  variantProperties: string[];
  variants: RecipeOverviewVariant[];
};

// Lista de todos los productos vendibles (RECETA y REVENTA_DIRECTA — desde
// "Módulo Productos" esta pantalla gestiona ambos, no solo bebidas con
// receta) con sus variantes — para /productos.
export async function getRecipeOverview(): Promise<RecipeOverviewProduct[]> {
  const products = await prisma.product.findMany({
    // El envío se maneja por zonas en Administración → Envíos.
    // Los de la papelera (Administración → Papelera) no se listan.
    where: { id: { not: DELIVERY_PRODUCT_ID }, deletedAt: null },
    orderBy: { name: "asc" },
    include: {
      category: { include: { parent: true } },
      variants: {
        // Por tamaño real y luego temperatura (antes alfabético: Chico,
        // Grande, Mediano — QA-026).
        orderBy: [{ sizeOz: { sort: "asc", nulls: "last" } }, { price: "asc" }, { temperature: "asc" }],
        include: {
          _count: { select: { kitComponents: true } },
          stockItem: { select: { suppliers: { where: { isSelected: true }, take: 1, select: { cost: true } } } },
          recipes: {
            where: { kind: "PRODUCTO_VENDIBLE" },
            include: {
              versions: {
                where: { isActive: true },
                take: 1,
                include: { ingredients: true },
              },
            },
          },
        },
      },
    },
  });

  const kitVariants = products.flatMap((p) => p.variants.filter((v) => v._count.kitComponents > 0));
  const [stockInfo, kitStock] = await Promise.all([
    getVariantStockInfo(products.flatMap((p) => p.variants.map((v) => v.stockItemId).filter((id): id is string => id !== null))),
    availableByVariant(prisma, kitVariants),
  ]);

  return products.map((product) => ({
    id: product.id,
    name: product.name,
    imageUrl: product.imageUrl,
    isActive: product.isActive,
    type: product.type,
    categoryId: product.categoryId,
    categoryName: product.category.name,
    parentCategoryName: product.category.parent?.name ?? null,
    businessUnit: product.category.businessUnit,
    tracksExpiration: product.tracksExpiration,
    showOnline: product.showOnline,
    featured: product.featured,
    dogSizes: product.dogSizes,
    condition: product.condition,
    conditionNote: product.conditionNote,
    breedExamples: product.breedExamples,
    chewLevel: product.chewLevel,
    keyPoints: product.keyPoints,
    onlineDescription: product.onlineDescription,
    tagline: product.tagline,
    brand: product.brand,
    imageUrls: product.imageUrls,
    complementIds: product.complementIds,
    variantProperties: product.variantProperties,
    variants: product.variants.map((variant) => ({
      id: variant.id,
      name: variant.name,
      price: variant.price.toNumber(),
      isActive: variant.isActive,
      lineCount: variant.recipes[0]?.versions[0]?.ingredients.length ?? 0,
      temperature: variant.temperature,
      sizeOz: variant.sizeOz?.toNumber() ?? null,
      size: variant.size,
      color: variant.color,
      note: variant.note,
      propertyValues: variant.propertyValues,
      barcode: variant.barcode,
      wholesalePrice: variant.wholesalePrice?.toNumber() ?? null,
      wholesaleMinQty: variant.wholesaleMinQty,
      promoPrice: variant.promoPrice?.toNumber() ?? null,
      promoStartsOn: variant.promoStartsAt ? zonedDateKey(variant.promoStartsAt) : null,
      promoEndsOn: variant.promoEndsAt ? zonedDateKey(variant.promoEndsAt) : null,
      promoActive: promoActive(promoFields(variant)),
      neckCm: variant.neckCm?.toNumber() ?? null,
      chestCm: variant.chestCm?.toNumber() ?? null,
      backCm: variant.backCm?.toNumber() ?? null,
      weightMinKg: variant.weightMinKg?.toNumber() ?? null,
      weightMaxKg: variant.weightMaxKg?.toNumber() ?? null,
      stock: variant.stockItemId ? stockInfo.get(variant.stockItemId) ?? { onHand: 0, lots: [], lowStockAlert: null, storageLocation: null } : null,
      kitStock: variant._count.kitComponents > 0 ? (kitStock.get(variant.id) ?? 0) : null,
      cost: variant.stockItem?.suppliers[0]?.cost.toNumber() ?? null,
    })),
  }));
}

export type RecipeLineDetail = {
  id: string;
  ingredientId: string | null;
  composedRecipeId: string | null;
  refName: string;
  quantity: number;
  unit: string;
};

export type ModifierOptionDetail = {
  id: string;
  name: string;
  ingredientId: string | null;
  quantity: number | null;
  unit: string | null;
  priceDelta: number;
};

export type VariantRecipeDetail = {
  variantId: string;
  variantName: string;
  price: number;
  isActive: boolean;
  productId: string;
  productName: string;
  productImageUrl: string | null;
  productAllergenTags: string[];
  // Recordatorio de Pet Shop propio del producto (null = el general).
  productBusinessUnit: BusinessUnit;
  productReminderDays: number | null;
  productReminderMessage: string | null;
  productType: ProductType;
  categoryName: string;
  temperature: VariantTemperature | null;
  sizeOz: number | null;
  size: string | null;
  color: string | null;
  note: string | null;
  // Propiedades del producto y los valores de esta variante.
  productVariantProperties: string[];
  propertyValues: string[];
  // null si el producto es REVENTA_DIRECTA (no tiene receta que editar).
  recipeId: string | null;
  activeVersionNumber: number | null;
  lines: RecipeLineDetail[];
  // Alternativas de "Tipo de leche" ya guardadas (sin la opción "Entera",
  // que es automática) y opciones del grupo "Extras", si existen —
  // precargan las secciones del formulario al editar.
  milkOptions: ModifierOptionDetail[];
  extraOptions: ModifierOptionDetail[];
};

// Detalle de una variante para precargar el formulario de edición. A
// diferencia de antes, NO lanza si no hay receta activa — un producto
// REVENTA_DIRECTA (merch/souvenirs/tarjetas) nunca tiene una, y el
// formulario debe poder editar talla/color/nota igual.
export async function getVariantRecipeDetail(
  productVariantId: string
): Promise<VariantRecipeDetail> {
  const variant = await prisma.productVariant.findUniqueOrThrow({
    where: { id: productVariantId },
    include: {
      product: { include: { category: true } },
      modifierGroups: { include: { options: true } },
      recipes: {
        where: { kind: "PRODUCTO_VENDIBLE" },
        include: {
          versions: {
            where: { isActive: true },
            take: 1,
            include: {
              ingredients: {
                include: { ingredient: true, composedRecipe: true },
              },
            },
          },
        },
      },
    },
  });

  const recipe = variant.recipes[0] ?? null;
  const version = recipe?.versions[0] ?? null;

  const milkGroup = variant.modifierGroups.find((g) => g.name === "Tipo de leche");
  const extrasGroup = variant.modifierGroups.find((g) => g.name === "Extras");

  function toOptionDetail(o: { id: string; name: string; ingredientId: string | null; quantityDelta: unknown; unit: string | null; priceDelta: unknown }): ModifierOptionDetail {
    return {
      id: o.id,
      name: o.name,
      ingredientId: o.ingredientId,
      quantity: (o.quantityDelta as { toNumber(): number } | null)?.toNumber() ?? null,
      unit: o.unit,
      priceDelta: (o.priceDelta as { toNumber(): number }).toNumber(),
    };
  }

  return {
    variantId: variant.id,
    variantName: variant.name,
    price: variant.price.toNumber(),
    isActive: variant.isActive,
    productId: variant.product.id,
    productName: variant.product.name,
    productImageUrl: variant.product.imageUrl,
    productAllergenTags: variant.product.allergenTags,
    productBusinessUnit: variant.product.category.businessUnit,
    productReminderDays: variant.product.reminderDays,
    productReminderMessage: variant.product.reminderMessage,
    productType: variant.product.type,
    categoryName: variant.product.category.name,
    temperature: variant.temperature,
    sizeOz: variant.sizeOz?.toNumber() ?? null,
    size: variant.size,
    color: variant.color,
    note: variant.note,
    productVariantProperties: variant.product.variantProperties,
    propertyValues: variant.propertyValues,
    recipeId: recipe?.id ?? null,
    activeVersionNumber: version?.versionNumber ?? null,
    lines: (version?.ingredients ?? []).map((line) => ({
      id: line.id,
      ingredientId: line.ingredientId,
      composedRecipeId: line.composedRecipeId,
      refName: line.ingredient?.name ?? line.composedRecipe?.name ?? "(desconocido)",
      quantity: line.quantity.toNumber(),
      unit: line.unit,
    })),
    // La opción "Entera" (sin ingredientId, priceDelta 0) es automática —
    // no se precarga como fila editable, solo las alternativas reales.
    milkOptions: (milkGroup?.options ?? [])
      .filter((o) => o.ingredientId)
      .map(toOptionDetail),
    extraOptions: (extrasGroup?.options ?? []).map(toOptionDetail),
  };
}
