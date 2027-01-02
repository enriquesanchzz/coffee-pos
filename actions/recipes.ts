"use server";

import { DESCRIPTION_LENGTH } from "@/lib/store-sheet";
import { safeAction } from "@/lib/safe-action";
import { canHardDeleteProduct } from "@/lib/product-delete";
import { moveToTrash } from "@/lib/trash";
import { recordAudit } from "@/lib/audit";
import { diffFields } from "@/lib/audit-shared";
import { revalidatePath } from "next/cache";
import { Prisma, ProductType, UnitOfMeasure, VariantTemperature, type ChewLevel, type DogSize, type ItemCondition } from "@prisma/client";
import { isStoredImageUrl } from "@/lib/uploads";
import { prisma } from "@/lib/prisma";
import { DEFAULT_BRANCH_ID, DELIVERY_CATEGORY_ID } from "@/lib/constants";
import { getSessionEmployeeId, assertSessionEmployee, SessionExpiredError } from "@/lib/session";
import { requirePermission, requireAdminRole } from "@/lib/permissions";
import { addPetStockEntry, ensurePetStockItems, NO_SUPPLIER_NAME, setStockItemCost, supplierByName } from "@/lib/pet-stock";
import { saveStockItemSettings } from "@/lib/stock-item-settings";
import { recordRecipeCostSnapshot } from "@/lib/recipe-cost";
import { getVariantRecipeDetail } from "@/lib/recipes";
import { assertMoney, normalizeImageUrl, normalizeProductPhotos } from "@/lib/validation";
import { isBusinessUnit } from "@/lib/business-unit";
import { normalizeAllergenTags } from "@/lib/allergens";
import { canMoveToUnit, normalizeTraits } from "@/lib/product-traits";
import { generateInternalEan13, normalizeBarcode } from "@/lib/barcode";
import { canonicalBrand } from "@/lib/canonical-brand";
import { DOG_SIZES } from "@/lib/store-look";
import {
  cleanPropertyValues,
  duplicateCombination,
  legacyFields,
  normalizeProperties,
  variantNameFromValues,
} from "@/lib/variant-properties-shared";
import {
  BREED_LENGTH,
  BREEDS_MAX,
  CHEW_LEVELS,
  CONDITION_NOTE_LENGTH,
  ITEM_CONDITIONS,
  KEY_POINT_LENGTH,
  KEY_POINTS_MAX,
  cleanList,
  parseMeasure,
  validateWeights,
} from "@/lib/store-sheet";

export type CreateIngredientInput = {
  employeeId: string;
  name: string;
  categoryId: string;
  baseUnit: UnitOfMeasure;
  purchaseUnit: UnitOfMeasure;
  // Precio al cliente como extra libre; vacío/undefined = costo ÷ % de
  // food cost objetivo (ver extraPriceDelta en actions/pos.ts).
  extraUnitPrice?: number | null;
  // Extra curado del POS (Ingredient.soldAsExtra / extraName).
  soldAsExtra?: boolean;
  extraName?: string | null;
  // Presentación de compra (ver Ingredient.purchasePresentationName); ambos
  // vacíos = se compra en purchaseUnit/baseUnit.
  purchasePresentationName?: string | null;
  purchasePresentationSize?: number | null;
};

export const createIngredient = safeAction(async function createIngredient(input: CreateIngredientInput) {
  await assertSessionEmployee(input.employeeId);
  const name = input.name.trim();
  if (!name) {
    throw new Error("El nombre del ingrediente es obligatorio.");
  }

  await requirePermission(input.employeeId, DEFAULT_BRANCH_ID, "INVENTARIO_CREAR_ITEM");
  await requireAdminRole(input.employeeId, DEFAULT_BRANCH_ID);

  const ingredient = await prisma.ingredient.create({
    data: {
      name,
      categoryId: input.categoryId,
      baseUnit: input.baseUnit,
      purchaseUnit: input.purchaseUnit,
      extraUnitPrice:
        input.extraUnitPrice === undefined || input.extraUnitPrice === null || input.extraUnitPrice < 0
          ? null
          : input.extraUnitPrice,
      soldAsExtra: input.soldAsExtra ?? false,
      extraName: input.soldAsExtra ? input.extraName?.trim() || null : null,
      purchasePresentationName: input.purchasePresentationName?.trim() || null,
      purchasePresentationSize:
        input.purchasePresentationName?.trim() && input.purchasePresentationSize && input.purchasePresentationSize > 0
          ? input.purchasePresentationSize
          : null,
    },
  });

  revalidatePath("/productos");
  revalidatePath("/inventario");

  return {
    id: ingredient.id,
    name: ingredient.name,
    categoryId: ingredient.categoryId,
    baseUnit: ingredient.baseUnit,
    // Un ingrediente recién creado no tiene proveedor cotizado ni dosis
    // estándar todavía.
    costPerUnit: null,
    standardDoseQuantity: null,
    standardDoseUnit: null,
  };
});

export type RecipeLineInput = {
  ingredientId?: string;
  composedRecipeId?: string;
  quantity: number;
  unit: UnitOfMeasure;
};

function validateLines(lines: RecipeLineInput[], variantLabel: string) {
  if (lines.length === 0) {
    throw new Error(`${variantLabel}: agrega al menos un ingrediente a la receta.`);
  }

  const seenRefs = new Set<string>();
  for (const line of lines) {
    const hasIngredient = Boolean(line.ingredientId);
    const hasComposed = Boolean(line.composedRecipeId);
    if (hasIngredient === hasComposed) {
      throw new Error(
        `${variantLabel}: cada línea debe tener exactamente un ingrediente o ingrediente compuesto.`
      );
    }
    if (line.quantity <= 0) {
      throw new Error(`${variantLabel}: la cantidad de cada línea debe ser mayor a cero.`);
    }

    const ref = line.ingredientId ?? line.composedRecipeId!;
    if (seenRefs.has(ref)) {
      throw new Error(`${variantLabel}: no repitas el mismo ingrediente en dos líneas.`);
    }
    seenRefs.add(ref);
  }
}

// Filas de las secciones "Tipo de leche"/"Extras" del formulario — ver
// applyModifierGroups() más abajo.
export type ModifierOptionInput = {
  ingredientId: string;
  quantity: number;
  priceDelta: number;
};

export type CreateVariantInput = {
  name: string;
  price: number;
  lines: RecipeLineInput[];
  // Solo para bebidas (ProductType.RECETA) — ver puntos 3/4/5/7 de
  // "Módulo Productos".
  temperature?: VariantTemperature;
  sizeOz?: number;
  milkOptions?: ModifierOptionInput[];
  extraOptions?: ModifierOptionInput[];
  // Solo para merch/souvenirs (ProductType.REVENTA_DIRECTA).
  size?: string;
  color?: string;
  note?: string;
  // Valor de cada propiedad del producto (Product.variantProperties), en
  // orden. Con propiedades, el nombre puede venir vacío: sale de los valores.
  propertyValues?: string[];
  // Pet Shop de reventa, al dar de alta: piezas con las que arranca (y su
  // caducidad si el producto es comestible). Ver addPetStockEntry.
  initialStock?: number;
  initialExpiration?: string;
  // Número de lote de las existencias iniciales (perecederos).
  initialLot?: string;
  // Alta guiada: medidas de la prenda (texto del formulario; vacío = sin dato).
  measures?: { neckCm: string; chestCm: string; backCm: string; weightMinKg: string; weightMaxKg: string };
  // Costo por pieza (Pet Shop de reventa): se guarda en su artículo de
  // inventario con el proveedor elegido (o "Sin proveedor").
  cost?: number;
  // Pet Shop de reventa: avisar de stock bajo al quedar estas piezas o
  // menos, y dónde está en el almacén (lib/stock-item-settings.ts).
  lowStockAlert?: number;
  storageLocation?: string;
  // Código de barras del fabricante (escrito o escaneado) o generar uno interno.
  barcode?: string;
  generateBarcode?: boolean;
};

// Busca en las líneas de receta recién capturadas la que usa un
// ingrediente de categoría LECHE — es la base real de la receta, y se usa
// para generar automáticamente la opción "base" (sin costo) del grupo
// "Tipo de leche", sin que el admin tenga que capturarla a mano.
async function findBaseMilkLine(
  tx: Prisma.TransactionClient,
  lines: RecipeLineInput[]
): Promise<{ ingredientId: string; ingredientName: string; quantity: number } | null> {
  for (const line of lines) {
    if (!line.ingredientId) continue;
    const ingredient = await tx.ingredient.findUnique({ where: { id: line.ingredientId } });
    if (ingredient?.categoryId === "LECHE") {
      return { ingredientId: ingredient.id, ingredientName: ingredient.name, quantity: line.quantity };
    }
  }
  return null;
}

// Crea/actualiza los grupos "Tipo de leche" (sustitución real, isRequired
// false, allowMultiple false — la opción "base" se genera sola desde la
// receta) y "Extras" (adiciones puras, allowMultiple true) — mismo patrón
// ya usado en prisma/seed-lapso.ts, ahora expuesto como server action.
//
// Nota: solo agrega/actualiza opciones (upsert por id determinístico). No
// borra opciones que el admin quite del formulario — un ModifierOption ya
// usado en una venta no se puede borrar (SaleItemModifier.modifierOptionId
// es ON DELETE RESTRICT); quitarlas de verdad requiere Prisma Studio.
async function applyModifierGroups(
  tx: Prisma.TransactionClient,
  variantId: string,
  lines: RecipeLineInput[],
  milkOptions: ModifierOptionInput[],
  extraOptions: ModifierOptionInput[]
) {
  if (milkOptions.length > 0) {
    const groupId = `${variantId}-leche`;
    const group = await tx.variantModifierGroup.upsert({
      where: { id: groupId },
      update: {},
      create: { id: groupId, productVariantId: variantId, name: "Tipo de leche", isRequired: false, allowMultiple: false },
    });

    const baseMilk = await findBaseMilkLine(tx, lines);
    if (baseMilk) {
      await tx.modifierOption.upsert({
        where: { id: `${groupId}-base` },
        update: { name: baseMilk.ingredientName, priceDelta: 0 },
        create: { id: `${groupId}-base`, groupId: group.id, name: baseMilk.ingredientName, priceDelta: 0 },
      });
    }

    for (const opt of milkOptions) {
      if (opt.quantity <= 0) throw new Error("La cantidad de cada opción de leche debe ser mayor a cero.");
      const ingredient = await tx.ingredient.findUniqueOrThrow({ where: { id: opt.ingredientId } });
      const optionId = `${groupId}-${opt.ingredientId}`;
      await tx.modifierOption.upsert({
        where: { id: optionId },
        update: {
          name: ingredient.name,
          priceDelta: opt.priceDelta,
          ingredientId: opt.ingredientId,
          quantityDelta: opt.quantity,
          unit: ingredient.standardDoseUnit ?? ingredient.baseUnit,
          isSubstitution: true,
        },
        create: {
          id: optionId,
          groupId: group.id,
          name: ingredient.name,
          priceDelta: opt.priceDelta,
          ingredientId: opt.ingredientId,
          quantityDelta: opt.quantity,
          unit: ingredient.standardDoseUnit ?? ingredient.baseUnit,
          isSubstitution: true,
        },
      });
    }
  }

  if (extraOptions.length > 0) {
    const groupId = `${variantId}-extras`;
    const group = await tx.variantModifierGroup.upsert({
      where: { id: groupId },
      update: {},
      create: { id: groupId, productVariantId: variantId, name: "Extras", isRequired: false, allowMultiple: true },
    });

    for (const opt of extraOptions) {
      if (opt.quantity <= 0) throw new Error("La cantidad de cada extra debe ser mayor a cero.");
      const ingredient = await tx.ingredient.findUniqueOrThrow({ where: { id: opt.ingredientId } });
      const optionId = `${groupId}-${opt.ingredientId}`;
      await tx.modifierOption.upsert({
        where: { id: optionId },
        update: {
          name: ingredient.name,
          priceDelta: opt.priceDelta,
          ingredientId: opt.ingredientId,
          quantityDelta: opt.quantity,
          unit: ingredient.standardDoseUnit ?? ingredient.baseUnit,
          isSubstitution: false,
        },
        create: {
          id: optionId,
          groupId: group.id,
          name: ingredient.name,
          priceDelta: opt.priceDelta,
          ingredientId: opt.ingredientId,
          quantityDelta: opt.quantity,
          unit: ingredient.standardDoseUnit ?? ingredient.baseUnit,
          isSubstitution: false,
        },
      });
    }
  }
}

function productReminderDays(value: number | null) {
  if (value === null) return null;
  if (!Number.isInteger(value) || value < 0 || value > 365) {
    throw new Error("Los días del recordatorio deben ser un número entero entre 0 y 365.");
  }
  return value;
}

function productReminderMessage(value: string | null) {
  const text = value?.trim() ?? "";
  if (text.length > 500) throw new Error("El mensaje de recordatorio es muy largo (máximo 500 caracteres).");
  return text || null;
}

// Código interno (EAN-13 de uso en tienda) que nadie más tenga.
async function freeInternalBarcode(tx: Prisma.TransactionClient): Promise<string> {
  for (let attempt = 0; attempt < 10; attempt++) {
    const code = generateInternalEan13();
    if (!(await tx.productVariant.findUnique({ where: { barcode: code }, select: { id: true } }))) return code;
  }
  throw new Error("No se pudo generar un código único. Intenta de nuevo.");
}

// Costo por pieza al dar de alta (Pet Shop de reventa): el costo activo de
// su artículo de inventario, como si viniera de Compras, con su historial.
async function saveInitialCosts(
  tx: Prisma.TransactionClient,
  costs: { variantId: string; cost: number }[],
  supplierId: string | undefined,
  newSupplierName: string | undefined
) {
  const variants = await tx.productVariant.findMany({
    where: { id: { in: costs.map((c) => c.variantId) } },
    select: { id: true, stockItemId: true },
  });
  const items = new Map(variants.map((v) => [v.id, v.stockItemId]));
  const withItem = costs.filter((c) => items.get(c.variantId));
  if (withItem.length === 0) return;

  const typedName = newSupplierName?.replace(/\s+/g, " ").trim();
  if (typedName && typedName.length > 120) throw new Error("El nombre del proveedor puede tener hasta 120 caracteres.");
  let supplier;
  if (supplierId) {
    supplier = await tx.supplier.findFirst({ where: { id: supplierId, isActive: true } });
    if (!supplier) throw new Error("Ese proveedor ya no está activo. Elige otro.");
  } else {
    supplier = await supplierByName(tx, typedName || NO_SUPPLIER_NAME);
  }

  for (const { variantId, cost } of withItem) {
    const ingredientId = items.get(variantId)!;
    const link = await tx.ingredientSupplier.create({
      data: { ingredientId, supplierId: supplier.id, cost, costUnit: "PIEZA", isSelected: true },
    });
    await tx.ingredientCostHistory.create({
      data: { ingredientId, ingredientSupplierId: link.id, previousCost: null, newCost: cost, costUnit: "PIEZA", source: "Alta del producto" },
    });
  }
}

export type CreateProductWithRecipeInput = {
  employeeId: string;
  productName: string;
  // En qué cambian las variantes, hasta 2 (lib/variant-properties-shared.ts).
  variantProperties?: string[];
  imageUrl?: string;
  // Galería (la primera es la principal); si viene, reemplaza a imageUrl.
  // El alta guiada la pide: al menos una foto.
  photos?: string[];
  // false = se vende en caja pero no aparece en la tienda en línea.
  showOnline?: boolean;
  // Texto para la tienda en línea (Pet Shop).
  onlineDescription?: string;
  // Marca (Pet Shop, lib/product-brand.ts).
  brand?: string;
  // Pet Shop comestible (snacks, premios): pide caducidad en cada entrada.
  tracksExpiration?: boolean;
  // Lo que contiene, para las alertas de alergias de mascotas.
  allergenTags?: string[];
  categoryId?: string;
  newCategoryName?: string;
  newCategoryIcon?: string;
  newCategoryBusinessUnit?: string;
  // Categoría nueva como subcategoría de otra (hereda su negocio) y lo que
  // pide al dar de alta (lib/product-traits.ts). Sin traits, hereda.
  newCategoryParentId?: string;
  newCategoryTraits?: string[];
  // Ficha de la tienda (lib/store-sheet.ts), solo lo que pide la categoría.
  keyPoints?: string[];
  chewLevel?: ChewLevel | null;
  dogSizes?: DogSize[];
  condition?: ItemCondition | null;
  conditionNote?: string;
  breedExamples?: string[];
  // Proveedor del costo: uno existente, uno nuevo por nombre o ninguno
  // ("Sin proveedor").
  supplierId?: string;
  newSupplierName?: string;
  // RECETA (bebida con receta, default) o REVENTA_DIRECTA (merch/
  // souvenirs/tarjetas — sin receta, con talla/color/nota en su lugar).
  type?: ProductType;
  variants: CreateVariantInput[];
};

// Alta completa de un producto vendible: Product + BranchProduct (para que
// aparezca de inmediato en el catálogo del POS de la sucursal por defecto,
// ver lib/catalog.ts) + por cada variante su ProductVariant y, si el
// producto es RECETA, su Recipe (PRODUCTO_VENDIBLE) + RecipeVersion v1
// activa + líneas + grupos de modificador opcionales. Si es
// REVENTA_DIRECTA, la variante se crea sin receta, con talla/color/nota.
export const createProductWithRecipe = safeAction(async function createProductWithRecipe(input: CreateProductWithRecipeInput) {
  await assertSessionEmployee(input.employeeId);

  const productName = input.productName.trim();
  if (!productName) {
    throw new Error("El nombre del producto es obligatorio.");
  }
  if (input.variants.length === 0) {
    throw new Error("Agrega al menos una variante.");
  }

  const type = input.type ?? "RECETA";

  // Propiedades: cada variante captura su valor y su nombre sale de ellos.
  const variantProperties = normalizeProperties(input.variantProperties ?? []);
  const propertyRows = input.variants.map((v, i) =>
    variantProperties.length > 0 ? cleanPropertyValues(variantProperties, v.propertyValues ?? [], `Variante ${i + 1}`) : []
  );
  if (variantProperties.length > 0) {
    const repeated = duplicateCombination(propertyRows);
    if (repeated) throw new Error(`Hay dos variantes ${repeated}: cambia alguna.`);
    input.variants = input.variants.map((v, i) => ({
      ...v,
      name: v.name.trim() || variantNameFromValues(propertyRows[i]),
      ...legacyFields(variantProperties, propertyRows[i]),
    }));
  }

  for (const variant of input.variants) {
    if (!variant.name.trim()) {
      throw new Error("Cada variante necesita un nombre.");
    }
    if (variant.price <= 0) {
      throw new Error(`${variant.name}: el precio debe ser mayor a cero.`);
    }
    assertMoney(variant.price, `${variant.name}: el precio`);
    if (type === "RECETA") {
      validateLines(variant.lines, variant.name);
    }
  }

  const newCategoryName = input.newCategoryName?.trim();
  if (!input.categoryId && !newCategoryName) {
    throw new Error("Elige una categoría o captura el nombre de una nueva.");
  }
  // Obligatorios del alta (dic 2026): foto siempre; en Pet Shop de reventa
  // también el costo de cada variante (en Cafetería las bebidas lo sacan
  // de su receta).
  if (!input.photos || input.photos.filter((u) => u.trim()).length === 0) {
    throw new Error("Sube al menos una foto del producto.");
  }
  const unitForRules = input.categoryId
    ? (await prisma.productCategory.findUnique({ where: { id: input.categoryId }, select: { businessUnit: true } }))?.businessUnit
    : input.newCategoryParentId
      ? (await prisma.productCategory.findUnique({ where: { id: input.newCategoryParentId }, select: { businessUnit: true } }))?.businessUnit
      : isBusinessUnit(input.newCategoryBusinessUnit)
        ? input.newCategoryBusinessUnit
        : "CAFE";
  if (unitForRules === "PET_SHOP" && type === "REVENTA_DIRECTA") {
    const noCost = input.variants.find((v) => !(v.cost !== undefined && v.cost > 0));
    if (noCost) throw new Error(input.variants.length > 1 ? `${noCost.name}: captura el costo por pieza.` : "Captura el costo por pieza.");
  }

  // Ficha de la tienda y medidas (mismas reglas que Productos → tienda).
  const conditionNote = input.conditionNote?.replace(/\s+/g, " ").trim() ?? "";
  if (conditionNote.length > CONDITION_NOTE_LENGTH) {
    throw new Error(`La nota del estado puede tener hasta ${CONDITION_NOTE_LENGTH} caracteres.`);
  }
  const variantMeasures = input.variants.map((v) => {
    if (!v.measures) return null;
    const row = {
      neckCm: parseMeasure(v.measures.neckCm, "Cuello", 200),
      chestCm: parseMeasure(v.measures.chestCm, "Pecho", 250),
      backCm: parseMeasure(v.measures.backCm, "Lomo", 200),
      weightMinKg: parseMeasure(v.measures.weightMinKg, "Peso mínimo", 150),
      weightMaxKg: parseMeasure(v.measures.weightMaxKg, "Peso máximo", 150),
    };
    validateWeights(row.weightMinKg, row.weightMaxKg);
    return row;
  });
  for (const v of input.variants) {
    if (v.cost !== undefined) {
      if (!(v.cost >= 0)) throw new Error(`${v.name}: el costo no puede ser negativo.`);
      assertMoney(v.cost, `${v.name}: el costo`);
    }
  }
  // Códigos del fabricante: válidos, sin repetir y libres.
  const manualCodes = input.variants.map((v) => {
    if (v.generateBarcode || !v.barcode?.trim()) return null;
    const { code, error } = normalizeBarcode(v.barcode);
    if (error) throw new Error(`${v.name}: ${error}`);
    return code;
  });
  const typedCodes = manualCodes.filter((c): c is string => !!c);
  if (new Set(typedCodes).size !== typedCodes.length) throw new Error("Dos variantes tienen el mismo código de barras.");
  if (typedCodes.length > 0) {
    const taken = await prisma.productVariant.findFirst({
      where: { barcode: { in: typedCodes } },
      select: { barcode: true, name: true, product: { select: { name: true } } },
    });
    if (taken) throw new Error(`El código ${taken.barcode} ya es de ${taken.product.name} (${taken.name}).`);
  }

  await requirePermission(input.employeeId, DEFAULT_BRANCH_ID, "PRODUCTO_CREAR");
  await requireAdminRole(input.employeeId, DEFAULT_BRANCH_ID);

  const productId = await prisma.$transaction(async (tx) => {
    let category;
    if (newCategoryName) {
      const parent = input.newCategoryParentId
        ? await tx.productCategory.findUniqueOrThrow({ where: { id: input.newCategoryParentId } })
        : null;
      if (parent?.parentId) throw new Error("Las subcategorías van dentro de una categoría principal.");
      const businessUnit = parent
        ? parent.businessUnit
        : isBusinessUnit(input.newCategoryBusinessUnit)
          ? input.newCategoryBusinessUnit
          : "CAFE";
      if (await tx.productCategory.findUnique({ where: { name: newCategoryName } })) {
        throw new Error(`Ya existe la categoría "${newCategoryName}": elígela de la lista.`);
      }
      const ownTraits = input.newCategoryTraits !== undefined;
      category = await tx.productCategory.create({
        data: {
          name: newCategoryName,
          icon: input.newCategoryIcon || null,
          parentId: parent?.id ?? null,
          businessUnit,
          traits: ownTraits ? normalizeTraits(input.newCategoryTraits, businessUnit) : [],
          inheritTraits: !!parent && !ownTraits,
        },
      });
    } else {
      category = await tx.productCategory.findUniqueOrThrow({ where: { id: input.categoryId } });
    }

    const photos = input.photos ? normalizeProductPhotos(input.photos) : null;
    const onlineDescription = input.onlineDescription?.trim() || null;
    if (onlineDescription && onlineDescription.length > DESCRIPTION_LENGTH) {
      throw new Error("La descripción puede tener hasta 3000 caracteres.");
    }
    const product = await tx.product.create({
      data: {
        name: productName,
        imageUrl: photos ? photos.imageUrl : normalizeImageUrl(input.imageUrl),
        imageUrls: photos?.imageUrls ?? [],
        onlineDescription,
        brand: await canonicalBrand(tx, input.brand),
        tracksExpiration: type === "REVENTA_DIRECTA" && input.tracksExpiration === true,
        allergenTags: normalizeAllergenTags(input.allergenTags, "Lo que contiene"),
        categoryId: category.id,
        type,
        keyPoints: cleanList(input.keyPoints ?? [], KEY_POINTS_MAX, KEY_POINT_LENGTH),
        chewLevel: CHEW_LEVELS.find((c) => c.value === input.chewLevel)?.value ?? null,
        dogSizes: DOG_SIZES.map((d) => d.value).filter((d) => (input.dogSizes ?? []).includes(d)),
        condition: ITEM_CONDITIONS.find((c) => c.value === input.condition)?.value ?? null,
        conditionNote: conditionNote || null,
        breedExamples: cleanList(input.breedExamples ?? [], BREEDS_MAX, BREED_LENGTH),
        showOnline: input.showOnline ?? true,
        variantProperties,
      },
    });

    await tx.branchProduct.create({
      data: { branchId: DEFAULT_BRANCH_ID, productId: product.id, isActive: true },
    });

    const stockToAdd: { variantId: string; quantity: number; expirationDate?: string; lotNumber?: string }[] = [];
    const stockSettings: { variantId: string; lowStockAlert?: number; storageLocation?: string }[] = [];
    const costs: { variantId: string; cost: number }[] = [];
    for (const [index, variant] of input.variants.entries()) {
      const createdVariant = await tx.productVariant.create({
        data: {
          productId: product.id,
          name: variant.name.trim(),
          price: variant.price,
          temperature: variant.temperature ?? null,
          sizeOz: variant.sizeOz ?? null,
          size: variant.size?.trim() || null,
          color: variant.color?.trim() || null,
          note: variant.note?.trim() || null,
          propertyValues: propertyRows[index],
          ...(variantMeasures[index] ?? {}),
          barcode: variant.generateBarcode ? await freeInternalBarcode(tx) : manualCodes[index],
        },
      });
      if (variant.cost !== undefined && variant.cost > 0) costs.push({ variantId: createdVariant.id, cost: variant.cost });
      if (variant.lowStockAlert !== undefined || variant.storageLocation?.trim()) {
        stockSettings.push({ variantId: createdVariant.id, lowStockAlert: variant.lowStockAlert, storageLocation: variant.storageLocation });
      }
      if (variant.initialStock && variant.initialStock > 0) {
        stockToAdd.push({
          variantId: createdVariant.id,
          quantity: variant.initialStock,
          expirationDate: variant.initialExpiration,
          lotNumber: variant.initialLot,
        });
      }

      if (type === "RECETA") {
        const recipe = await tx.recipe.create({
          data: { kind: "PRODUCTO_VENDIBLE", productVariantId: createdVariant.id },
        });

        const version = await tx.recipeVersion.create({
          data: { recipeId: recipe.id, versionNumber: 1, isActive: true },
        });

        await tx.recipeIngredient.createMany({
          data: variant.lines.map((line) => ({
            recipeVersionId: version.id,
            ingredientId: line.ingredientId,
            composedRecipeId: line.composedRecipeId,
            quantity: line.quantity,
            unit: line.unit,
          })),
        });

        await recordRecipeCostSnapshot(tx, version.id, "Alta de producto");
        await applyModifierGroups(tx, createdVariant.id, variant.lines, variant.milkOptions ?? [], variant.extraOptions ?? []);
      }
    }

    // Pet Shop de reventa: artículo de inventario por variante
    // (lib/pet-stock.ts) y, si se capturaron, sus existencias iniciales.
    await ensurePetStockItems(tx);
    for (const entry of stockToAdd) {
      await addPetStockEntry(tx, { ...entry, employeeId: input.employeeId, note: "Existencias iniciales (alta del producto)" });
    }
    if (costs.length > 0) await saveInitialCosts(tx, costs, input.supplierId, input.newSupplierName);
    if (stockSettings.length > 0) {
      const items = await tx.productVariant.findMany({
        where: { id: { in: stockSettings.map((x) => x.variantId) } },
        select: { id: true, stockItemId: true },
      });
      const itemOf = new Map(items.map((i) => [i.id, i.stockItemId]));
      for (const x of stockSettings) {
        const ingredientId = itemOf.get(x.variantId);
        if (ingredientId) await saveStockItemSettings(tx, ingredientId, { lowStockAlert: x.lowStockAlert, storageLocation: x.storageLocation });
      }
    }

    return product.id;
  });

  revalidatePath("/productos");
  revalidatePath("/pos");

  return { id: productId };
});

export type AddVariantToProductInput = {
  employeeId: string;
  productId: string;
  variant: CreateVariantInput;
};

// Agrega una variante nueva a un producto YA EXISTENTE (punto 2, "Módulo
// Productos") — mismo cuerpo que la parte "por variante" de
// createProductWithRecipe, pero sin crear el producto.
export const addVariantToProduct = safeAction(async function addVariantToProduct(input: AddVariantToProductInput) {
  await assertSessionEmployee(input.employeeId);

  // Producto con propiedades: los valores de la variante, en su orden; el
  // nombre sale de ellos si no se escribe otro.
  const owner = await prisma.product.findUnique({ where: { id: input.productId }, select: { variantProperties: true } });
  const properties = owner?.variantProperties ?? [];
  const values = properties.length > 0 ? cleanPropertyValues(properties, input.variant.propertyValues ?? []) : [];
  const variant = properties.length > 0
    ? { ...input.variant, name: input.variant.name.trim() || variantNameFromValues(values), ...legacyFields(properties, values) }
    : input.variant;
  if (!variant.name.trim()) {
    throw new Error("La variante necesita un nombre.");
  }
  if (variant.price <= 0) {
    throw new Error("El precio debe ser mayor a cero.");
  }
  assertMoney(variant.price, "El precio");

  await requirePermission(input.employeeId, DEFAULT_BRANCH_ID, "PRODUCTO_CREAR");
  await requireAdminRole(input.employeeId, DEFAULT_BRANCH_ID);

  const variantId = await prisma.$transaction(async (tx) => {
    const product = await tx.product.findUniqueOrThrow({ where: { id: input.productId } });

    if (product.type === "RECETA") {
      validateLines(variant.lines, variant.name);
    }

    const createdVariant = await tx.productVariant.create({
      data: {
        productId: product.id,
        name: variant.name.trim(),
        price: variant.price,
        temperature: variant.temperature ?? null,
        sizeOz: variant.sizeOz ?? null,
        size: variant.size?.trim() || null,
        color: variant.color?.trim() || null,
        note: variant.note?.trim() || null,
        propertyValues: values,
      },
    });

    if (product.type === "RECETA") {
      const recipe = await tx.recipe.create({
        data: { kind: "PRODUCTO_VENDIBLE", productVariantId: createdVariant.id },
      });
      const version = await tx.recipeVersion.create({
        data: { recipeId: recipe.id, versionNumber: 1, isActive: true },
      });
      await tx.recipeIngredient.createMany({
        data: variant.lines.map((line) => ({
          recipeVersionId: version.id,
          ingredientId: line.ingredientId,
          composedRecipeId: line.composedRecipeId,
          quantity: line.quantity,
          unit: line.unit,
        })),
      });
      await recordRecipeCostSnapshot(tx, version.id, "Nueva variante");
      await applyModifierGroups(tx, createdVariant.id, variant.lines, variant.milkOptions ?? [], variant.extraOptions ?? []);
    }

    return createdVariant.id;
  });

  // Pet Shop de reventa: artículo de inventario por variante (lib/pet-stock.ts).
  await ensurePetStockItems();
  revalidatePath("/productos");
  revalidatePath("/pos");

  return { variantId };
});

export type UpdateVariantRecipeInput = {
  employeeId: string;
  variantId: string;
  name: string;
  price: number;
  isActive: boolean;
  lines: RecipeLineInput[];
  temperature?: VariantTemperature;
  sizeOz?: number;
  milkOptions?: ModifierOptionInput[];
  extraOptions?: ModifierOptionInput[];
  size?: string;
  color?: string;
  note?: string;
  // Valores de las propiedades del producto (Product.variantProperties).
  propertyValues?: string[];
  // Nivel producto (no de la variante) — se actualiza vía el producto
  // dueño de esta variante.
  imageUrl?: string;
  allergenTags?: string[];
  // Recordatorio de Pet Shop del producto: null = el general de
  // Configuración → Recordatorios; días 0 = nunca para este producto.
  reminderDays?: number | null;
  reminderMessage?: string | null;
};

// Editar la receta de una variante existente NO sobreescribe las líneas de
// la versión activa: desactiva esa RecipeVersion (effectiveTo = ahora) y
// crea la siguiente, para preservar el costeo exacto de ventas ya hechas
// contra la versión anterior (ver comentario en RecipeVersion del schema).
// Si el producto es REVENTA_DIRECTA (sin receta), solo actualiza los
// campos de la variante — no hay líneas ni grupos que tocar.
export const updateVariantRecipe = safeAction(async function updateVariantRecipe(input: UpdateVariantRecipeInput) {
  await assertSessionEmployee(input.employeeId);

  const owner = await prisma.productVariant.findUnique({
    where: { id: input.variantId },
    select: { product: { select: { variantProperties: true } } },
  });
  const properties = owner?.product.variantProperties ?? [];
  const values =
    properties.length > 0 && input.propertyValues !== undefined ? cleanPropertyValues(properties, input.propertyValues) : null;
  if (values) {
    input = { ...input, name: input.name.trim() || variantNameFromValues(values), ...legacyFields(properties, values) };
  }
  const name = input.name.trim();
  if (!name) {
    throw new Error("El nombre de la variante es obligatorio.");
  }
  if (input.price <= 0) {
    throw new Error("El precio debe ser mayor a cero.");
  }
  assertMoney(input.price, "El precio");

  await requirePermission(input.employeeId, DEFAULT_BRANCH_ID, "RECETA_MODIFICAR");
  await requireAdminRole(input.employeeId, DEFAULT_BRANCH_ID);

  const beforeVariant = await prisma.productVariant.findUnique({
    where: { id: input.variantId },
    select: { name: true, price: true, isActive: true },
  });

  await prisma.$transaction(async (tx) => {
    const updatedVariant = await tx.productVariant.update({
      where: { id: input.variantId },
      data: {
        name,
        price: input.price,
        isActive: input.isActive,
        temperature: input.temperature ?? null,
        sizeOz: input.sizeOz ?? null,
        size: input.size?.trim() || null,
        color: input.color?.trim() || null,
        note: input.note?.trim() || null,
        ...(values ? { propertyValues: values } : {}),
      },
      include: { product: true },
    });

    const variantChanges = diffFields(
      beforeVariant ? { nombre: beforeVariant.name, precio: beforeVariant.price, activo: beforeVariant.isActive } : null,
      { nombre: updatedVariant.name, precio: updatedVariant.price, activo: updatedVariant.isActive }
    );
    await recordAudit(
      {
        action: variantChanges.precio ? "catalogo.precio" : "catalogo.producto",
        actorId: input.employeeId,
        summary: variantChanges.precio
          ? `${updatedVariant.product.name} (${updatedVariant.name}): $${variantChanges.precio.antes} → $${variantChanges.precio.despues}`
          : `Editó ${updatedVariant.product.name} (${updatedVariant.name})`,
        entityType: "Product",
        entityId: updatedVariant.productId,
        details: { variante: updatedVariant.id, cambios: variantChanges },
      },
      tx
    );

    if (
      input.imageUrl !== undefined ||
      input.allergenTags !== undefined ||
      input.reminderDays !== undefined ||
      input.reminderMessage !== undefined
    ) {
      await tx.product.update({
        where: { id: updatedVariant.productId },
        data: {
          imageUrl: input.imageUrl === undefined ? undefined : normalizeImageUrl(input.imageUrl),
          allergenTags: input.allergenTags === undefined ? undefined : normalizeAllergenTags(input.allergenTags, "Lo que contiene"),
          reminderDays: input.reminderDays === undefined ? undefined : productReminderDays(input.reminderDays),
          reminderMessage: input.reminderMessage === undefined ? undefined : productReminderMessage(input.reminderMessage),
        },
      });
    }

    if (updatedVariant.product.type !== "RECETA") {
      // Merch/souvenirs/tarjetas: sin receta que versionar.
      return;
    }

    validateLines(input.lines, name);

    const recipe = await tx.recipe.findFirst({
      where: { productVariantId: input.variantId, kind: "PRODUCTO_VENDIBLE" },
      include: { versions: { orderBy: { versionNumber: "desc" }, take: 1 } },
    });
    if (!recipe) {
      throw new Error("Esta variante no tiene una receta — no se puede editar así.");
    }

    const latestVersion = recipe.versions[0];
    const nextVersionNumber = (latestVersion?.versionNumber ?? 0) + 1;

    if (latestVersion?.isActive) {
      await tx.recipeVersion.update({
        where: { id: latestVersion.id },
        data: { isActive: false, effectiveTo: new Date() },
      });
    }

    const newVersion = await tx.recipeVersion.create({
      data: { recipeId: recipe.id, versionNumber: nextVersionNumber, isActive: true },
    });

    await tx.recipeIngredient.createMany({
      data: input.lines.map((line) => ({
        recipeVersionId: newVersion.id,
        ingredientId: line.ingredientId,
        composedRecipeId: line.composedRecipeId,
        quantity: line.quantity,
        unit: line.unit,
      })),
    });

    await recordRecipeCostSnapshot(tx, newVersion.id, "Edición de receta");
    await applyModifierGroups(tx, input.variantId, input.lines, input.milkOptions ?? [], input.extraOptions ?? []);
  });

  // Pet Shop de reventa: artículo de inventario por variante (lib/pet-stock.ts).
  await ensurePetStockItems();
  revalidatePath("/productos");
  revalidatePath("/pos");

  return { variantId: input.variantId };
});

// Envoltura delgada de lib/recipes.ts (lectura pura) como Server Action —
// el workspace de /productos (client) la llama al abrir una variante
// desde el menú de variantes, en vez de precargar el detalle completo
// (recetas, modificadores) de todo el catálogo de una vez.
export const fetchVariantRecipeDetail = safeAction(async function fetchVariantRecipeDetail(variantId: string) {
  // Costos de receta: misma regla que la página /productos que lo usa.
  const employeeId = await getSessionEmployeeId();
  if (!employeeId) {
    throw new SessionExpiredError("Necesitas iniciar sesión para ver la receta.");
  }
  await requireAdminRole(employeeId, DEFAULT_BRANCH_ID);
  return getVariantRecipeDetail(variantId);
});

export type UpdateProductCategoryInput = {
  employeeId: string;
  categoryId: string;
  name: string;
  icon?: string;
  parentId?: string;
  // Solo cuenta en categorías raíz: una subcategoría hereda la de su padre.
  businessUnit?: string;
  // Etiqueta corta de la tienda en línea (tarjeta). Vacío = el nombre.
  shortName?: string;
  // Foto en la tienda en línea (categorías principales). Vacía = automática.
  imageUrl?: string;
  // Qué pide el alta de sus productos (lib/product-traits.ts). En una
  // subcategoría, inheritTraits = usar los de su categoría padre.
  traits?: string[];
  inheritTraits?: boolean;
};

// Solo fotos subidas aquí (lib/uploads.ts).
function categoryPhoto(url: string | undefined): string | null {
  if (!url) return null;
  if (!isStoredImageUrl(url)) throw new Error("Sube la foto de la categoría otra vez.");
  return url;
}

// Primera UI real para editar una categoría ya existente (antes solo se
// creaban, vía "+ Nueva categoría" dentro de Nuevo producto) — nombre,
// ícono (components/productos/category-icon-picker.tsx) y categoría
// padre.
export const updateProductCategory = safeAction(async function updateProductCategory(input: UpdateProductCategoryInput) {
  await assertSessionEmployee(input.employeeId);
  const name = input.name.trim();
  if (!name) {
    throw new Error("El nombre de la categoría es obligatorio.");
  }
  const shortName = input.shortName?.trim();
  if (shortName && shortName.length > 24) throw new Error("El nombre corto puede tener hasta 24 caracteres.");
  if (input.parentId === input.categoryId) {
    throw new Error("Una categoría no puede ser su propia categoría padre.");
  }

  await requirePermission(input.employeeId, DEFAULT_BRANCH_ID, "PRODUCTO_CREAR");
  await requireAdminRole(input.employeeId, DEFAULT_BRANCH_ID);

  const parent = input.parentId
    ? await prisma.productCategory.findUniqueOrThrow({ where: { id: input.parentId }, select: { businessUnit: true, parentId: true } })
    : null;
  const current = await prisma.productCategory.findUniqueOrThrow({
    where: { id: input.categoryId },
    select: { businessUnit: true, _count: { select: { children: true } } },
  });
  // Solo 2 niveles: una categoría con subcategorías no puede ir dentro de otra,
  // ni una subcategoría ser padre.
  if (parent && current._count.children > 0) {
    throw new Error("Esta categoría tiene subcategorías: no puede ir dentro de otra.");
  }
  if (parent?.parentId) throw new Error("Las subcategorías van dentro de una categoría principal.");
  const taken = await prisma.productCategory.findFirst({
    where: { name: { equals: name, mode: "insensitive" }, id: { not: input.categoryId } },
    select: { name: true },
  });
  if (taken) throw new Error(`Ya existe la categoría "${taken.name}".`);
  const businessUnit = parent
    ? parent.businessUnit
    : isBusinessUnit(input.businessUnit)
      ? input.businessUnit
      : current.businessUnit;

  // La unidad se decide en la raíz y baja a sus subcategorías, así nunca
  // quedan desalineadas (una subcategoría "Pet Shop" bajo una raíz "Café").
  await prisma.$transaction([
    prisma.productCategory.update({
      where: { id: input.categoryId },
      data: {
        name,
        icon: input.icon || null,
        parentId: input.parentId || null,
        businessUnit,
        ...(input.shortName !== undefined ? { shortName: shortName || null } : {}),
        ...(input.imageUrl !== undefined ? { imageUrl: categoryPhoto(input.imageUrl) } : {}),
        ...(input.traits !== undefined ? { traits: normalizeTraits(input.traits, businessUnit) } : {}),
        ...(input.inheritTraits !== undefined ? { inheritTraits: input.inheritTraits } : {}),
      },
    }),
    prisma.productCategory.updateMany({ where: { parentId: input.categoryId }, data: { businessUnit } }),
  ]);

  // Pet Shop de reventa: artículo de inventario por variante (lib/pet-stock.ts).
  await ensurePetStockItems();
  revalidatePath("/productos");
  revalidatePath("/pos");
  revalidatePath("/tienda", "layout");
});

export type CreateProductCategoryInput = Omit<UpdateProductCategoryInput, "categoryId">;

// "+ Nueva categoría" de la lista de categorías en /productos: mismas
// reglas que la categoría nueva dentro de Nuevo producto, sin producto.
export const createProductCategory = safeAction(async function createProductCategory(
  input: CreateProductCategoryInput
): Promise<{ id: string }> {
  await assertSessionEmployee(input.employeeId);
  const name = input.name.trim();
  if (!name) throw new Error("El nombre de la categoría es obligatorio.");
  if (name.length > 60) throw new Error("El nombre puede tener hasta 60 caracteres.");
  const shortName = input.shortName?.trim();
  if (shortName && shortName.length > 24) throw new Error("El nombre corto puede tener hasta 24 caracteres.");

  await requirePermission(input.employeeId, DEFAULT_BRANCH_ID, "PRODUCTO_CREAR");
  await requireAdminRole(input.employeeId, DEFAULT_BRANCH_ID);

  const parent = input.parentId
    ? await prisma.productCategory.findUniqueOrThrow({
        where: { id: input.parentId },
        select: { id: true, parentId: true, businessUnit: true },
      })
    : null;
  if (parent?.parentId) throw new Error("Las subcategorías van dentro de una categoría principal.");
  const businessUnit = parent ? parent.businessUnit : isBusinessUnit(input.businessUnit) ? input.businessUnit : "CAFE";

  const taken = await prisma.productCategory.findFirst({
    where: { name: { equals: name, mode: "insensitive" } },
    select: { name: true },
  });
  if (taken) throw new Error(`Ya existe la categoría "${taken.name}".`);

  const inheritTraits = !!parent && input.inheritTraits !== false;
  const category = await prisma.productCategory.create({
    data: {
      name,
      shortName: !parent && shortName ? shortName : null,
      imageUrl: parent ? null : categoryPhoto(input.imageUrl),
      icon: input.icon || null,
      parentId: parent?.id ?? null,
      businessUnit,
      traits: inheritTraits ? [] : normalizeTraits(input.traits ?? [], businessUnit),
      inheritTraits,
    },
    select: { id: true },
  });

  revalidatePath("/productos");
  return { id: category.id };
});

// Vista de producto (tabla con todas sus variantes): precio, costo por pieza
// (Pet Shop de reventa) y si está activa, varias a la vez. La receta, modificadores y demás campos se
// siguen editando al abrir cada variante (updateVariantRecipe).
export const updateVariantsQuick = safeAction(async function updateVariantsQuick(input: {
  employeeId: string;
  productId: string;
  // cost: solo si cambió.
  variants: { variantId: string; price: number; isActive: boolean; cost?: number }[];
}) {
  await assertSessionEmployee(input.employeeId);
  await requirePermission(input.employeeId, DEFAULT_BRANCH_ID, "RECETA_MODIFICAR");
  await requireAdminRole(input.employeeId, DEFAULT_BRANCH_ID);
  if (input.variants.length === 0) return;
  for (const v of input.variants) {
    if (!(v.price > 0)) throw new Error("Cada precio debe ser mayor a cero.");
    assertMoney(v.price, "El precio");
    if (v.cost !== undefined) {
      if (!(v.cost > 0)) throw new Error("Cada costo debe ser mayor a cero.");
      assertMoney(v.cost, "El costo");
    }
  }
  await prisma.$transaction(async (tx) => {
    const owned = await tx.productVariant.count({
      where: { id: { in: input.variants.map((v) => v.variantId) }, productId: input.productId },
    });
    if (owned !== new Set(input.variants.map((v) => v.variantId)).size) {
      throw new Error("Alguna variante no pertenece a este producto.");
    }
    const before = await tx.productVariant.findMany({
      where: { id: { in: input.variants.map((v) => v.variantId) } },
      select: { id: true, name: true, price: true, isActive: true, stockItemId: true, product: { select: { name: true } } },
    });
    const oldCosts = new Map<string, number | null>();
    for (const v of input.variants) {
      if (v.cost !== undefined) {
        const stockItemId = before.find((b) => b.id === v.variantId)?.stockItemId;
        if (!stockItemId) throw new Error("El costo solo se captura aquí en productos de reventa de Pet Shop.");
        oldCosts.set(v.variantId, await setStockItemCost(tx, stockItemId, v.cost));
      }
      await tx.productVariant.update({
        where: { id: v.variantId },
        data: { price: Math.round(v.price * 100) / 100, isActive: v.isActive },
      });
    }
    const lines: string[] = [];
    const cambios: Record<string, ReturnType<typeof diffFields>> = {};
    for (const v of input.variants) {
      const old = before.find((b) => b.id === v.variantId);
      if (!old) continue;
      const diff = diffFields(
        { precio: old.price, activo: old.isActive, costo: oldCosts.get(v.variantId) ?? null },
        { precio: Math.round(v.price * 100) / 100, activo: v.isActive, costo: v.cost ?? null }
      );
      if (Object.keys(diff).length === 0) continue;
      cambios[old.name] = diff;
      if (diff.precio) lines.push(`${old.name} $${diff.precio.antes} → $${diff.precio.despues}`);
      if (diff.costo) lines.push(`${old.name} costo ${diff.costo.antes ? `$${diff.costo.antes}` : "sin capturar"} → $${diff.costo.despues}`);
      if (diff.activo) lines.push(`${old.name} ${v.isActive ? "activada" : "desactivada"}`);
    }
    if (lines.length > 0) {
      const priced = Object.values(cambios).some((d) => d.precio);
      await recordAudit(
        {
          action: priced ? "catalogo.precio" : "catalogo.producto",
          actorId: input.employeeId,
          summary: `${before[0]?.product.name ?? "Producto"}: ${lines.join("; ")}`,
          entityType: "Product",
          entityId: input.productId,
          details: { cambios },
        },
        tx
      );
    }
  });
  revalidatePath("/productos");
  revalidatePath("/pos");
});

// Productos que el sistema necesita (envíos de la tienda en línea): no se borran.
const PROTECTED_PRODUCT_IDS = new Set(["tienda-envio-producto"]);

export type DeleteProductResult = { result: "deleted" | "archived" };

// Eliminar un producto. Si nunca se vendió ni se usó en otro lado (pedidos
// en línea, combos, promociones, recompensas, cupones, compras, conteos), se
// borra de verdad junto con sus variantes, recetas y — en Pet Shop — su
// artículo de inventario con las existencias iniciales. Si ya tiene
// historial, se archiva (isActive = false): deja de aparecer en caja y en la
// tienda, pero las ventas pasadas y los reportes quedan intactos; se puede
// reactivar con setProductActive.
export const deleteProduct = safeAction(async function deleteProduct(input: { employeeId: string; productId: string }): Promise<DeleteProductResult> {
  await assertSessionEmployee(input.employeeId);
  await requirePermission(input.employeeId, DEFAULT_BRANCH_ID, "RECETA_MODIFICAR");
  await requireAdminRole(input.employeeId, DEFAULT_BRANCH_ID);
  if (PROTECTED_PRODUCT_IDS.has(input.productId)) {
    throw new Error("Este producto lo usa el sistema (envíos de la tienda) y no se puede eliminar.");
  }

  const product = await prisma.product.findUnique({
    where: { id: input.productId },
    include: { variants: { select: { id: true, stockItemId: true } } },
  });
  if (!product) throw new Error("El producto ya no existe.");

  // Sin historial → a la papelera (30 días para recuperarlo; después se
  // borra de verdad, lib/trash.ts). Con historial → se archiva como antes.
  let result: DeleteProductResult["result"] = "deleted";
  if (await canHardDeleteProduct(product.id)) {
    await prisma.$transaction(async (tx) => {
      await tx.product.update({ where: { id: product.id }, data: { isActive: false, showOnline: false, deletedAt: new Date() } });
      await moveToTrash(tx, {
        kind: "PRODUCTO",
        entityId: product.id,
        label: product.name,
        detail: `${product.variants.length} presentación(es)`,
        data: { isActive: product.isActive, showOnline: product.showOnline },
        actorId: input.employeeId,
      });
    });
  } else {
    await prisma.product.update({ where: { id: product.id }, data: { isActive: false, showOnline: false } });
    result = "archived";
  }

  await recordAudit({
    action: "catalogo.borrar",
    actorId: input.employeeId,
    summary: result === "deleted" ? `Mandó ${product.name} a la papelera` : `Archivó ${product.name} (tiene historial)`,
    entityType: "Product",
    entityId: product.id,
    details: { resultado: result },
  });
  revalidatePath("/productos");
  revalidatePath("/inventario");
  revalidatePath("/pos");
  revalidatePath("/tienda");
  return { result };
});

// Reactivar (o archivar) un producto sin borrarlo.
export const setProductActive = safeAction(async function setProductActive(input: { employeeId: string; productId: string; isActive: boolean }) {
  await assertSessionEmployee(input.employeeId);
  await requirePermission(input.employeeId, DEFAULT_BRANCH_ID, "RECETA_MODIFICAR");
  await requireAdminRole(input.employeeId, DEFAULT_BRANCH_ID);
  if (PROTECTED_PRODUCT_IDS.has(input.productId)) {
    throw new Error("Este producto lo usa el sistema (envíos de la tienda).");
  }
  const toggled = await prisma.product.update({ where: { id: input.productId }, data: { isActive: input.isActive } });
  await recordAudit({
    action: "catalogo.producto",
    actorId: input.employeeId,
    summary: `${input.isActive ? "Reactivó" : "Archivó"} ${toggled.name}`,
    entityType: "Product",
    entityId: toggled.id,
  });
  revalidatePath("/productos");
  revalidatePath("/pos");
  revalidatePath("/tienda");
});

// Pasar un producto ya creado a otra categoría. Lo de Pet Shop con inventario
// propio (o kits) se queda en Pet Shop; lo de Cafetería que se revende sí
// puede pasar a Pet Shop, y ahí estrena inventario en cero.
export const setProductCategory = safeAction(async function setProductCategory(input: {
  employeeId: string;
  productId: string;
  categoryId: string;
}) {
  await assertSessionEmployee(input.employeeId);
  await requirePermission(input.employeeId, DEFAULT_BRANCH_ID, "RECETA_MODIFICAR");
  await requireAdminRole(input.employeeId, DEFAULT_BRANCH_ID);
  if (PROTECTED_PRODUCT_IDS.has(input.productId) || input.categoryId === DELIVERY_CATEGORY_ID) {
    throw new Error("Los envíos de la tienda los maneja el sistema.");
  }
  await prisma.$transaction(async (tx) => {
    const product = await tx.product.findUnique({
      where: { id: input.productId },
      select: { name: true, type: true, categoryId: true, category: { select: { name: true, businessUnit: true } } },
    });
    if (!product) throw new Error("El producto ya no existe.");
    const target = await tx.productCategory.findUnique({
      where: { id: input.categoryId },
      select: { name: true, businessUnit: true },
    });
    if (!target) throw new Error("La categoría elegida ya no existe.");
    if (product.categoryId === input.categoryId) return;
    if (!canMoveToUnit(product.type, product.category.businessUnit, target.businessUnit)) {
      throw new Error("Este producto solo puede pasar a una categoría del mismo negocio.");
    }
    await tx.product.update({ where: { id: input.productId }, data: { categoryId: input.categoryId } });
    await ensurePetStockItems(tx);
    await recordAudit(
      {
        action: "catalogo.producto",
        actorId: input.employeeId,
        summary: `${product.name}: categoría ${product.category.name} → ${target.name}`,
        entityType: "Product",
        entityId: input.productId,
        details: { categoria: { antes: product.category.name, despues: target.name } },
      },
      tx
    );
  });
  revalidatePath("/productos");
  revalidatePath("/inventario");
  revalidatePath("/pos");
  revalidatePath("/tienda", "layout");
});

// Cambiar en qué varían las variantes de un producto ya creado (Color,
// Tamaño…, hasta 2) y los valores de cada una. Se mandan TODAS sus
// variantes (activas o no): con propiedades, el nombre de cada variante
// se arma de sus valores y Talla/Color también van a size/color (la tienda
// filtra por talla). Sin propiedades, los nombres se quedan como están.
export const setProductVariantProperties = safeAction(async function setProductVariantProperties(input: {
  employeeId: string;
  productId: string;
  properties: string[];
  variants: { variantId: string; values: string[] }[];
}) {
  await assertSessionEmployee(input.employeeId);
  await requirePermission(input.employeeId, DEFAULT_BRANCH_ID, "RECETA_MODIFICAR");
  await requireAdminRole(input.employeeId, DEFAULT_BRANCH_ID);
  const properties = normalizeProperties(input.properties);

  await prisma.$transaction(async (tx) => {
    const product = await tx.product.findUnique({
      where: { id: input.productId },
      select: { name: true, type: true, variantProperties: true, variants: { select: { id: true, name: true } } },
    });
    if (!product) throw new Error("El producto ya no existe.");
    if (product.type !== "REVENTA_DIRECTA") throw new Error("Las bebidas y alimentos preparados no usan propiedades.");
    const ids = new Set(product.variants.map((v) => v.id));
    const sent = new Set(input.variants.map((v) => v.variantId));
    if (sent.size !== input.variants.length || sent.size !== ids.size || [...sent].some((id) => !ids.has(id))) {
      throw new Error("Faltan variantes o alguna no es de este producto. Recarga e intenta de nuevo.");
    }
    const rows = input.variants.map((v) => {
      const before = product.variants.find((b) => b.id === v.variantId)!;
      return {
        id: v.variantId,
        before: before.name,
        values: properties.length > 0 ? cleanPropertyValues(properties, v.values, before.name) : [],
      };
    });
    if (properties.length > 0) {
      const dup = duplicateCombination(rows.map((r) => r.values));
      if (dup) throw new Error(`Dos variantes quedarían iguales: ${dup}.`);
    }

    await tx.product.update({ where: { id: input.productId }, data: { variantProperties: properties } });
    const renamed: string[] = [];
    for (const row of rows) {
      if (properties.length === 0) {
        await tx.productVariant.update({ where: { id: row.id }, data: { propertyValues: [] } });
        continue;
      }
      const name = variantNameFromValues(row.values);
      const legacy = legacyFields(properties, row.values);
      await tx.productVariant.update({
        where: { id: row.id },
        data: { propertyValues: row.values, name, size: legacy.size ?? null, color: legacy.color ?? null },
      });
      if (name !== row.before) renamed.push(`${row.before} → ${name}`);
    }

    const antes = product.variantProperties.join(", ") || "ninguna";
    const despues = properties.join(", ") || "ninguna";
    await recordAudit(
      {
        action: "catalogo.producto",
        actorId: input.employeeId,
        summary:
          `${product.name}: propiedades ${antes === despues ? despues : `${antes} → ${despues}`}` +
          (renamed.length > 0 ? `; ${renamed.join("; ")}` : ""),
        entityType: "Product",
        entityId: input.productId,
        details: { propiedades: { antes: product.variantProperties, despues: properties }, renombradas: renamed },
      },
      tx
    );
  });
  revalidatePath("/productos");
  revalidatePath("/pos");
  revalidatePath("/tienda", "layout");
});

// Borrar una categoría de Productos. Si tiene subcategorías no se puede
// (primero se borran o se mueven). Si tiene productos (también los de la
// papelera), se mueven a otra categoría del mismo negocio antes de borrarla.
export const deleteProductCategory = safeAction(async function deleteProductCategory(input: {
  employeeId: string;
  categoryId: string;
  moveToCategoryId?: string;
}) {
  await assertSessionEmployee(input.employeeId);
  await requirePermission(input.employeeId, DEFAULT_BRANCH_ID, "PRODUCTO_CREAR");
  await requireAdminRole(input.employeeId, DEFAULT_BRANCH_ID);

  await prisma.$transaction(async (tx) => {
    const category = await tx.productCategory.findUnique({
      where: { id: input.categoryId },
      select: { name: true, businessUnit: true, _count: { select: { children: true, products: true } } },
    });
    if (!category) throw new Error("La categoría ya no existe.");
    if (category._count.children > 0) {
      throw new Error(
        `${category.name} tiene ${category._count.children} ${category._count.children === 1 ? "subcategoría" : "subcategorías"}: bórralas o muévelas primero.`
      );
    }
    let movedTo: string | null = null;
    if (category._count.products > 0) {
      if (!input.moveToCategoryId) throw new Error(`Elige a qué categoría pasan sus ${category._count.products} productos.`);
      if (input.moveToCategoryId === input.categoryId) throw new Error("Elige otra categoría para sus productos.");
      const target = await tx.productCategory.findUnique({
        where: { id: input.moveToCategoryId },
        select: { name: true, businessUnit: true },
      });
      if (!target) throw new Error("La categoría elegida ya no existe.");
      if (target.businessUnit !== category.businessUnit) throw new Error("Sus productos solo pueden pasar a una categoría del mismo negocio.");
      await tx.product.updateMany({ where: { categoryId: input.categoryId }, data: { categoryId: input.moveToCategoryId } });
      movedTo = target.name;
    }
    await tx.productCategory.delete({ where: { id: input.categoryId } });
    await recordAudit(
      {
        action: "catalogo.categoria",
        actorId: input.employeeId,
        summary: movedTo
          ? `Borró la categoría ${category.name}; sus ${category._count.products} productos pasaron a ${movedTo}`
          : `Borró la categoría ${category.name}`,
        entityType: "ProductCategory",
        entityId: input.categoryId,
        details: { productos: category._count.products, movidosA: movedTo },
      },
      tx
    );
  });

  await ensurePetStockItems();
  revalidatePath("/productos");
  revalidatePath("/pos");
  revalidatePath("/tienda", "layout");
});
