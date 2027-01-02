import "server-only";
import type { WhatsAppMessageView } from "./whatsapp-templates";
import { headers } from "next/headers";
import { Prisma, type ChewLevel, type DogSize, type ItemCondition, type OnlineOrderFulfillment } from "@prisma/client";
import { prisma } from "./prisma";
import { DEFAULT_BRANCH_ID, DEFAULT_STOCK_LOCATION_ID, DELIVERY_CATEGORY_ID, DELIVERY_PRODUCT_ID } from "./constants";
import { normalizePhoneMx } from "./validation";
import { createWelcomeCoupon } from "./welcome-coupon";
import { isSecondHand, normalizeSize } from "./store-taxonomy";
import { type GarmentMeasures } from "./store-sheet";
import { deliveryFeeFor } from "./delivery-zones-shared";
import { activeFlashOffers, type FlashOffer } from "./flash-offers";
import { flashPrice } from "./flash-sales-shared";
import { zoneDeliveryDays } from "./delivery-schedule";
import { photoCutouts } from "./photo-cutouts";
import { formatDeliveryDate, pointAddress } from "./delivery-schedule-shared";
import { kitComponentsByVariant, kitsContaining, type KitPiece } from "./kit-pieces";
import { kitAvailability, pieceDemand } from "./kits-shared";
import { storeComingSoon, storeOpenNow } from "./store-launch";
import { currentPrice, promoActive, promoFields } from "./promo-price-shared";
import { isOnlinePaymentReady } from "./clip";
import { checkDiscountCode, DiscountError, validateAndConsumeDiscountCode, type DiscountLine } from "./discount-rules";
import { COUPON_LABEL_INCLUDE, couponLabel } from "./coupon-label";
import { onlineOrderTotal } from "./online-order-price";
import { lockCustomer } from "./loyalty-points";
import { expireCustomerPoints } from "./loyalty-expiry";
import { loadRedeemConfig, quoteForCustomer } from "./loyalty-wallet";
import { redemptionTotal } from "./loyalty-redeem-shared";
import { holdOrderPoints } from "./online-order-points";
import { isLockedOut, recordFailure, tooManyAttemptsError } from "./rate-limit";
import { amountDue, PAY_WINDOW_MINUTES, type OnlinePaymentState } from "./online-payments-shared";

// Tienda en línea de Pata de Perro (patadeperro.club/tienda). Solo Pet Shop
// de reventa (productos con su propio inventario, lib/pet-stock.ts). Se paga
// al recoger o al entregar: el pedido no descuenta inventario hasta que se
// cobra en el POS (createSale con onlineOrderId), pero mientras está NUEVO o
// LISTO aparta sus piezas: la tienda ofrece existencias − apartado.

type Db = Prisma.TransactionClient | typeof prisma;

export const OPEN_ORDER_STATUSES = ["NUEVO", "LISTO"] as const;
// Los que apartan piezas: también los que esperan su pago en línea.
const RESERVING_STATUSES = ["POR_PAGAR", ...OPEN_ORDER_STATUSES] as const;

// "Envío a domicilio": producto de sistema sin receta (no descuenta nada)
// con una variante por zona de envío (Administración → Envíos, ver
// actions/delivery-zones.ts). La caja agrega la de la zona a la venta de
// un pedido con envío, o a mano en una venta a domicilio. No aparece en
// Productos ni en la cuadrícula de la caja.
export { DELIVERY_CATEGORY_ID, DELIVERY_PRODUCT_ID };
// Variante de la primera zona (la que había antes de las zonas).
export const DELIVERY_VARIANT_ID = "tienda-envio-variante";

// Variante que cobra el envío de un pedido: la de su zona; los pedidos
// sin zona (si alguna se pierde) usan la primera.
export function deliveryVariantIdFor(order: { deliveryZone: { variantId: string } | null }): string {
  return order.deliveryZone?.variantId ?? DELIVERY_VARIANT_ID;
}

export async function ensureDeliveryProduct(db: Db) {
  await db.productCategory.upsert({
    where: { id: DELIVERY_CATEGORY_ID },
    update: {},
    create: { id: DELIVERY_CATEGORY_ID, name: "Envíos", businessUnit: "PET_SHOP", inheritTraits: false },
  });
  await db.product.upsert({
    where: { id: DELIVERY_PRODUCT_ID },
    update: { isActive: true },
    create: {
      id: DELIVERY_PRODUCT_ID,
      name: "Envío a domicilio",
      categoryId: DELIVERY_CATEGORY_ID,
      type: "RECETA",
      isPerishable: false,
      showOnline: false,
    },
  });
  await db.branchProduct.upsert({
    where: { branchId_productId: { branchId: DEFAULT_BRANCH_ID, productId: DELIVERY_PRODUCT_ID } },
    update: { isActive: true },
    create: { branchId: DEFAULT_BRANCH_ID, productId: DELIVERY_PRODUCT_ID, isActive: true },
  });
}

// --- Catálogo ------------------------------------------------------------

// size: talla de la variante (ropa), para el filtro "Talla".
export type StoreVariant = {
  id: string;
  name: string;
  // Con oferta relámpago: price es el de oferta y listPrice el normal.
  price: number;
  listPrice?: number;
  available: number;
  size: string | null;
  // Código de barras (para el GTIN de Google, lib/store-seo.ts).
  barcode?: string | null;
} & GarmentMeasures;
export type StoreProduct = {
  id: string;
  name: string;
  // En qué cambian sus variantes, ej. ["Color", "Tamaño"] (vacío = libre).
  variantProperties?: string[];
  imageUrl: string | null;
  // Galería completa (la principal primero).
  images: string[];
  // Fotos sin fondo (lib/photo-cutouts.ts): original → recorte. Las que no
  // están se ven completas.
  cutouts?: Record<string, string>;
  description: string | null;
  // Frase de la portada (Product.tagline); null = se usa el nombre.
  tagline: string | null;
  brand: string | null;
  // Categoría principal (la raíz) con su nombre completo; la etiqueta de la
  // tarjeta usa categoryShort (ProductCategory.shortName o el nombre).
  category: string;
  categoryShort: string;
  // Subcategoría (categoría hija) o null si el producto cuelga de la raíz.
  subcategory: string | null;
  // Color de su categoría principal (lib/store-look.ts tintClass).
  tint: number;
  // Tamaño de perro (filtro): MINI, CHICO, MEDIANO, GRANDE.
  dogSizes: DogSize[];
  // Colecciones manuales vigentes a las que pertenece (slugs).
  collections: string[];
  // Segunda mano (filtro Condición), por el nombre de la categoría, de su
  // categoría padre o del producto (lib/store-taxonomy.ts).
  secondHand: boolean;
  // Orden "Destacados": marcado como Destacado en Productos, piezas
  // vendidas en los últimos 60 días y fecha de alta.
  featured: boolean;
  sold: number;
  createdAt: number;
  // Ficha (lib/store-sheet.ts): estado de la pieza, razas de ejemplo, nivel
  // de mordida y puntos clave. Vacíos = no se muestran.
  condition: ItemCondition | null;
  conditionNote: string | null;
  breedExamples: string[];
  chewLevel: ChewLevel | null;
  // Lo que contiene (Product.allergenTags), para "sin pollo" del quiz
  // (lib/store-quiz.ts). Vacío = sin información.
  allergens: string[];
  // Opiniones publicadas (lib/reviews.ts): promedio y cuántas. Sin opiniones: no viene.
  rating?: { average: number; count: number };
  // Oferta relámpago vigente (lib/flash-offers.ts). endsAt en ms; remaining
  // = piezas que quedan en oferta (null = sin tope).
  flash?: StoreFlash;
  keyPoints: string[];
  // Kit (lib/kits-shared.ts): lo que trae. Solo en la página del producto.
  kitPieces?: { label: string; quantity: number }[];
  variants: StoreVariant[];
};

export type StoreFlash = { name: string; percent: number; endsAt: number; remaining: number | null };

function toStoreFlash(offer: FlashOffer): StoreFlash {
  return { name: offer.name, percent: offer.percent, endsAt: offer.endsAt.getTime(), remaining: offer.remaining };
}

// Precio de oferta en las variantes del producto que tiene oferta vigente.
async function withFlashOffers(products: StoreProduct[]): Promise<StoreProduct[]> {
  const offers = await activeFlashOffers(prisma, products.map((p) => p.id));
  if (offers.size === 0) return products;
  return products.map((p) => {
    const offer = offers.get(p.id);
    if (!offer) return p;
    return {
      ...p,
      flash: toStoreFlash(offer),
      // La oferta se calcula sobre el precio normal; si hay precio
      // promocional más bajo, gana ese.
      variants: p.variants.map((v) => {
        const regular = v.listPrice ?? v.price;
        return { ...v, listPrice: regular, price: Math.min(v.price, flashPrice(regular, offer.percent)) };
      }),
    };
  });
}

export const STORE_PRODUCT_WHERE = {
  isActive: true,
  showOnline: true,
  type: "REVENTA_DIRECTA",
  category: { businessUnit: "PET_SHOP" },
  branchProducts: { some: { branchId: DEFAULT_BRANCH_ID, isActive: true } },
} satisfies Prisma.ProductWhereInput;

// Con inventario propio, o kit con sus piezas (lib/kits-shared.ts).
const STORE_VARIANT_WHERE = {
  isActive: true,
  OR: [{ stockItemId: { not: null } }, { product: { isKit: true }, kitComponents: { some: {} } }],
  price: { gt: 0 },
} satisfies Prisma.ProductVariantWhereInput;

// Piezas apartadas por pedidos abiertos, por variante. Un kit pedido
// aparta sus piezas: cuenta en cada una (cantidad de la pieza × kits).
async function reservedByVariant(db: Db, variantIds: string[], excludeOrderId?: string) {
  if (variantIds.length === 0) return new Map<string, number>();
  const inKits = await kitsContaining(db, variantIds);
  const kitIds = [...new Set(inKits.map((k) => k.kitVariantId))];
  const rows = await db.onlineOrderItem.groupBy({
    by: ["productVariantId"],
    where: {
      productVariantId: { in: [...variantIds, ...kitIds] },
      order: { status: { in: [...RESERVING_STATUSES] }, ...(excludeOrderId ? { id: { not: excludeOrderId } } : {}) },
    },
    _sum: { quantity: true },
  });
  const ordered = new Map(rows.map((r) => [r.productVariantId, r._sum.quantity ?? 0]));
  const reserved = new Map(variantIds.map((id) => [id, ordered.get(id) ?? 0]));
  for (const k of inKits) {
    reserved.set(k.componentVariantId, (reserved.get(k.componentVariantId) ?? 0) + (ordered.get(k.kitVariantId) ?? 0) * k.quantity);
  }
  return reserved;
}

// Para la caja (actions/pos.ts findShortages): las piezas apartadas no se
// venden en mostrador. excludeOrderId = el pedido que se está cobrando.
export async function reservedPiecesByVariant(db: Db, variantIds: string[], excludeOrderId?: string) {
  return reservedByVariant(db, variantIds, excludeOrderId);
}

// Cada categoría con productos en la tienda tiene su color, en orden de
// alta (el id cuid crece con el tiempo): una categoría nueva toma el
// siguiente color sin cambiar el de las demás.
// Las subcategorías llevan el color de su categoría principal.
async function categoryTints(): Promise<Map<string, number>> {
  const categories = await prisma.productCategory.findMany({
    where: {
      businessUnit: "PET_SHOP",
      OR: [{ products: { some: STORE_PRODUCT_WHERE } }, { children: { some: { products: { some: STORE_PRODUCT_WHERE } } } }],
    },
    select: { id: true, parentId: true },
    orderBy: { id: "asc" },
  });
  const tints = new Map(categories.filter((c) => !c.parentId).map((c, i) => [c.id, i]));
  for (const c of categories) if (c.parentId) tints.set(c.id, tints.get(c.parentId) ?? 0);
  return tints;
}

// Colecciones manuales vigentes: activas y dentro de sus fechas (si tienen).
function activeCollectionWhere(now = new Date()) {
  return {
    isActive: true,
    AND: [{ OR: [{ startsAt: null }, { startsAt: { lte: now } }] }, { OR: [{ endsAt: null }, { endsAt: { gte: now } }] }],
  } satisfies Prisma.CollectionWhereInput;
}

function storeProductInclude() {
  return {
    category: { include: { parent: true } },
    variants: { where: STORE_VARIANT_WHERE, orderBy: { price: "asc" } },
    collections: { where: { collection: activeCollectionWhere() }, select: { collection: { select: { slug: true } } } },
  } satisfies Prisma.ProductInclude;
}

export async function availableByVariant(db: Db, variants: { id: string; stockItemId: string | null }[]) {
  return (await storeAvailability(db, variants)).byVariant;
}

// Lo disponible de cada variante y de cada pieza suelta (existencia menos
// apartados). Un kit vale lo que alcancen sus piezas.
async function storeAvailability(db: Db, variants: { id: string; stockItemId: string | null }[]) {
  const kits = await kitComponentsByVariant(
    db,
    variants.map((v) => v.id)
  );
  const pieces = new Map<string, string | null>();
  for (const v of variants) if (!kits.has(v.id)) pieces.set(v.id, v.stockItemId);
  for (const list of kits.values()) for (const c of list) pieces.set(c.componentVariantId, c.stockItemId);
  const stockIds = [...pieces.values()].filter((id): id is string => !!id);
  const [stocks, reserved] = await Promise.all([
    db.inventoryStock.findMany({
      where: { ingredientId: { in: stockIds }, stockLocationId: DEFAULT_STOCK_LOCATION_ID },
      select: { ingredientId: true, quantity: true },
    }),
    reservedByVariant(db, [...pieces.keys()]),
  ]);
  const onHand = new Map(stocks.map((s) => [s.ingredientId, Math.floor(s.quantity.toNumber())]));
  const pieceAvailable = new Map(
    [...pieces.entries()].map(([id, stockItemId]) => [id, Math.max(0, (onHand.get(stockItemId ?? "") ?? 0) - (reserved.get(id) ?? 0))])
  );
  const byVariant = new Map(
    variants.map((v) => {
      const list = kits.get(v.id);
      return [
        v.id,
        list
          ? kitAvailability(list.map((c) => ({ quantity: c.quantity, available: pieceAvailable.get(c.componentVariantId) ?? 0 })))
          : pieceAvailable.get(v.id) ?? 0,
      ];
    })
  );
  return { byVariant, pieceAvailable, kits };
}

// Un carrito con un kit y sus piezas sueltas (o dos kits con la misma
// pieza) puede pasar la revisión por producto y pedir más piezas de las que
// hay: se revisa la suma por pieza.
function shortPiece(
  lines: { variantId: string; quantity: number }[],
  pieceAvailable: Map<string, number>,
  kits: Map<string, KitPiece[]>
) {
  if (kits.size === 0) return null;
  const labels = new Map([...kits.values()].flat().map((c) => [c.componentVariantId, c.label]));
  for (const [id, need] of pieceDemand(lines, kits)) {
    const left = pieceAvailable.get(id) ?? 0;
    if (need > left) return { label: labels.get(id) ?? "un producto", left };
  }
  return null;
}

// Piezas vendidas por producto en los últimos 60 días: la "rotación" del
// orden Destacados.
const ROTATION_DAYS = 60;
async function soldByProduct(variantIds: string[]): Promise<Map<string, number>> {
  if (variantIds.length === 0) return new Map();
  const since = new Date(Date.now() - ROTATION_DAYS * 24 * 60 * 60 * 1000);
  const rows = await prisma.saleItem.groupBy({
    by: ["productVariantId"],
    where: { productVariantId: { in: variantIds }, sale: { status: "COMPLETADA", createdAt: { gte: since } } },
    _sum: { quantity: true },
  });
  const productOf = new Map(
    (await prisma.productVariant.findMany({ where: { id: { in: variantIds } }, select: { id: true, productId: true } })).map(
      (v) => [v.id, v.productId]
    )
  );
  const sold = new Map<string, number>();
  for (const r of rows) {
    const productId = r.productVariantId ? productOf.get(r.productVariantId) : undefined;
    if (productId) sold.set(productId, (sold.get(productId) ?? 0) + (r._sum.quantity ?? 0));
  }
  return sold;
}

function toStoreProducts(
  products: Prisma.ProductGetPayload<{ include: ReturnType<typeof storeProductInclude> }>[],
  available: Map<string, number>,
  tints: Map<string, number>,
  sold: Map<string, number> = new Map()
): StoreProduct[] {
  return products
    .filter((p) => p.variants.length > 0)
    .map((p) => ({
      id: p.id,
      name: p.name,
      imageUrl: p.imageUrl,
      images: [p.imageUrl, ...p.imageUrls].filter((u): u is string => !!u),
      description: p.onlineDescription?.trim() || null,
      tagline: p.tagline?.trim() || null,
      brand: p.brand,
      category: (p.category.parent ?? p.category).name,
      categoryShort: (p.category.parent ?? p.category).shortName?.trim() || (p.category.parent ?? p.category).name,
      subcategory: p.category.parent ? p.category.name : null,
      tint: tints.get(p.categoryId) ?? 0,
      dogSizes: p.dogSizes,
      collections: p.collections.map((c) => c.collection.slug),
      secondHand: isSecondHand(p.category.name, p.category.parent?.name, p.name),
      featured: p.featured,
      sold: sold.get(p.id) ?? 0,
      createdAt: p.createdAt.getTime(),
      condition: p.condition,
      conditionNote: p.conditionNote?.trim() || null,
      breedExamples: p.breedExamples,
      chewLevel: p.chewLevel,
      allergens: p.allergenTags,
      keyPoints: p.keyPoints,
      variantProperties: p.variantProperties,
      variants: p.variants.map((v) => ({
        id: v.id,
        name: v.name,
        // Precio promocional vigente (lib/promo-price-shared.ts): el normal
        // queda como listPrice, tachado.
        price: currentPrice(promoFields(v)),
        ...(promoActive(promoFields(v)) ? { listPrice: v.price.toNumber() } : {}),
        available: available.get(v.id) ?? 0,
        size: normalizeSize(v.size),
        barcode: v.barcode,
        neckCm: v.neckCm?.toNumber() ?? null,
        chestCm: v.chestCm?.toNumber() ?? null,
        backCm: v.backCm?.toNumber() ?? null,
        weightMinKg: v.weightMinKg?.toNumber() ?? null,
        weightMaxKg: v.weightMaxKg?.toNumber() ?? null,
      })),
    }));
}

// Categorías principales con algo en la tienda (directo o en una
// subcategoría), para la barra de arriba: el nombre completo y el corto.
export type StoreCategoryLink = { name: string; label: string };

export async function getStoreCategoryLinks(): Promise<StoreCategoryLink[]> {
  const categories = await prisma.productCategory.findMany({
    where: {
      businessUnit: "PET_SHOP",
      parentId: null,
      OR: [{ products: { some: STORE_PRODUCT_WHERE } }, { children: { some: { products: { some: STORE_PRODUCT_WHERE } } } }],
    },
    select: { name: true, shortName: true },
    orderBy: { name: "asc" },
  });
  return categories.map((c) => ({ name: c.name, label: c.shortName?.trim() || c.name }));
}

// Colecciones vigentes con productos en la tienda, en su orden, más la
// automática "Regalos por menos de $X" si está configurada.
export type StoreCollection = {
  slug: string;
  name: string;
  featured: boolean;
  maxPrice: number | null;
  // Banner de la tienda si es la destacada (null = textos por defecto).
  bannerTitle: string | null;
  bannerText: string | null;
  bannerCta: string | null;
  // "¿Qué necesita hoy?" de la portada: sus productos en orden (null = no sale).
  needProductIds: string[] | null;
};
export const GIFT_COLLECTION_SLUG = "regalos";

export function giftCollectionName(max: number) {
  return `Regalos por menos de $${Number.isInteger(max) ? max : max.toFixed(2)}`;
}

export async function getStoreCollections(giftMaxPrice: number | null): Promise<StoreCollection[]> {
  const collections = await prisma.collection.findMany({
    where: { ...activeCollectionWhere(), products: { some: { product: STORE_PRODUCT_WHERE } } },
    select: {
      slug: true,
      name: true,
      featured: true,
      showAsNeed: true,
      bannerTitle: true,
      bannerText: true,
      bannerCta: true,
      products: { orderBy: { sortOrder: "asc" }, select: { productId: true } },
    },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  });
  const list: StoreCollection[] = collections.map(({ products, showAsNeed, ...c }) => ({
    ...c,
    maxPrice: null,
    needProductIds: showAsNeed ? products.map((p) => p.productId) : null,
    bannerTitle: c.bannerTitle?.trim() || null,
    bannerText: c.bannerText?.trim() || null,
    bannerCta: c.bannerCta?.trim() || null,
  }));
  if (giftMaxPrice !== null && giftMaxPrice > 0 && !list.some((c) => c.slug === GIFT_COLLECTION_SLUG)) {
    list.push({
      slug: GIFT_COLLECTION_SLUG,
      name: giftCollectionName(giftMaxPrice),
      featured: false,
      maxPrice: giftMaxPrice,
      bannerTitle: null,
      bannerText: null,
      bannerCta: null,
      needProductIds: null,
    });
  }
  return list;
}

// Promedio de las opiniones publicadas (lib/reviews.ts), para las tarjetas.
async function ratingsByProduct(productIds: string[]) {
  if (productIds.length === 0) return new Map<string, { average: number; count: number }>();
  const rows = await prisma.productReview.groupBy({
    by: ["productId"],
    where: { productId: { in: productIds }, status: "PUBLICADA" },
    _avg: { rating: true },
    _count: { _all: true },
  });
  return new Map(rows.map((r) => [r.productId, { average: Math.round((r._avg.rating ?? 0) * 10) / 10, count: r._count._all }]));
}

async function withCutouts(products: StoreProduct[]): Promise<StoreProduct[]> {
  const cutouts = await photoCutouts(
    products.flatMap((p) => p.images),
    products.map((p) => p.imageUrl)
  );
  if (cutouts.size === 0) return products;
  return products.map((p) => {
    const own = p.images.flatMap((url) => (cutouts.has(url) ? [[url, cutouts.get(url)!]] : []));
    return own.length > 0 ? { ...p, cutouts: Object.fromEntries(own) } : p;
  });
}

// Foto elegida a mano de cada categoría principal (Productos → categoría),
// por nombre. Sin foto, la tienda usa la de su primer producto.
export type StoreCategoryPhotos = Record<string, { imageUrl: string; cutoutUrl: string | null }>;

export async function getStoreCategoryPhotos(): Promise<StoreCategoryPhotos> {
  const categories = await prisma.productCategory.findMany({
    where: { businessUnit: "PET_SHOP", parentId: null, imageUrl: { not: null } },
    select: { name: true, imageUrl: true },
  });
  const urls = categories.map((c) => c.imageUrl);
  const cutouts = await photoCutouts(urls, urls);
  return Object.fromEntries(categories.map((c) => [c.name, { imageUrl: c.imageUrl!, cutoutUrl: cutouts.get(c.imageUrl!) ?? null }]));
}

export async function getStoreCatalog(): Promise<StoreProduct[]> {
  const products = await prisma.product.findMany({
    where: STORE_PRODUCT_WHERE,
    include: storeProductInclude(),
    orderBy: { name: "asc" },
  });
  const variants = products.flatMap((p) => p.variants);
  const [available, tints, sold, ratings] = await Promise.all([
    availableByVariant(prisma, variants),
    categoryTints(),
    soldByProduct(variants.map((v) => v.id)),
    ratingsByProduct(products.map((p) => p.id)),
  ]);
  return withFlashOffers(
    (await withCutouts(toStoreProducts(products, available, tints, sold))).map((p) => (ratings.has(p.id) ? { ...p, rating: ratings.get(p.id) } : p))
  );
}

export async function getStoreProduct(productId: string): Promise<StoreProduct | null> {
  const product = await prisma.product.findFirst({
    where: { id: productId, ...STORE_PRODUCT_WHERE },
    include: storeProductInclude(),
  });
  if (!product) return null;
  const [available, tints, kits] = await Promise.all([
    availableByVariant(prisma, product.variants),
    categoryTints(),
    product.isKit ? kitComponentsByVariant(prisma, product.variants.slice(0, 1).map((v) => v.id)) : null,
  ]);
  const result = (await withFlashOffers(await withCutouts(toStoreProducts([product], available, tints))))[0] ?? null;
  const pieces = kits?.get(product.variants[0]?.id ?? "");
  return result && pieces ? { ...result, kitPieces: pieces.map((p) => ({ label: p.label, quantity: p.quantity })) } : result;
}

// Para el carrito (guardado en el navegador): precios y existencias
// actuales de las variantes que trae.
export async function getStoreVariants(variantIds: string[]) {
  const variants = await prisma.productVariant.findMany({
    where: { id: { in: variantIds.slice(0, 50) }, ...STORE_VARIANT_WHERE, product: STORE_PRODUCT_WHERE },
    include: { product: true },
  });
  const photos = variants.map((v) => v.product.imageUrl);
  const [available, tints, offers, cutouts] = await Promise.all([
    availableByVariant(prisma, variants),
    categoryTints(),
    activeFlashOffers(prisma, [...new Set(variants.map((v) => v.productId))]),
    photoCutouts(photos, photos),
  ]);
  return variants.map((v) => {
    const offer = offers.get(v.productId);
    const price = v.price.toNumber();
    const now = currentPrice(promoFields(v));
    const withFlash = offer ? Math.min(now, flashPrice(price, offer.percent)) : now;
    return {
      id: v.id,
      productId: v.productId,
      productName: v.product.name,
      variantName: v.name,
      imageUrl: v.product.imageUrl,
      cutoutUrl: cutouts.get(v.product.imageUrl ?? "") ?? null,
      tint: tints.get(v.product.categoryId) ?? 0,
      price: withFlash,
      ...(withFlash < price ? { listPrice: price } : {}),
      ...(offer ? { flash: toStoreFlash(offer) } : {}),
      available: available.get(v.id) ?? 0,
    };
  });
}

// Para "Avísame cuando llegue" (lib/stock-alerts.ts): existencia actual de
// variantes que siguen en la tienda. Las que ya no están, no vienen.
export async function getStoreVariantStock(variantIds: string[], db: Db = prisma) {
  if (variantIds.length === 0) return new Map<string, { productId: string; label: string; available: number }>();
  const variants = await db.productVariant.findMany({
    where: { id: { in: variantIds }, ...STORE_VARIANT_WHERE, product: STORE_PRODUCT_WHERE },
    select: { id: true, name: true, stockItemId: true, productId: true, product: { select: { name: true } } },
  });
  const available = await availableByVariant(db, variants);
  return new Map(
    variants.map((v) => [
      v.id,
      { productId: v.productId, label: variantLabel(v.product.name, v.name), available: available.get(v.id) ?? 0 },
    ])
  );
}

// "Croquetas 4 kg · Grande"; la opción única no se repite.
export function variantLabel(productName: string, variantName: string) {
  const v = variantName.trim();
  return !v || /^[úu]nic[oa]$/i.test(v) ? productName : `${productName} · ${v}`;
}

// --- Pedido ----------------------------------------------------------------

export class OrderError extends Error {}
// El cupón no se puede usar, o el total ya no es el que vio el cliente: el
// carrito se vuelve a calcular antes de reintentar.
export class OrderCouponError extends OrderError {}
// Los puntos no se pueden usar en este carrito. `offer` es lo que muestra la
// franja (components/publico/points-strip.tsx); null = no hay franja.
export type PointsOffer = { state: "entrar" } | { state: "minimo"; minPurchase: number };
export class PointsUnavailableError extends OrderCouponError {
  constructor(message: string, readonly offer: PointsOffer | null = null) {
    super(message);
  }
}

// Cupón de un carrito. Uno personal exige la sesión de su dueño: nunca basta
// su teléfono. invalidCode en el error: cuenta como intento de adivinar.
const BAD_COUPON = "Ese código no existe o ya no se puede usar. Si es un cupón de tu tarjeta, entra a tu cuenta.";

async function findStoreCoupon(db: Db, raw: unknown, signedInId: string | null) {
  const text = typeof raw === "string" ? raw.trim().toUpperCase().replace(/\s+/g, "") : "";
  const code = text && text.length <= 40 ? await db.discountCode.findUnique({ where: { code: text } }) : null;
  // El mismo aviso para todo: no revela que el código es de otra persona.
  if (!code || (code.customerId && code.customerId !== signedInId)) throw new DiscountError(BAD_COUPON, true);
  return code;
}

type StoreCartVariant = Prisma.ProductVariantGetPayload<{ include: { product: { include: { category: { select: { businessUnit: true } } } } } }>;
const CART_VARIANT_INCLUDE = { product: { include: { category: { select: { businessUnit: true } } } } } satisfies Prisma.ProductVariantInclude;

type StorePrice = { unitPrice: Prisma.Decimal; listPrice: Prisma.Decimal | null; flashSaleId: string | null };

// Una pieza en oferta relámpago o con precio promocional ya trae promoción:
// el cupón no la vuelve a descontar.
function storeDiscountLines(variants: StoreCartVariant[], prices: Map<string, StorePrice>, quantities: Map<string, number>): DiscountLine[] {
  return variants.map((v) => {
    const { unitPrice, listPrice } = prices.get(v.id)!;
    return {
      productVariantId: v.id,
      businessUnit: v.product.category.businessUnit,
      unitPrice,
      variantPrice: unitPrice,
      lineTotal: unitPrice.mul(quantities.get(v.id)!),
      discountable: listPrice === null,
    };
  });
}

// Precio de cada variante del carrito, siempre calculado aquí: oferta
// relámpago vigente, precio promocional o el normal. Dentro de la transacción
// del pedido, para que dos pedidos no se pasen del tope de una oferta.
async function priceStoreCart(db: Db, variants: StoreCartVariant[], quantities: Map<string, number>) {
  const offers = await activeFlashOffers(db, [...new Set(variants.map((v) => v.productId))]);
  const offerUnits = new Map<string, number>();
  const prices = new Map<string, StorePrice>();
  let subtotal = new Prisma.Decimal(0);
  for (const v of variants) {
    const qty = quantities.get(v.id)!;
    const offer = offers.get(v.productId);
    // Precio promocional vigente (lib/promo-price-shared.ts); la oferta
    // relámpago solo si deja el precio más bajo.
    const promo = currentPrice(promoFields(v));
    if (offer && flashPrice(v.price.toNumber(), offer.percent) < promo) {
      const used = (offerUnits.get(v.productId) ?? 0) + qty;
      if (offer.remaining !== null && used > offer.remaining) {
        throw new OrderError(
          `De ${v.product.name} quedan ${offer.remaining} ${offer.remaining === 1 ? "pieza" : "piezas"} en oferta. Baja la cantidad para llevártela${offer.remaining === 1 ? "" : "s"} a precio de oferta.`
        );
      }
      offerUnits.set(v.productId, used);
      const unitPrice = new Prisma.Decimal(flashPrice(v.price.toNumber(), offer.percent));
      prices.set(v.id, { unitPrice, listPrice: v.price, flashSaleId: offer.saleId });
    } else if (promo < v.price.toNumber()) {
      prices.set(v.id, { unitPrice: new Prisma.Decimal(promo), listPrice: v.price, flashSaleId: null });
    } else {
      prices.set(v.id, { unitPrice: v.price, listPrice: null, flashSaleId: null });
    }
    subtotal = subtotal.add(prices.get(v.id)!.unitPrice.mul(qty));
  }
  return { prices, subtotal };
}

function cartQuantities(items: unknown): Map<string, number> {
  if (!Array.isArray(items) || items.length === 0) throw new OrderError("Tu carrito está vacío.");
  const quantities = new Map<string, number>();
  for (const item of items) {
    const qty = Number(item?.quantity);
    if (typeof item?.variantId !== "string" || !Number.isInteger(qty) || qty < 1 || qty > 50) {
      throw new OrderError("Revisa las cantidades de tu carrito.");
    }
    quantities.set(item.variantId, (quantities.get(item.variantId) ?? 0) + qty);
  }
  if (quantities.size > 30) throw new OrderError("Máximo 30 productos distintos por pedido.");
  return quantities;
}

function storeCartVariants(db: Db, quantities: Map<string, number>) {
  return db.productVariant.findMany({
    where: { id: { in: [...quantities.keys()] }, ...STORE_VARIANT_WHERE, product: STORE_PRODUCT_WHERE },
    include: CART_VARIANT_INCLUDE,
  });
}

// Intentos con códigos que no sirven, por conexión: para que no se adivinen.
const COUPON_ATTEMPTS = "cupon-tienda";

export async function assertCouponAttempts() {
  if (await isLockedOut(COUPON_ATTEMPTS)) throw new OrderCouponError((await tooManyAttemptsError()).message);
}

async function toCouponError(err: DiscountError): Promise<OrderCouponError> {
  if (err.invalidCode) await recordFailure(COUPON_ATTEMPTS);
  return new OrderCouponError(err.message);
}

// Consultas de descuento por conexión (el carrito pide una por cambio).
const MAX_QUOTES = 120;
const QUOTE_WINDOW_MS = 10 * 60 * 1000;
const recentQuotes = new Map<string, number[]>();

async function takeCouponSlot() {
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  takeQuoteSlot(`cupon:${ip}`);
}

function takeQuoteSlot(key: string) {
  const now = Date.now();
  const mine = (recentQuotes.get(key) ?? []).filter((t) => now - t < QUOTE_WINDOW_MS);
  if (mine.length >= MAX_QUOTES) throw new OrderCouponError("Demasiados intentos seguidos. Espera unos minutos.");
  mine.push(now);
  if (recentQuotes.size > 5000) recentQuotes.clear();
  recentQuotes.set(key, mine);
}

// Cuánto descuenta un cupón en este carrito (POST /api/tienda/cupon). Solo
// consulta: el cupón se aparta al hacer el pedido.
export async function quoteStoreCoupon(input: { items?: unknown; code?: unknown }, signedInId: string | null) {
  await takeCouponSlot();
  await assertCouponAttempts();
  try {
    return await quoteCoupon(input, signedInId);
  } catch (err) {
    if (err instanceof DiscountError) throw await toCouponError(err);
    throw err;
  }
}

async function quoteCoupon(input: { items?: unknown; code?: unknown }, signedInId: string | null) {
  const quantities = cartQuantities(input.items);
  const coupon = await findStoreCoupon(prisma, input.code, signedInId);
  const variants = await storeCartVariants(prisma, quantities);
  if (variants.length !== quantities.size) {
    throw new OrderError("Algún producto de tu carrito ya no está disponible. Revisa tu carrito.");
  }
  const { prices, subtotal } = await priceStoreCart(prisma, variants, quantities);
  const { code, amount } = await checkDiscountCode(prisma, {
    discountCodeId: coupon.id,
    customerId: signedInId ?? undefined,
    lines: storeDiscountLines(variants, prices, quantities),
    place: "tienda",
  });
  const label = await prisma.discountCode.findUniqueOrThrow({ where: { id: code.id }, include: COUPON_LABEL_INCLUDE });
  return { code: code.code, label: couponLabel(label), discount: amount.toNumber(), subtotal: subtotal.toNumber() };
}

// Cuánto pagan los puntos del cliente con sesión en este carrito (POST
// /api/tienda/cupon con points: true). Solo consulta: se apartan al pedir.
export async function quoteStorePoints(input: { items?: unknown }, signedInId: string | null) {
  if (!signedInId) {
    const { rules } = await loadRedeemConfig(prisma);
    throw new PointsUnavailableError("Entra a tu cuenta para usar tus puntos.", rules.PET_SHOP.enabled ? { state: "entrar" } : null);
  }
  // Por cuenta, no por conexión: la franja consulta sola en cada carrito y
  // les quitaba a los cupones su límite.
  takeQuoteSlot(`puntos:${signedInId}`);
  const quantities = cartQuantities(input.items);
  const variants = await storeCartVariants(prisma, quantities);
  if (variants.length !== quantities.size) {
    throw new OrderError("Algún producto de tu carrito ya no está disponible. Revisa tu carrito.");
  }
  const { prices, subtotal } = await priceStoreCart(prisma, variants, quantities);
  await expireStorePoints(signedInId);
  const quotes = await quoteForCustomer(prisma, signedInId, storeDiscountLines(variants, prices, quantities));
  const { points, amount } = redemptionTotal(quotes.filter((q) => q.points > 0));
  if (points <= 0) {
    const minPurchase = quotes.find((q) => q.belowMinimum !== null)?.belowMinimum ?? null;
    throw new PointsUnavailableError(
      quotes.find((q) => q.reason)?.reason ?? "Tu carrito no tiene productos que se puedan pagar con puntos.",
      minPurchase !== null ? { state: "minimo", minPurchase } : null
    );
  }
  // Su saldo en los negocios que pagan este carrito.
  const available = quotes.reduce((sum, q) => sum + q.available, 0);
  return { points, discount: amount, available, subtotal: subtotal.toNumber() };
}

// Lo vencido sale del saldo antes de mostrarlo (lib/loyalty-expiry.ts).
async function expireStorePoints(customerId: string) {
  await prisma.$transaction(async (tx) => {
    await lockCustomer(tx, customerId);
    await expireCustomerPoints(tx, customerId);
  });
}

// Cupones que el cliente con sesión puede elegir en su carrito.
// La tienda solo vende Pet Shop: los de Cafetería no se ofrecen aquí.
export async function listStoreCoupons(customerId: string) {
  const codes = await prisma.discountCode.findMany({
    where: {
      customerId,
      isActive: true,
      OR: [{ usedAt: null }, { isReusable: true }],
      AND: [
        { OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] },
        { OR: [{ businessUnit: null }, { businessUnit: "PET_SHOP" }] },
        { OR: [{ productVariantId: null }, { productVariant: { product: { category: { businessUnit: "PET_SHOP" } } } }] },
      ],
    },
    include: COUPON_LABEL_INCLUDE,
    orderBy: { id: "asc" },
  });
  return codes.map((c) => ({ code: c.code, label: couponLabel(c), expiresAt: c.expiresAt?.toISOString() ?? null }));
}

export type PlaceOrderInput = {
  items: { variantId: string; quantity: number }[];
  fulfillment: OnlineOrderFulfillment;
  name: string;
  phone: string;
  address?: string;
  // Zona de envío (Administración → Envíos); con una sola zona activa se
  // puede omitir.
  deliveryZoneId?: string;
  // Día de entrega "YYYY-MM-DD" si la zona tiene días de reparto
  // (lib/delivery-schedule-shared.ts).
  deliveryDate?: string;
  // Horario "10:00-12:00" si la zona los tiene, y punto de entrega si lo
  // recibe ahí y no en su domicilio.
  deliveryTime?: string;
  deliveryPoint?: string;
  notes?: string;
  privacyAccepted: boolean;
  // EN_LINEA: paga con Clip antes de que se prepare (lib/online-payments.ts).
  payment?: "EN_LINEA" | "AL_RECIBIR";
  // Campo trampa (ver components/publico/signup-form.tsx).
  website?: string;
  // Un cupón o código, y el total que el cliente vio con él: si ya no es el
  // mismo, el pedido no pasa y se le enseña el nuevo.
  couponCode?: string;
  expectedTotal?: number;
  // Pagar parte con los puntos del saldo (con sesión; nunca con cupón).
  usePoints?: boolean;
};

const WINDOW_MS = 60 * 60 * 1000;
// Pedidos por hora desde una misma conexión. STORE_ORDERS_PER_IP_HOUR lo
// cambia: las pruebas e2e salen todas de 127.0.0.1 y pasan de 6.
function maxPerIp() {
  const n = Number(process.env.STORE_ORDERS_PER_IP_HOUR);
  return Number.isInteger(n) && n > 0 ? n : 6;
}
const MAX_TOTAL = 100;
const perIp = new Map<string, number[]>();
let total: number[] = [];

async function takeSlot() {
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const now = Date.now();
  const mine = (perIp.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  total = total.filter((t) => now - t < WINDOW_MS);
  if (mine.length >= maxPerIp() || total.length >= MAX_TOTAL) {
    throw new OrderError("Demasiados pedidos seguidos. Intenta más tarde o llámanos.");
  }
  mine.push(now);
  total.push(now);
  perIp.set(ip, mine);
  if (perIp.size > 5000) perIp.clear();
}

function cleanText(value: unknown, label: string, max: number, required: boolean) {
  const v = typeof value === "string" ? value.trim().replace(/[ \t]+/g, " ") : "";
  if (required && !v) throw new OrderError(`${label} es obligatorio.`);
  if (v.length > max) throw new OrderError(`${label}: máximo ${max} caracteres.`);
  return v;
}

export function randomFolio(prefix = "PDP") {
  return `${prefix}-${Math.floor(1000 + Math.random() * 9000)}${Math.floor(Math.random() * 10)}`;
}

// signedInId: cliente con sesión en la tienda (lib/customer-account.ts), o
// null. Solo importa si el pedido trae un cupón personal.
export async function placeOnlineOrder(
  input: PlaceOrderInput,
  signedInId: string | null = null
): Promise<{ id: string; publicToken: string; folio: string; payOnline: boolean }> {
  const branch = await prisma.branch.findUnique({ where: { id: DEFAULT_BRANCH_ID } });
  if (branch && storeComingSoon(branch)) throw new OrderError("La tienda en línea todavía no abre. ¡Muy pronto!");
  if (!branch || !storeOpenNow(branch)) throw new OrderError("La tienda en línea no está recibiendo pedidos por ahora.");
  if (typeof input.website === "string" && input.website.trim()) {
    throw new OrderError("No se pudo completar el pedido. Llámanos o visítanos.");
  }

  const fulfillment = input.fulfillment;
  if (fulfillment !== "RECOGER" && fulfillment !== "ENVIO") throw new OrderError("Elige cómo recibir tu pedido.");
  if (fulfillment === "RECOGER" && !branch.storePickupEnabled) throw new OrderError("Por ahora no hay recoger en tienda.");
  let zone: { id: string; name: string; fee: Prisma.Decimal; freeFrom: Prisma.Decimal | null } | null = null;
  let deliveryDate: string | null = null;
  let deliveryTime: string | null = null;
  let deliveryPoint: string | null = null;
  if (fulfillment === "ENVIO") {
    const zones = branch.storeDeliveryEnabled
      ? await prisma.deliveryZone.findMany({
          where: { branchId: DEFAULT_BRANCH_ID, isActive: true },
          select: {
            id: true,
            name: true,
            fee: true,
            freeFrom: true,
            deliveryDays: true,
            homeDelivery: true,
            deliveryPoints: true,
            timeSlots: true,
          },
        })
      : [];
    if (zones.length === 0) throw new OrderError("Por ahora no hay envío a domicilio.");
    const chosen =
      typeof input.deliveryZoneId === "string" && input.deliveryZoneId
        ? (zones.find((z) => z.id === input.deliveryZoneId) ?? null)
        : zones.length === 1
          ? zones[0]
          : null;
    if (!chosen) {
      throw new OrderError(
        input.deliveryZoneId ? "Ya no entregamos en esa zona. Elige otra." : "Elige tu zona de entrega."
      );
    }
    // Zona con días de reparto: el cliente elige uno de los próximos.
    zone = chosen;
    if (typeof input.deliveryPoint === "string" && input.deliveryPoint) {
      if (!chosen.deliveryPoints.includes(input.deliveryPoint)) throw new OrderError("Ese punto de entrega ya no está disponible. Elige otro.");
      deliveryPoint = input.deliveryPoint;
    } else if (!chosen.homeDelivery) throw new OrderError("Elige tu punto de entrega.");
    const days = zoneDeliveryDays(chosen, branch.storeDeliveryCutoff);
    if (days.length > 0) {
      if (typeof input.deliveryDate !== "string" || !input.deliveryDate) {
        throw new OrderError("Elige qué día quieres recibir tu pedido.");
      }
      const day = days.find((d) => d.date === input.deliveryDate);
      if (!day) {
        throw new OrderError(
          `Ya no podemos entregar ese día. El próximo día de entrega en ${chosen.name} es el ${formatDeliveryDate(days[0].date)}.`
        );
      }
      if (day.times.length > 0) {
        if (typeof input.deliveryTime !== "string" || !input.deliveryTime) throw new OrderError("Elige a qué hora quieres recibir tu pedido.");
        if (!day.times.includes(input.deliveryTime)) throw new OrderError("Ese horario ya no está disponible. Elige otro.");
        deliveryTime = input.deliveryTime;
      }
      deliveryDate = input.deliveryDate;
    }
  }

  const name = cleanText(input.name, "Tu nombre", 80, true);
  let phone: string | null;
  try {
    phone = normalizePhoneMx(typeof input.phone === "string" ? input.phone : "", "Tu teléfono");
  } catch (err) {
    throw new OrderError(err instanceof Error ? err.message : "Revisa tu teléfono.");
  }
  if (!phone) throw new OrderError("Tu teléfono es obligatorio.");
  const homeAddress =
    fulfillment === "ENVIO" && !deliveryPoint ? cleanText(input.address, "La dirección de entrega", 300, true) : null;
  const address = deliveryPoint ? pointAddress(deliveryPoint) : homeAddress;
  const notes = cleanText(input.notes, "Las notas", 300, false) || null;
  if (input.privacyAccepted !== true) throw new OrderError("Para pedir, acepta el aviso de privacidad.");

  const payOnline = input.payment === "EN_LINEA";
  if (payOnline && !(await isOnlinePaymentReady())) {
    throw new OrderError("El pago en línea no está disponible por ahora. Elige pagar al recibir.");
  }

  const quantities = cartQuantities(input.items);
  const usePoints = input.usePoints === true;
  if (usePoints && input.couponCode) throw new OrderCouponError("Los puntos no se combinan con cupones: elige uno.");
  if (usePoints && !signedInId) throw new OrderCouponError("Entra a tu cuenta para usar tus puntos.");

  await takeSlot();
  if (input.couponCode) await assertCouponAttempts();

  for (let attempt = 0; ; attempt++) {
    try {
      return await prisma.$transaction(
        async (tx) => {
          const variants = await storeCartVariants(tx, quantities);
          if (variants.length !== quantities.size) {
            throw new OrderError("Algún producto de tu carrito ya no está disponible. Revisa tu carrito.");
          }
          const { byVariant: available, pieceAvailable, kits } = await storeAvailability(tx, variants);
          const short = shortPiece(
            [...quantities.entries()].map(([variantId, quantity]) => ({ variantId, quantity })),
            pieceAvailable,
            kits
          );
          if (short) {
            throw new OrderError(
              `Tu carrito lleva más ${short.label} de las que hay (quedan ${short.left}), contando las que vienen en kits. Baja alguna cantidad.`
            );
          }
          for (const v of variants) {
            const left = available.get(v.id) ?? 0;
            if (quantities.get(v.id)! > left) {
              throw new OrderError(
                left === 0
                  ? `${v.product.name} (${v.name}) se agotó. Quítalo de tu carrito.`
                  : `De ${v.product.name} (${v.name}) solo quedan ${left}.`
              );
            }
          }
          const { prices, subtotal } = await priceStoreCart(tx, variants, quantities);
          const deliveryFee = zone
            ? deliveryFeeFor(subtotal.toNumber(), zone.fee.toNumber(), zone.freeFrom?.toNumber() ?? null)
            : 0;
          // Cupón: se calcula de nuevo y queda apartado para este pedido en la
          // misma transacción (dos pedidos no usan el mismo). El envío gratis
          // se midió arriba, antes del descuento, y el envío no se descuenta.
          const coupon = input.couponCode ? await findStoreCoupon(tx, input.couponCode, signedInId) : null;
          const discount = coupon
            ? await validateAndConsumeDiscountCode(tx, {
                discountCodeId: coupon.id,
                customerId: signedInId ?? undefined,
                lines: storeDiscountLines(variants, prices, quantities),
                place: "tienda",
              })
            : new Prisma.Decimal(0);
          // Puntos: los mismos topes que en caja, con el saldo bloqueado; se
          // apartan para este pedido (lib/online-order-points.ts).
          const folio = randomFolio();
          let points: { points: number; amount: number } | null = null;
          if (usePoints && signedInId) {
            await lockCustomer(tx, signedInId);
            try {
              points = await holdOrderPoints(tx, signedInId, folio, storeDiscountLines(variants, prices, quantities));
            } catch (err) {
              // Choque con otro pedido a la vez: se reintenta abajo.
              if (err instanceof Prisma.PrismaClientKnownRequestError) throw err;
              throw new OrderCouponError(err instanceof Error ? err.message : "No se pudieron usar tus puntos.");
            }
          }
          const orderTotal = subtotal.sub(discount).sub(points?.amount ?? 0).add(deliveryFee);
          if ((coupon || points) && !(Math.abs(Number(input.expectedTotal) - orderTotal.toNumber()) < 0.005)) {
            throw new OrderCouponError("El total de tu pedido cambió. Revísalo y vuelve a enviarlo.");
          }
          if (payOnline && orderTotal.lessThan(1)) throw new OrderError("El pago en línea es desde $1.00. Elige pagar al recibir.");

          // Cliente: el del teléfono si ya existe (sin modificarlo: el pedido
          // guarda su propia dirección), o uno nuevo con tarjeta, igual que el
          // registro en línea (cupón de bienvenida por activar con su compra).
          let customer = await tx.customer.findUnique({ where: { phone }, select: { id: true } });
          // Con puntos el pedido es de quien tiene la sesión.
          if (points && signedInId) {
            if (customer && customer.id !== signedInId) {
              throw new OrderCouponError("Tus puntos solo se pueden usar con el teléfono de tu cuenta. Cámbialo o quita los puntos.");
            }
            customer = { id: signedInId };
          }
          // Con un cupón personal el pedido es de su dueño, el de la sesión.
          if (coupon?.customerId) {
            if (customer && customer.id !== coupon.customerId) {
              throw new OrderCouponError("Tu cupón solo se puede usar con el teléfono de tu cuenta. Cámbialo o quita el cupón.");
            }
            customer = { id: coupon.customerId };
          }
          if (!customer) {
            const now = new Date();
            customer = await tx.customer.create({
              data: { name, phone, address: homeAddress, source: "WEB", privacyAcceptedAt: now },
              select: { id: true },
            });
            await tx.loyaltyCard.create({ data: { customerId: customer.id } });
            // Se activa cuando caja confirma su teléfono (confirmWebCustomer).
            await createWelcomeCoupon(tx, customer.id, { validated: false });
          }

          const order = await tx.onlineOrder.create({
            data: {
              folio,
              ...(payOnline
                ? {
                    status: "POR_PAGAR",
                    onlinePayment: { create: { amount: orderTotal, expiresAt: new Date(Date.now() + PAY_WINDOW_MINUTES * 60_000) } },
                  }
                : {}),
              fulfillment,
              customerId: customer.id,
              name,
              phone,
              address,
              deliveryZoneId: zone?.id ?? null,
              deliveryZoneName: zone?.name ?? null,
              deliveryDate,
              deliveryTime,
              deliveryPoint,
              notes,
              subtotal,
              deliveryFee,
              discountCodeId: coupon?.id ?? null,
              discountTotal: discount,
              pointsUsed: points?.points ?? 0,
              pointsDiscount: points?.amount ?? 0,
              items: {
                create: variants.map((v) => ({
                  productVariantId: v.id,
                  productName: v.product.name,
                  variantName: v.name,
                  unitPrice: prices.get(v.id)!.unitPrice,
                  listPrice: prices.get(v.id)!.listPrice,
                  flashSaleId: prices.get(v.id)!.flashSaleId,
                  quantity: quantities.get(v.id)!,
                })),
              },
            },
          });
          return { id: order.id, publicToken: order.publicToken, folio: order.folio, payOnline };
        },
        // Dos pedidos a la vez por la última pieza: uno de los dos se reintenta.
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
      );
    } catch (err) {
      const code = err && typeof err === "object" && "code" in err ? (err as { code: string }).code : null;
      if ((code === "P2034" || code === "P2002") && attempt < 3) continue;
      if (err instanceof DiscountError) throw await toCouponError(err);
      throw err;
    }
  }
}

// --- Consultas ---------------------------------------------------------------

export const ORDER_INCLUDE = {
  items: { orderBy: { productName: "asc" } },
  deliveryZone: { select: { variantId: true } },
  sale: { select: { id: true, total: true, createdAt: true } },
  onlinePayment: true,
  discountCode: { include: COUPON_LABEL_INCLUDE },
  whatsappMessages: {
    orderBy: { createdAt: "asc" },
    select: { id: true, kind: true, status: true, error: true, createdAt: true },
  },
} satisfies Prisma.OnlineOrderInclude;

export type OnlineOrderView = {
  id: string;
  folio: string;
  status: "POR_PAGAR" | "NUEVO" | "LISTO" | "ENTREGADO" | "CANCELADO";
  fulfillment: OnlineOrderFulfillment;
  name: string;
  phone: string;
  address: string | null;
  deliveryZoneId: string | null;
  deliveryZoneName: string | null;
  // Entrega programada y "no se pudo entregar" (lib/delivery-schedule-shared.ts).
  deliveryDate: string | null;
  deliveryTime: string | null;
  deliveryPoint: string | null;
  deliveryAttempts: number;
  deliveryFailedAt: string | null;
  deliveryFailReason: string | null;
  notes: string | null;
  subtotal: number;
  deliveryFee: number;
  // Cupón que usó al pedir; null = sin cupón. El total ya lo trae restado.
  discount: { amount: number; label: string } | null;
  // Puntos con que pagó una parte (al cancelar, regresan a su saldo).
  pointsUsed: number;
  total: number;
  // Pago en línea con Clip; null = paga al recibir. due: lo que falta cobrarle.
  payment: {
    status: OnlinePaymentState;
    amount: number;
    checkoutUrl: string | null;
    expiresAt: string;
    receiptNo: string | null;
    error: string | null;
  } | null;
  due: number;
  createdAt: string;
  readyAt: string | null;
  closedAt: string | null;
  cancelReason: string | null;
  publicToken: string;
  customerId: string | null;
  saleId: string | null;
  items: { id: string; productVariantId: string; productName: string; variantName: string; unitPrice: number; quantity: number }[];
  // Avisos automáticos de WhatsApp de este pedido (lib/whatsapp.ts).
  whatsapp: WhatsAppMessageView[];
};

export function toOrderView(order: Prisma.OnlineOrderGetPayload<{ include: typeof ORDER_INCLUDE }>): OnlineOrderView {
  const subtotal = order.subtotal.toNumber();
  const deliveryFee = order.deliveryFee.toNumber();
  const total = onlineOrderTotal(order);
  const payment = order.onlinePayment && {
    status: order.onlinePayment.status,
    amount: order.onlinePayment.amount.toNumber(),
    checkoutUrl: order.onlinePayment.checkoutUrl,
    expiresAt: order.onlinePayment.expiresAt.toISOString(),
    receiptNo: order.onlinePayment.receiptNo,
    error: order.onlinePayment.lastError,
  };
  return {
    id: order.id,
    folio: order.folio,
    status: order.status,
    fulfillment: order.fulfillment,
    name: order.name,
    phone: order.phone,
    address: order.address,
    deliveryZoneId: order.deliveryZoneId,
    deliveryZoneName: order.deliveryZoneName,
    deliveryDate: order.deliveryDate,
    deliveryTime: order.deliveryTime,
    deliveryPoint: order.deliveryPoint,
    deliveryAttempts: order.deliveryAttempts,
    deliveryFailedAt: order.deliveryFailedAt?.toISOString() ?? null,
    deliveryFailReason: order.deliveryFailReason,
    notes: order.notes,
    subtotal,
    deliveryFee,
    discount: order.discountTotal.gt(0)
      ? { amount: order.discountTotal.toNumber(), label: order.discountCode ? couponLabel(order.discountCode) : "" }
      : order.pointsDiscount.gt(0)
        ? { amount: order.pointsDiscount.toNumber(), label: `Puntos (${order.pointsUsed.toLocaleString("es-MX")} pts)` }
        : null,
    pointsUsed: order.pointsUsed,
    total,
    payment,
    due: amountDue(total, payment),
    createdAt: order.createdAt.toISOString(),
    readyAt: order.readyAt?.toISOString() ?? null,
    closedAt: order.closedAt?.toISOString() ?? null,
    cancelReason: order.cancelReason,
    publicToken: order.publicToken,
    customerId: order.customerId,
    saleId: order.saleId,
    items: order.items.map((i) => ({
      id: i.id,
      productVariantId: i.productVariantId,
      productName: i.productName,
      variantName: i.variantName,
      unitPrice: i.unitPrice.toNumber(),
      quantity: i.quantity,
    })),
    whatsapp: order.whatsappMessages.map((m) => ({
      id: m.id,
      kind: m.kind,
      status: m.status,
      error: m.error,
      createdAt: m.createdAt.toISOString(),
    })),
  };
}

export async function getOrderByToken(token: string) {
  const order = await prisma.onlineOrder.findUnique({ where: { publicToken: token }, include: ORDER_INCLUDE });
  return order && order.kind === "PEDIDO" ? toOrderView(order) : null;
}

// Pagos en línea que alguien debe ver: por confirmar, por reembolsar y los
// que Clip no aclaró.
const PAYMENTS_TO_WATCH = {
  kind: "PEDIDO",
  OR: [
    { status: "POR_PAGAR" },
    { status: "CANCELADO", onlinePayment: { status: { in: ["PAGADO", "REEMBOLSANDO"] } } },
    { status: "CANCELADO", onlinePayment: { status: "PENDIENTE", lastError: { not: null } } },
  ],
} satisfies Prisma.OnlineOrderWhereInput;

export async function listOnlineOrders(status: "abiertos" | "pagos" | "entregados" | "cancelados") {
  const where: Prisma.OnlineOrderWhereInput =
    status === "pagos"
      ? PAYMENTS_TO_WATCH
      : status === "abiertos"
        ? { kind: "PEDIDO", status: { in: [...OPEN_ORDER_STATUSES] } }
        : { kind: "PEDIDO", status: status === "entregados" ? "ENTREGADO" : "CANCELADO" };
  const orders = await prisma.onlineOrder.findMany({
    where,
    include: ORDER_INCLUDE,
    orderBy: { createdAt: status === "abiertos" ? "asc" : "desc" },
    take: status === "abiertos" ? 200 : 100,
  });
  return orders.map(toOrderView);
}

export function countPaymentsToWatch() {
  return prisma.onlineOrder.count({ where: PAYMENTS_TO_WATCH });
}

export async function countOrders() {
  const rows = await prisma.onlineOrder.groupBy({
    by: ["status"],
    // Los apartados (lib/layaways.ts) tienen su propia pantalla.
    where: { kind: "PEDIDO", status: { in: [...OPEN_ORDER_STATUSES] } },
    _count: true,
  });
  const nuevos = rows.find((r) => r.status === "NUEVO")?._count ?? 0;
  const listos = rows.find((r) => r.status === "LISTO")?._count ?? 0;
  return { nuevos, abiertos: nuevos + listos };
}
