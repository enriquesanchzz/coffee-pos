import "server-only";
import type { StoreEventType } from "@prisma/client";
import { prisma } from "./prisma";
import { zonedDateKey, zonedStartOfDay } from "./time";
import { publicSiteOrigin } from "./public-site";
import {
  buildFunnel,
  classifySource,
  isBotUserAgent,
  normalizeQuery,
  rate,
  STORE_EVENT_KEEP_DAYS,
  STORE_EVENT_TYPES,
} from "./store-analytics-shared";
import { sqlUtc } from "@/lib/sql-time";

// Analítica propia de la tienda en línea: visitas, de dónde llegan, embudo
// por producto (vista → carrito → pedido) y búsquedas sin resultado.
// - Anónima: sin IP, sin nombre ni teléfono. El navegador guarda un número
//   al azar por visitante (localStorage) y otro por visita (sessionStorage).
// - Solo cuenta lo que entra por la puerta pública (internet): lo que se
//   abre en la red del café no infla los números.
// - Los pedidos del embudo salen de los pedidos reales (online_orders).

const ID_RE = /^[A-Za-z0-9_-]{8,40}$/;
const DAY = 24 * 60 * 60 * 1000;

// Tope por conexión: 240 eventos por minuto (una pestaña normal manda pocos).
const WINDOW_MS = 60_000;
const MAX_PER_IP = 240;
const perIp = new Map<string, number[]>();
function allow(ip: string) {
  const now = Date.now();
  const mine = (perIp.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  if (mine.length >= MAX_PER_IP) return false;
  mine.push(now);
  perIp.set(ip, mine);
  if (perIp.size > 5000) perIp.clear();
  return true;
}

function str(v: unknown, max: number) {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}

// Guarda un evento del navegador. Lo inválido o repetido se ignora sin
// error: la analítica nunca debe romper la tienda.
export async function recordStoreEvent(body: Record<string, unknown>, meta: { ip: string; userAgent: string | null }) {
  if (isBotUserAgent(meta.userAgent) || !allow(meta.ip)) return false;
  const type = str(body.type, 20) as StoreEventType;
  const visitorId = str(body.visitorId, 40);
  const sessionId = str(body.sessionId, 40);
  if (!(STORE_EVENT_TYPES as readonly string[]).includes(type) || !ID_RE.test(visitorId) || !ID_RE.test(sessionId)) return false;
  const path = str(body.path, 200).split("?")[0] || null;
  const base = { type, visitorId, sessionId, path };

  switch (type) {
    case "VISITA": {
      // Una por visita (sessionId).
      if (await prisma.storeEvent.findFirst({ where: { sessionId, type }, select: { id: true } })) return false;
      const ownHost = (() => {
        try {
          return new URL(publicSiteOrigin() ?? "").hostname;
        } catch {
          return null;
        }
      })();
      const source = classifySource({ referrer: str(body.referrer, 500), utmSource: str(body.utmSource, 40), ownHost });
      await prisma.storeEvent.create({ data: { ...base, source } });
      return true;
    }
    case "VISTA_PRODUCTO":
    case "AGREGAR_CARRITO": {
      let productId = str(body.productId, 40);
      const variantId = str(body.variantId, 40);
      if (!productId && ID_RE.test(variantId)) {
        productId = (await prisma.productVariant.findUnique({ where: { id: variantId }, select: { productId: true } }))?.productId ?? "";
      }
      if (!ID_RE.test(productId)) return false;
      // Una vez por producto en cada visita: el embudo cuenta visitas, no clics.
      if (await prisma.storeEvent.findFirst({ where: { sessionId, type, productId }, select: { id: true } })) return false;
      if (!(await prisma.product.findUnique({ where: { id: productId }, select: { id: true } }))) return false;
      await prisma.storeEvent.create({ data: { ...base, productId } });
      return true;
    }
    case "BUSQUEDA": {
      const query = normalizeQuery(str(body.query, 120));
      const results = Number(body.results);
      if (query.length < 2 || !Number.isInteger(results) || results < 0 || results > 100_000) return false;
      if (await prisma.storeEvent.findFirst({ where: { sessionId, type, query }, select: { id: true } })) return false;
      await prisma.storeEvent.create({ data: { ...base, query, results } });
      return true;
    }
    case "PEDIDO": {
      const token = str(body.orderToken, 40);
      if (!ID_RE.test(token)) return false;
      const order = await prisma.onlineOrder.findUnique({ where: { publicToken: token }, select: { id: true, createdAt: true } });
      // Solo un pedido recién hecho (no se puede "reclamar" uno viejo).
      if (!order || Date.now() - order.createdAt.getTime() > 30 * 60_000) return false;
      if (await prisma.storeEvent.findFirst({ where: { type, orderId: order.id }, select: { id: true } })) return false;
      await prisma.storeEvent.create({ data: { ...base, orderId: order.id } });
      return true;
    }
  }
  return false;
}

export async function pruneStoreEvents(now = new Date()) {
  const { count } = await prisma.storeEvent.deleteMany({ where: { createdAt: { lt: new Date(now.getTime() - STORE_EVENT_KEEP_DAYS * DAY) } } });
  return count;
}

export type StoreAnalytics = Awaited<ReturnType<typeof getStoreAnalytics>>;

export async function getStoreAnalytics(days: number, now = new Date()) {
  const since = zonedStartOfDay(zonedDateKey(new Date(now.getTime() - (days - 1) * DAY)));
  const inRange = { gte: since, lte: now };

  const [visits, visitorRows, orderSessions, orders, sources, views, carts, ordered, searches, perDay] = await Promise.all([
    prisma.storeEvent.count({ where: { type: "VISITA", createdAt: inRange } }),
    prisma.storeEvent.groupBy({ by: ["visitorId"], where: { type: "VISITA", createdAt: inRange } }),
    prisma.storeEvent.count({ where: { type: "PEDIDO", createdAt: inRange } }),
    prisma.onlineOrder.count({ where: { kind: "PEDIDO", status: { notIn: ["CANCELADO", "POR_PAGAR"] }, createdAt: inRange } }),
    // Visitas y pedidos por fuente (el pedido cuenta para la fuente de su visita).
    prisma.$queryRaw<{ source: string; visits: bigint; orders: bigint }[]>`
      SELECT v.source AS source, count(*) AS visits, count(p.id) AS orders
      FROM store_events v
      LEFT JOIN store_events p ON p."sessionId" = v."sessionId" AND p.type = 'PEDIDO'
      WHERE v.type = 'VISITA' AND v."createdAt" >= ${sqlUtc(since)} AND v."createdAt" <= ${sqlUtc(now)}
      GROUP BY v.source
      ORDER BY visits DESC, source
      LIMIT 20`,
    prisma.storeEvent.groupBy({
      by: ["productId"],
      where: { type: "VISTA_PRODUCTO", createdAt: inRange, productId: { not: null } },
      _count: { _all: true },
      orderBy: { _count: { productId: "desc" } },
      take: 200,
    }),
    prisma.storeEvent.groupBy({
      by: ["productId"],
      where: { type: "AGREGAR_CARRITO", createdAt: inRange, productId: { not: null } },
      _count: { _all: true },
    }),
    // Pedidos reales por producto (un pedido cuenta una vez por producto).
    prisma.$queryRaw<{ productId: string; orders: bigint }[]>`
      SELECT pv."productId" AS "productId", count(DISTINCT o.id) AS orders
      FROM online_order_items oi
      JOIN online_orders o ON o.id = oi."orderId"
      JOIN product_variants pv ON pv.id = oi."productVariantId"
      WHERE o.kind = 'PEDIDO' AND o.status <> 'CANCELADO' AND o."createdAt" >= ${sqlUtc(since)} AND o."createdAt" <= ${sqlUtc(now)}
      GROUP BY pv."productId"`,
    prisma.$queryRaw<{ query: string; searches: bigint; empty: bigint; last: Date }[]>`
      SELECT query, count(*) AS searches, count(*) FILTER (WHERE results = 0) AS empty, max("createdAt") AS last
      FROM store_events
      WHERE type = 'BUSQUEDA' AND "createdAt" >= ${sqlUtc(since)} AND "createdAt" <= ${sqlUtc(now)} AND query IS NOT NULL
      GROUP BY query
      ORDER BY searches DESC, query
      LIMIT 200`,
    prisma.storeEvent.findMany({ where: { type: "VISITA", createdAt: inRange }, select: { createdAt: true } }),
  ]);

  const cartsById = new Map(carts.map((c) => [c.productId!, c._count._all]));
  const ordersById = new Map(ordered.map((o) => [o.productId, Number(o.orders)]));
  const productIds = [...new Set([...views.map((v) => v.productId!), ...cartsById.keys(), ...ordersById.keys()])];
  const names = new Map(
    (await prisma.product.findMany({ where: { id: { in: productIds } }, select: { id: true, name: true } })).map((p) => [p.id, p.name])
  );
  const viewsById = new Map(views.map((v) => [v.productId!, v._count._all]));
  const funnel = buildFunnel(
    productIds
      .filter((id) => names.has(id))
      .map((id) => ({
        productId: id,
        name: names.get(id)!,
        views: viewsById.get(id) ?? 0,
        carts: cartsById.get(id) ?? 0,
        orders: ordersById.get(id) ?? 0,
      }))
  ).slice(0, 50);

  const byDay = new Map<string, number>();
  for (const e of perDay) byDay.set(zonedDateKey(e.createdAt), (byDay.get(zonedDateKey(e.createdAt)) ?? 0) + 1);
  const dailyVisits: { date: string; visits: number }[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const key = zonedDateKey(new Date(now.getTime() - i * DAY));
    dailyVisits.push({ date: key, visits: byDay.get(key) ?? 0 });
  }

  const searchRows = searches.map((s) => ({ query: s.query, searches: Number(s.searches), empty: Number(s.empty), last: s.last }));
  return {
    days,
    visits,
    visitors: visitorRows.length,
    orders,
    orderSessions,
    conversion: rate(orderSessions, visits),
    dailyVisits,
    sources: sources.map((s) => ({
      source: s.source ?? "Directo",
      visits: Number(s.visits),
      orders: Number(s.orders),
      conversion: rate(Number(s.orders), Number(s.visits)),
    })),
    funnel,
    // Sin resultado: lo que la última vez no encontró nada (falta en el catálogo o se escribe distinto).
    emptySearches: searchRows.filter((s) => s.empty > 0).sort((a, b) => b.empty - a.empty || b.searches - a.searches).slice(0, 30),
    topSearches: searchRows.slice(0, 20),
  };
}

