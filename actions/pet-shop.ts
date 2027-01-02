"use server";

import { normalizeProductPhotos } from "@/lib/validation";

import { safeAction } from "@/lib/safe-action";
import { recordAudit } from "@/lib/audit";
import { revalidatePath } from "next/cache";
import { Prisma, type ChewLevel, type DogSize, type ItemCondition } from "@prisma/client";
import { canonicalBrand } from "@/lib/canonical-brand";
import { DOG_SIZES } from "@/lib/store-look";
import {
  BREED_LENGTH,
  BREEDS_MAX,
  CHEW_LEVELS,
  cleanList,
  CONDITION_NOTE_LENGTH,
  hasCents,
  ITEM_CONDITIONS,
  KEY_POINT_LENGTH,
  KEY_POINTS_MAX,
  DESCRIPTION_LENGTH,
  TAGLINE_LENGTH,
  parseMeasure,
  validateWeights,
} from "@/lib/store-sheet";
import { COMPLEMENT_MANUAL_MAX } from "@/lib/complements-shared";
import { photoCutoutStates } from "@/lib/photo-cutouts";
import { prisma } from "@/lib/prisma";
import { DEFAULT_BRANCH_ID } from "@/lib/constants";
import { assertSessionEmployee } from "@/lib/session";
import { requireAdminRole, requirePermission } from "@/lib/permissions";
import { generateInternalEan13, normalizeBarcode } from "@/lib/barcode";
import { addPetStockEntry, ensurePetStockItems } from "@/lib/pet-stock";
import { parseWholesale } from "@/lib/wholesale-shared";
import { saveStockItemSettings } from "@/lib/stock-item-settings";
import { parsePromoPrice } from "@/lib/promo-price-shared";
import { zonedEndOfDay, zonedStartOfDay } from "@/lib/time";

// Pet Shop: código de barras por variante, entradas de mercancía y
// "comestible" (caducidad). Ver lib/pet-stock.ts.

async function requireProductAdmin(employeeId: string) {
  await assertSessionEmployee(employeeId);
  await requirePermission(employeeId, DEFAULT_BRANCH_ID, "PRODUCTO_CREAR");
  await requireAdminRole(employeeId, DEFAULT_BRANCH_ID);
}

function refresh() {
  revalidatePath("/productos");
  revalidatePath("/inventario");
  revalidatePath("/pos");
}

// Captura (escrito o escaneado) el código del fabricante; vacío lo quita.
export const setVariantBarcode = safeAction(async function setVariantBarcode(input: {
  employeeId: string;
  variantId: string;
  barcode: string;
}) {
  await requireProductAdmin(input.employeeId);
  const { code, error } = normalizeBarcode(input.barcode);
  if (error) throw new Error(error);
  await prisma.productVariant.update({ where: { id: input.variantId }, data: { barcode: code } });
  refresh();
  return { barcode: code };
});

// Mayoreo de una variante (lib/wholesale-shared.ts). Vacío lo quita.
export const setVariantWholesale = safeAction(async function setVariantWholesale(input: {
  employeeId: string;
  variantId: string;
  wholesalePrice: string;
  wholesaleMinQty: string;
}) {
  await requireProductAdmin(input.employeeId);
  const variant = await prisma.productVariant.findUnique({
    where: { id: input.variantId },
    select: { id: true, name: true, price: true, wholesalePrice: true, wholesaleMinQty: true, product: { select: { name: true } } },
  });
  if (!variant) throw new Error("La variante ya no existe.");
  const next = parseWholesale(input, variant.price.toNumber());
  await prisma.productVariant.update({ where: { id: variant.id }, data: next });
  const before = { precio: variant.wholesalePrice?.toNumber() ?? null, desde: variant.wholesaleMinQty };
  const after = { precio: next.wholesalePrice, desde: next.wholesaleMinQty };
  if (before.precio !== after.precio || before.desde !== after.desde) {
    await recordAudit({
      action: "catalogo.mayoreo",
      actorId: input.employeeId,
      summary: `${variant.product.name} (${variant.name}): ${
        after.precio === null ? "sin mayoreo" : `mayoreo $${after.precio.toFixed(2)}${after.desde ? ` desde ${after.desde} pzas` : " solo mayoristas"}`
      }`,
      entityType: "ProductVariant",
      entityId: variant.id,
      details: { antes: before, despues: after },
    });
  }
  refresh();
  return next;
});

// Alerta de stock bajo (piezas; vacío la quita) y ubicación en almacén de
// una variante con existencias.
export const setVariantStockSettings = safeAction(async function setVariantStockSettings(input: {
  employeeId: string;
  variantId: string;
  lowStockAlert: string;
  storageLocation: string;
}) {
  await requireProductAdmin(input.employeeId);
  const alertText = input.lowStockAlert.trim();
  if (alertText && !/^\d+$/.test(alertText)) throw new Error("La alerta de stock bajo es un número entero de piezas.");
  const variant = await prisma.productVariant.findUnique({
    where: { id: input.variantId },
    select: { id: true, name: true, stockItemId: true, product: { select: { name: true } } },
  });
  if (!variant) throw new Error("La variante ya no existe.");
  if (!variant.stockItemId) throw new Error("Esta variante no lleva existencias.");
  const stockItemId = variant.stockItemId;
  await prisma.$transaction((tx) =>
    saveStockItemSettings(tx, stockItemId, {
      lowStockAlert: alertText ? Number(alertText) : null,
      storageLocation: input.storageLocation,
    })
  );
  refresh();
  return { ok: true };
});

// Precio promocional de una variante (lib/promo-price-shared.ts), para la
// tienda y la caja. Vacío lo quita; fechas "YYYY-MM-DD" opcionales.
export const setVariantPromo = safeAction(async function setVariantPromo(input: {
  employeeId: string;
  variantId: string;
  promoPrice: string;
  startsOn: string | null;
  endsOn: string | null;
}) {
  await requireProductAdmin(input.employeeId);
  const variant = await prisma.productVariant.findUnique({
    where: { id: input.variantId },
    select: { id: true, name: true, price: true, promoPrice: true, product: { select: { name: true } } },
  });
  if (!variant) throw new Error("La variante ya no existe.");
  const promoPrice = parsePromoPrice(input.promoPrice, variant.price.toNumber());
  const dateKey = /^\d{4}-\d{2}-\d{2}$/;
  const startsOn = promoPrice === null ? null : input.startsOn || null;
  const endsOn = promoPrice === null ? null : input.endsOn || null;
  for (const d of [startsOn, endsOn]) if (d !== null && !dateKey.test(d)) throw new Error("Revisa las fechas.");
  if (startsOn && endsOn && startsOn > endsOn) throw new Error("La fecha de fin debe ser igual o posterior a la de inicio.");
  await prisma.productVariant.update({
    where: { id: variant.id },
    data: {
      promoPrice,
      promoStartsAt: startsOn ? zonedStartOfDay(startsOn) : null,
      promoEndsAt: endsOn ? zonedEndOfDay(endsOn) : null,
    },
  });
  await recordAudit({
    action: "catalogo.promocion",
    actorId: input.employeeId,
    summary: `${variant.product.name} (${variant.name}): ${
      promoPrice === null
        ? "sin precio promocional"
        : `promoción $${promoPrice.toFixed(2)} (normal $${variant.price.toFixed(2)})${startsOn || endsOn ? ` del ${startsOn ?? "hoy"} al ${endsOn ?? "sin fin"}` : ""}`
    }`,
    entityType: "ProductVariant",
    entityId: variant.id,
    details: { antes: variant.promoPrice?.toNumber() ?? null, despues: promoPrice, desde: startsOn, hasta: endsOn },
  });
  refresh();
  revalidatePath("/tienda", "layout");
  return { promoPrice };
});

// Genera un código interno (EAN-13 de uso en tienda) para productos sin
// código de fabricante.
export const generateVariantBarcode = safeAction(async function generateVariantBarcode(input: {
  employeeId: string;
  variantId: string;
}) {
  await requireProductAdmin(input.employeeId);
  for (let attempt = 0; attempt < 10; attempt++) {
    const code = generateInternalEan13();
    try {
      await prisma.productVariant.update({ where: { id: input.variantId }, data: { barcode: code } });
      refresh();
      return { barcode: code };
    } catch (err) {
      if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002")) throw err;
    }
  }
  throw new Error("No se pudo generar un código único. Intenta de nuevo.");
});

// Comestible (snacks, premios): pide caducidad en cada entrada.
export const setProductTracksExpiration = safeAction(async function setProductTracksExpiration(input: {
  employeeId: string;
  productId: string;
  tracksExpiration: boolean;
}) {
  await requireProductAdmin(input.employeeId);
  await prisma.$transaction(async (tx) => {
    await tx.product.update({ where: { id: input.productId }, data: { tracksExpiration: input.tracksExpiration } });
    await ensurePetStockItems(tx);
  });
  refresh();
});

// Fotos sin fondo de la tienda (lib/photo-cutouts.ts): cómo va cada una y
// cuál se usa. Se guarda al momento.
export const getPhotoCutouts = safeAction(async function getPhotoCutouts(input: { employeeId: string; urls: string[] }) {
  await requireProductAdmin(input.employeeId);
  return photoCutoutStates(input.urls.slice(0, 20));
});

export const setPhotoCutout = safeAction(async function setPhotoCutout(input: { employeeId: string; url: string; enabled: boolean }) {
  await requireProductAdmin(input.employeeId);
  await prisma.photoCutout.updateMany({ where: { url: input.url, cutoutUrl: { not: null } }, data: { enabled: input.enabled } });
  revalidatePath("/tienda", "layout");
});

// Tienda en línea: si el producto se muestra y su descripción.
export const setProductOnlineInfo = safeAction(async function setProductOnlineInfo(input: {
  employeeId: string;
  productId: string;
  showOnline: boolean;
  featured: boolean;
  // Tamaño de perro (filtro de la tienda).
  dogSizes: DogSize[];
  onlineDescription: string;
  // Frase de la portada (vacía = se usa el nombre).
  tagline: string;
  // Marca (filtro y ficha de la tienda).
  brand: string;
  // Galería: la primera es la principal (también la del POS).
  photos: string[];
  // "Se llevan bien" elegidos a mano, en orden (lib/complements.ts).
  complementIds: string[];
  // Ficha de la tienda (lib/store-sheet.ts).
  condition: ItemCondition | null;
  conditionNote: string;
  breedExamples: string[];
  chewLevel: ChewLevel | null;
  keyPoints: string[];
  // Medidas de la prenda por variante (texto del formulario; vacío = sin dato).
  measures: {
    variantId: string;
    neckCm: string;
    chestCm: string;
    backCm: string;
    weightMinKg: string;
    weightMaxKg: string;
  }[];
}) {
  await requireProductAdmin(input.employeeId);
  const description = input.onlineDescription.trim();
  if (description.length > DESCRIPTION_LENGTH) throw new Error("La descripción puede tener hasta 3000 caracteres.");
  const tagline = input.tagline.replace(/\s+/g, " ").trim();
  if (tagline.length > TAGLINE_LENGTH) throw new Error(`La frase puede tener hasta ${TAGLINE_LENGTH} caracteres.`);
  const photos = normalizeProductPhotos(input.photos);
  const complementIds = [...new Set(input.complementIds)].filter((id) => id !== input.productId);
  if (complementIds.length > COMPLEMENT_MANUAL_MAX) throw new Error(`Puedes elegir hasta ${COMPLEMENT_MANUAL_MAX} productos que se llevan bien.`);
  const condition = ITEM_CONDITIONS.find((c) => c.value === input.condition)?.value ?? null;
  const chewLevel = CHEW_LEVELS.find((c) => c.value === input.chewLevel)?.value ?? null;
  const conditionNote = input.conditionNote.replace(/\s+/g, " ").trim();
  if (conditionNote.length > CONDITION_NOTE_LENGTH) {
    throw new Error(`La nota del estado puede tener hasta ${CONDITION_NOTE_LENGTH} caracteres.`);
  }
  const measures = input.measures.map((m) => {
    const row = {
      variantId: m.variantId,
      neckCm: parseMeasure(m.neckCm, "Cuello", 200),
      chestCm: parseMeasure(m.chestCm, "Pecho", 250),
      backCm: parseMeasure(m.backCm, "Lomo", 200),
      weightMinKg: parseMeasure(m.weightMinKg, "Peso mínimo", 150),
      weightMaxKg: parseMeasure(m.weightMaxKg, "Peso máximo", 150),
    };
    validateWeights(row.weightMinKg, row.weightMaxKg);
    return row;
  });
  await prisma.$transaction(async (tx) => {
    await tx.product.update({
      where: { id: input.productId },
      data: {
        showOnline: input.showOnline,
        featured: input.featured,
        dogSizes: DOG_SIZES.map((d) => d.value).filter((d) => input.dogSizes.includes(d)),
        onlineDescription: description || null,
        tagline: tagline || null,
        brand: await canonicalBrand(tx, input.brand, input.productId),
        ...photos,
        complementIds,
        condition,
        conditionNote: conditionNote || null,
        breedExamples: cleanList(input.breedExamples, BREEDS_MAX, BREED_LENGTH),
        chewLevel,
        keyPoints: cleanList(input.keyPoints, KEY_POINTS_MAX, KEY_POINT_LENGTH),
      },
    });
    for (const { variantId, ...data } of measures) {
      // Solo variantes de este producto.
      await tx.productVariant.updateMany({ where: { id: variantId, productId: input.productId }, data });
    }
  });
  revalidatePath("/pos");
  refresh();
  revalidatePath("/tienda", "layout");
});

// Precio con centavos (ej. $228.81): lo redondea al peso más cercano. La
// tienda muestra el precio tal cual se cobra; Productos avisa y ofrece esto.
export const roundVariantPrice = safeAction(async function roundVariantPrice(input: {
  employeeId: string;
  variantId: string;
}) {
  await assertSessionEmployee(input.employeeId);
  await requirePermission(input.employeeId, DEFAULT_BRANCH_ID, "RECETA_MODIFICAR");
  await requireAdminRole(input.employeeId, DEFAULT_BRANCH_ID);
  const variant = await prisma.productVariant.findUniqueOrThrow({ where: { id: input.variantId }, select: { price: true } });
  const price = variant.price.toNumber();
  if (!hasCents(price)) return { price };
  const rounded = Math.max(1, Math.round(price));
  const roundedVariant = await prisma.productVariant.update({
    where: { id: input.variantId },
    data: { price: rounded },
    select: { name: true, productId: true, product: { select: { name: true } } },
  });
  await recordAudit({
    action: "catalogo.precio",
    summary: `${roundedVariant.product.name} (${roundedVariant.name}): $${price} → $${rounded} (redondeo)`,
    entityType: "Product",
    entityId: roundedVariant.productId,
    details: { cambios: { precio: { antes: price, despues: rounded } } },
  });
  refresh();
  revalidatePath("/tienda", "layout");
  return { price: rounded };
});

// Entrada rápida de mercancía sin orden de compra (las órdenes siguen en
// Compras): suma piezas al inventario de la variante y, si es comestible,
// registra su caducidad.
export const addVariantStock = safeAction(async function addVariantStock(input: {
  employeeId: string;
  variantId: string;
  quantity: number;
  expirationDate?: string; // AAAA-MM-DD
  lotNumber?: string;
  note?: string;
}) {
  await assertSessionEmployee(input.employeeId);
  await requirePermission(input.employeeId, DEFAULT_BRANCH_ID, "INVENTARIO_AJUSTAR");
  await requireAdminRole(input.employeeId, DEFAULT_BRANCH_ID);
  await prisma.$transaction(async (tx) => {
    await ensurePetStockItems(tx);
    await addPetStockEntry(tx, {
      variantId: input.variantId,
      quantity: input.quantity,
      expirationDate: input.expirationDate,
      lotNumber: input.lotNumber,
      employeeId: input.employeeId,
      note: `Entrada rápida (Productos)${input.note?.trim() ? `: ${input.note.trim()}` : ""}`,
    });
  });
  refresh();
});
