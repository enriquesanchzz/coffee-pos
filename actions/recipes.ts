"use server";

import { safeAction } from "@/lib/safe-action";
import { recordAudit } from "@/lib/audit";
import { diffFields } from "@/lib/audit-shared";
import { revalidatePath } from "next/cache";
import { Prisma, ProductType, UnitOfMeasure, VariantTemperature } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { DEFAULT_BRANCH_ID } from "@/lib/constants";
import { getSessionEmployeeId, assertSessionEmployee, SessionExpiredError } from "@/lib/session";
import { requirePermission, requireAdminRole } from "@/lib/permissions";
import { addPetStockEntry, ensurePetStockItems } from "@/lib/pet-stock";
import { recordRecipeCostSnapshot } from "@/lib/recipe-cost";
import { getVariantRecipeDetail } from "@/lib/recipes";
import { assertMoney, normalizeImageUrl, normalizeProductPhotos } from "@/lib/validation";
import { isBusinessUnit } from "@/lib/business-unit";
import { normalizeAllergenTags } from "@/lib/allergens";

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
  // Pet Shop de reventa, al dar de alta: piezas con las que arranca (y su
  // caducidad si el producto es comestible). Ver addPetStockEntry.
  initialStock?: number;
  initialExpiration?: string;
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

export type CreateProductWithRecipeInput = {
  employeeId: string;
  productName: string;
  imageUrl?: string;
  // Galería (la primera es la principal); si viene, reemplaza a imageUrl.
  photos?: string[];
  // Texto para la tienda en línea (Pet Shop).
  onlineDescription?: string;
  // Pet Shop comestible (snacks, premios): pide caducidad en cada entrada.
  tracksExpiration?: boolean;
  // Lo que contiene, para las alertas de alergias de mascotas.
  allergenTags?: string[];
  categoryId?: string;
  newCategoryName?: string;
  newCategoryIcon?: string;
  newCategoryBusinessUnit?: string;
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

  await requirePermission(input.employeeId, DEFAULT_BRANCH_ID, "PRODUCTO_CREAR");
  await requireAdminRole(input.employeeId, DEFAULT_BRANCH_ID);

  const productId = await prisma.$transaction(async (tx) => {
    const category = newCategoryName
      ? await tx.productCategory.create({
          data: {
            name: newCategoryName,
            icon: input.newCategoryIcon || null,
            businessUnit: isBusinessUnit(input.newCategoryBusinessUnit) ? input.newCategoryBusinessUnit : "CAFE",
          },
        })
      : await tx.productCategory.findUniqueOrThrow({ where: { id: input.categoryId } });

    const photos = input.photos ? normalizeProductPhotos(input.photos) : null;
    const onlineDescription = input.onlineDescription?.trim() || null;
    if (onlineDescription && onlineDescription.length > 1000) {
      throw new Error("La descripción puede tener hasta 1000 caracteres.");
    }
    const product = await tx.product.create({
      data: {
        name: productName,
        imageUrl: photos ? photos.imageUrl : normalizeImageUrl(input.imageUrl),
        imageUrls: photos?.imageUrls ?? [],
        onlineDescription,
        tracksExpiration: type === "REVENTA_DIRECTA" && input.tracksExpiration === true,
        allergenTags: normalizeAllergenTags(input.allergenTags, "Lo que contiene"),
        categoryId: category.id,
        type,
      },
    });

    await tx.branchProduct.create({
      data: { branchId: DEFAULT_BRANCH_ID, productId: product.id, isActive: true },
    });

    const stockToAdd: { variantId: string; quantity: number; expirationDate?: string }[] = [];
    for (const variant of input.variants) {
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
        },
      });
      if (variant.initialStock && variant.initialStock > 0) {
        stockToAdd.push({ variantId: createdVariant.id, quantity: variant.initialStock, expirationDate: variant.initialExpiration });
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

  const variant = input.variant;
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
};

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
    ? await prisma.productCategory.findUniqueOrThrow({ where: { id: input.parentId }, select: { businessUnit: true } })
    : null;
  const current = await prisma.productCategory.findUniqueOrThrow({
    where: { id: input.categoryId },
    select: { businessUnit: true },
  });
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

// Vista de producto (tabla con todas sus variantes): precio y si está
// activa, varias a la vez. La receta, modificadores y demás campos se
// siguen editando al abrir cada variante (updateVariantRecipe).
export const updateVariantsQuick = safeAction(async function updateVariantsQuick(input: {
  employeeId: string;
  productId: string;
  variants: { variantId: string; price: number; isActive: boolean }[];
}) {
  await assertSessionEmployee(input.employeeId);
  await requirePermission(input.employeeId, DEFAULT_BRANCH_ID, "RECETA_MODIFICAR");
  await requireAdminRole(input.employeeId, DEFAULT_BRANCH_ID);
  if (input.variants.length === 0) return;
  for (const v of input.variants) {
    if (!(v.price > 0)) throw new Error("Cada precio debe ser mayor a cero.");
    assertMoney(v.price, "El precio");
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
      select: { id: true, name: true, price: true, isActive: true, product: { select: { name: true } } },
    });
    for (const v of input.variants) {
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
        { precio: old.price, activo: old.isActive },
        { precio: Math.round(v.price * 100) / 100, activo: v.isActive }
      );
      if (Object.keys(diff).length === 0) continue;
      cambios[old.name] = diff;
      if (diff.precio) lines.push(`${old.name} $${diff.precio.antes} → $${diff.precio.despues}`);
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
  const variantIds = product.variants.map((v) => v.id);
  const stockItemIds = product.variants.map((v) => v.stockItemId).filter((id): id is string => !!id);

  let result: DeleteProductResult["result"] = "deleted";
  try {
    await prisma.$transaction(async (tx) => {
      const versions = await tx.recipeVersion.findMany({
        where: { recipe: { productVariantId: { in: variantIds } } },
        select: { id: true },
      });
      const versionIds = versions.map((v) => v.id);
      await tx.recipeCostHistory.deleteMany({ where: { recipeVersionId: { in: versionIds } } });
      await tx.recipeIngredient.deleteMany({ where: { recipeVersionId: { in: versionIds } } });
      await tx.recipeVersion.deleteMany({ where: { id: { in: versionIds } } });
      await tx.recipe.deleteMany({ where: { productVariantId: { in: variantIds } } });
      await tx.modifierOption.deleteMany({ where: { group: { productVariantId: { in: variantIds } } } });
      await tx.variantModifierGroup.deleteMany({ where: { productVariantId: { in: variantIds } } });
      await tx.branchProduct.deleteMany({ where: { productId: product.id } });
      // Pet Shop: su artículo de inventario propio (entradas, lotes, mínimos).
      if (stockItemIds.length > 0) {
        await tx.inventoryMovement.deleteMany({ where: { ingredientId: { in: stockItemIds }, relatedSaleItemId: null } });
        await tx.ingredientBatch.deleteMany({ where: { ingredientId: { in: stockItemIds } } });
        await tx.inventoryStock.deleteMany({ where: { ingredientId: { in: stockItemIds } } });
        await tx.reorderPoint.deleteMany({ where: { ingredientId: { in: stockItemIds } } });
        await tx.ingredientSupplier.deleteMany({ where: { ingredientId: { in: stockItemIds } } });
        await tx.ingredientCostHistory.deleteMany({ where: { ingredientId: { in: stockItemIds } } });
      }
      // Ventas, pedidos, combos, promociones, compras, conteos, etc. lo
      // impiden con su llave foránea → se archiva (abajo).
      await tx.productVariant.deleteMany({ where: { productId: product.id } });
      await tx.product.delete({ where: { id: product.id } });
      if (stockItemIds.length > 0) {
        await tx.ingredient.deleteMany({ where: { id: { in: stockItemIds } } });
      }
    });
  } catch (err) {
    // Llave foránea (P2003 / 23503): tiene historial.
    const isForeignKey =
      (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2003") ||
      (err instanceof Error && /foreign key|23503/i.test(err.message));
    if (!isForeignKey) throw err;
    await prisma.product.update({ where: { id: product.id }, data: { isActive: false, showOnline: false } });
    result = "archived";
  }

  await recordAudit({
    action: "catalogo.borrar",
    actorId: input.employeeId,
    summary: result === "deleted" ? `Borró ${product.name}` : `Archivó ${product.name} (tiene historial)`,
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
