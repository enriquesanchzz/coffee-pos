import "server-only";
import { prisma } from "./prisma";
import { DELIVERY_PRODUCT_ID } from "./constants";
import { getBusinessSettings } from "./settings";
import { getVariantStockInfo } from "./pet-stock";
import { availableByVariant, STORE_PRODUCT_WHERE } from "./online-store";
import { calculateRecipeVersionCost } from "./recipe-cost";
import { zonedDateKey } from "./time";
import { formatCurrency as formatMoney } from "./utils";
import { getStoreAnalytics } from "./store-analytics";
import {
  DEFAULT_EXPIRY_ALERT_DAYS,
  expiryIssues,
  hasDescription,
  hasPhoto,
  marginIssue,
  marginPercent,
  sortIssues,
  type QualityIssue,
} from "./catalog-quality-shared";

// Calidad del catálogo: todo lo que hay que arreglar en un solo lugar.
// - Margen negativo o menor a MIN_MARGIN_PERCENT (precio sin IVA contra el
//   costo de la receta o el costo cotizado del proveedor), o sin costo.
// - Tienda en línea: sin foto, sin descripción, agotados pero visibles.
// - Pet Shop: piezas caducadas o por caducar (lotes de Compras).
// - Búsquedas de la tienda sin resultado (lib/store-analytics.ts).
export async function getCatalogQuality(now = new Date(), opts: { searches?: boolean } = {}) {
  const settings = await getBusinessSettings();
  const today = zonedDateKey(now);

  const [products, storeIds] = await Promise.all([
    prisma.product.findMany({
      where: { isActive: true, id: { not: DELIVERY_PRODUCT_ID } },
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        type: true,
        imageUrl: true,
        imageUrls: true,
        onlineDescription: true,
        keyPoints: true,
        tracksExpiration: true,
        category: { select: { businessUnit: true } },
        variants: {
          where: { isActive: true },
          select: {
            id: true,
            name: true,
            price: true,
            stockItemId: true,
            _count: { select: { kitComponents: true } },
            stockItem: {
              select: {
                expirationAlertDays: true,
                suppliers: { where: { isSelected: true }, take: 1, select: { cost: true } },
              },
            },
            recipes: {
              where: { kind: "PRODUCTO_VENDIBLE" },
              take: 1,
              select: { versions: { where: { isActive: true }, take: 1, select: { id: true, _count: { select: { ingredients: true } } } } },
            },
          },
        },
      },
    }),
    prisma.product.findMany({ where: STORE_PRODUCT_WHERE, select: { id: true } }),
  ]);
  const inStore = new Set(storeIds.map((p) => p.id));
  // Con inventario propio o kit (su existencia sale de sus piezas).
  const sellsPieces = (v: { stockItemId: string | null; _count: { kitComponents: number } }) => !!v.stockItemId || v._count.kitComponents > 0;

  const stockItemIds = products.flatMap((p) => p.variants.map((v) => v.stockItemId).filter((id): id is string => !!id));
  const storeVariants = products
    .filter((p) => inStore.has(p.id))
    .flatMap((p) => p.variants.filter((v) => sellsPieces(v) && v.price.toNumber() > 0).map((v) => ({ id: v.id, stockItemId: v.stockItemId })));
  const [stockInfo, available] = await Promise.all([getVariantStockInfo(stockItemIds), availableByVariant(prisma, storeVariants)]);

  const issues: QualityIssue[] = [];
  const unitLabel = (n: number) => (n === 1 ? "1 pieza" : `${n.toLocaleString("es-MX")} piezas`);

  for (const p of products) {
    const base = { productId: p.id, productName: p.name };

    if (inStore.has(p.id)) {
      if (!hasPhoto(p)) issues.push({ ...base, kind: "sin-foto", detail: "Visible en la tienda en línea" });
      if (!hasDescription(p)) issues.push({ ...base, kind: "sin-descripcion", detail: "Ficha de la tienda sin descripción ni puntos clave" });
      const sellable = p.variants.filter((v) => sellsPieces(v) && v.price.toNumber() > 0);
      if (sellable.length > 0 && sellable.every((v) => (available.get(v.id) ?? 0) <= 0)) {
        issues.push({ ...base, kind: "agotado-visible", detail: sellable.length === 1 ? "Sin existencia" : `Ninguna de sus ${sellable.length} opciones tiene existencia` });
      }
    }

    for (const v of p.variants) {
      const price = v.price.toNumber();
      const variant = { ...base, variantId: v.id, variantName: v.name };

      // Costo: receta (insumos cotizados) o pieza de reventa (proveedor elegido).
      let cost: number | null = null;
      let costKnown = false;
      if (p.type === "RECETA") {
        const version = v.recipes[0]?.versions[0];
        if (version && version._count.ingredients > 0) {
          cost = (await calculateRecipeVersionCost(prisma, version.id)).toNumber();
          costKnown = cost > 0;
        }
      } else if (v.stockItem) {
        cost = v.stockItem.suppliers[0]?.cost.toNumber() ?? null;
        costKnown = cost !== null && cost > 0;
      }
      if (price > 0 && cost !== null && costKnown) {
        const margin = marginPercent(price, cost, settings);
        const kind = marginIssue(margin);
        if (kind) {
          issues.push({
            ...variant,
            kind,
            detail: `Precio ${formatMoney(price)} · costo ${formatMoney(cost)} · margen ${margin!.toLocaleString("es-MX")}%`,
          });
        }
      } else if (price > 0 && (p.type === "RECETA" ? cost !== null : !!v.stockItem)) {
        issues.push({
          ...variant,
          kind: "sin-costo",
          detail: p.type === "RECETA" ? "Insumos de la receta sin costo cotizado" : "Sin costo de proveedor en Compras",
        });
      }

      if (v.stockItemId && p.tracksExpiration) {
        const info = stockInfo.get(v.stockItemId);
        if (info) {
          const r = expiryIssues(info.lots, today, v.stockItem?.expirationAlertDays ?? DEFAULT_EXPIRY_ALERT_DAYS);
          if (r.expired > 0) issues.push({ ...variant, kind: "caducado", detail: `${unitLabel(r.expired)} ya caducada${r.expired === 1 ? "" : "s"}` });
          if (r.soon > 0 && r.soonest) {
            const [y, m, d] = r.soonest.split("-");
            issues.push({ ...variant, kind: "por-caducar", detail: `${unitLabel(r.soon)} · la primera caduca el ${d}/${m}/${y}` });
          }
        }
      }
    }
  }

  const emptySearches = opts.searches === false ? [] : (await getStoreAnalytics(30, now)).emptySearches.slice(0, 10);
  return { issues: sortIssues(issues), productCount: products.length, emptySearches };
}

// Lo que le falta capturar a un producto (lo demás es de precio o existencia).
const MISSING_DATA = new Set<QualityIssue["kind"]>(["sin-foto", "sin-descripcion", "sin-costo"]);

// Para el aviso de Productos: cuántos productos tienen algo pendiente, sin
// las búsquedas de la tienda.
export async function countCatalogIssues() {
  const { issues } = await getCatalogQuality(new Date(), { searches: false });
  const distinct = (list: QualityIssue[]) => new Set(list.map((i) => i.productId)).size;
  return { missingData: distinct(issues.filter((i) => MISSING_DATA.has(i.kind))), total: distinct(issues) };
}
