import "server-only";
import { prisma } from "./prisma";
import { getStoreCatalog } from "./online-store";
import { COMPLEMENT_DAYS, COMPLEMENT_LIMIT, coPurchaseCounts, pickComplements } from "./complements-shared";
import { quickAddVariant } from "./store-look";
import { sqlUtc } from "@/lib/sql-time";

// Venta complementaria en la tienda en línea ("Los dos juntos" en el
// producto y una sola sugerencia en el carrito). Sale de lo que la gente
// compra junta: ventas completadas (caja y pedidos ya cobrados) y pedidos en
// línea abiertos, de los últimos 180 días
// (si no alcanza, no se sugiere). Solo productos de la tienda con existencias.
// Guía: docs/venta-complementaria.md.

// Lo elegido a mano en Productos (Product.complementIds) va primero.

// 15 min de caché (COMPLEMENT_CACHE_SECONDS lo cambia; las pruebas e2e usan 0).
function cacheMs() {
  const seconds = Number(process.env.COMPLEMENT_CACHE_SECONDS);
  return (Number.isFinite(seconds) && seconds >= 0 ? seconds : 15 * 60) * 1000;
}
let cache: { at: number; pairs: Map<string, Map<string, number>> } | null = null;

async function baskets(): Promise<string[][]> {
  const since = new Date(Date.now() - COMPLEMENT_DAYS * 24 * 60 * 60 * 1000);
  const [sales, orders] = await Promise.all([
    prisma.$queryRaw<{ ids: string[] }[]>`
      SELECT array_agg(DISTINCT pv."productId") AS ids
      FROM sale_items si
      JOIN sales s ON s.id = si."saleId"
      JOIN product_variants pv ON pv.id = si."productVariantId"
      WHERE s.status = 'COMPLETADA' AND s."createdAt" >= ${sqlUtc(since)}
      GROUP BY si."saleId"
      HAVING count(DISTINCT pv."productId") > 1`,
    // Pedidos aún sin cobrar (los cobrados ya están en sus ventas).
    prisma.$queryRaw<{ ids: string[] }[]>`
      SELECT array_agg(DISTINCT pv."productId") AS ids
      FROM online_order_items oi
      JOIN online_orders o ON o.id = oi."orderId"
      JOIN product_variants pv ON pv.id = oi."productVariantId"
      WHERE o.status <> 'CANCELADO' AND o."saleId" IS NULL AND o."createdAt" >= ${sqlUtc(since)}
      GROUP BY oi."orderId"
      HAVING count(DISTINCT pv."productId") > 1`,
  ]);
  return [...sales, ...orders].map((r) => r.ids);
}

async function pairs() {
  if (cache && Date.now() - cache.at < cacheMs()) return cache.pairs;
  cache = { at: Date.now(), pairs: coPurchaseCounts(await baskets()) };
  return cache.pairs;
}

export async function getStoreComplements(forIds: string[], options: { limit?: number; quickAdd?: boolean } = {}) {
  const ids = Array.from(new Set(forIds)).slice(0, 30);
  if (ids.length === 0) return [];
  const [catalog, together, chosen] = await Promise.all([
    getStoreCatalog(),
    pairs(),
    prisma.product.findMany({ where: { id: { in: ids } }, select: { id: true, complementIds: true } }),
  ]);
  const manualOf = new Map(chosen.map((p) => [p.id, p.complementIds]));
  const manual = ids.flatMap((id) => manualOf.get(id) ?? []);
  const byId = new Map(catalog.map((p) => [p.id, p]));
  const picked = pickComplements({
    forIds: ids,
    manual,
    pairs: together,
    limit: options.limit ?? COMPLEMENT_LIMIT,
    candidates: catalog.map((p) => ({
      id: p.id,
      sold: p.sold,
      // quickAdd: solo lo que se agrega con un toque (sin opciones que
      // elegir). Sin quickAdd, lo elegido a mano sale aunque tenga opciones.
      available:
        !options.quickAdd && manual.includes(p.id) ? p.variants.some((v) => v.available > 0) : quickAddVariant(p) !== null,
    })),
  });
  return picked.map((id) => byId.get(id)!).filter(Boolean);
}
