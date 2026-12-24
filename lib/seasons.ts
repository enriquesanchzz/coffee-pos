import "server-only";
import { prisma } from "./prisma";
import { DEFAULT_STOCK_LOCATION_ID } from "./constants";
import { addDaysToKey, zonedDateKey, zonedEndOfDay, zonedStartOfDay } from "./time";
import { changePercent, previousOccurrence, seasonStatus, type SeasonStatus } from "./seasons-shared";

type Window = { startKey: string; endKey: string };

async function salesIn(win: Window) {
  const where = {
    status: "COMPLETADA" as const,
    createdAt: { gte: zonedStartOfDay(win.startKey), lte: zonedEndOfDay(win.endKey) },
  };
  const agg = await prisma.sale.aggregate({ where, _sum: { total: true }, _count: true });
  return { revenue: agg._sum.total?.toNumber() ?? 0, sales: agg._count };
}

// Lo más vendido en esa ventana, con su existencia de hoy (Pet Shop de
// reventa) para saber qué surtir.
async function topProducts(win: Window, limit = 8) {
  const rows = await prisma.saleItem.groupBy({
    by: ["productVariantId"],
    where: {
      productVariantId: { not: null },
      sale: { status: "COMPLETADA", createdAt: { gte: zonedStartOfDay(win.startKey), lte: zonedEndOfDay(win.endKey) } },
    },
    _sum: { quantity: true, lineTotal: true },
    orderBy: { _sum: { quantity: "desc" } },
    take: limit,
  });
  const ids = rows.map((r) => r.productVariantId!).filter(Boolean);
  const variants = await prisma.productVariant.findMany({
    where: { id: { in: ids } },
    select: { id: true, name: true, stockItemId: true, isActive: true, product: { select: { name: true, isActive: true } } },
  });
  const stockIds = variants.map((v) => v.stockItemId).filter((id): id is string => !!id);
  const stocks = await prisma.inventoryStock.findMany({
    where: { ingredientId: { in: stockIds }, stockLocationId: DEFAULT_STOCK_LOCATION_ID },
    select: { ingredientId: true, quantity: true },
  });
  const onHand = new Map(stocks.map((s) => [s.ingredientId, Math.floor(s.quantity.toNumber())]));
  const byId = new Map(variants.map((v) => [v.id, v]));
  return rows.flatMap((r) => {
    const v = byId.get(r.productVariantId!);
    if (!v) return [];
    const single = /^[úu]nic[oa]$/i.test(v.name.trim()) || !v.name.trim();
    return [
      {
        variantId: v.id,
        label: single ? v.product.name : `${v.product.name} · ${v.name}`,
        quantity: r._sum.quantity ?? 0,
        revenue: r._sum.lineTotal?.toNumber() ?? 0,
        stock: v.stockItemId ? onHand.get(v.stockItemId) ?? 0 : null,
        active: v.isActive && v.product.isActive,
      },
    ];
  });
}

export type SeasonView = {
  id: string;
  name: string;
  startMonth: number;
  startDay: number;
  endMonth: number;
  endDay: number;
  leadDays: number;
  notes: string | null;
  isActive: boolean;
  status: SeasonStatus;
  startKey: string;
  endKey: string;
  daysUntil: number;
  daysLeft: number;
  lastYear: { startKey: string; endKey: string; revenue: number; sales: number };
  // En curso: lo de este año hasta hoy contra los mismos días del año pasado.
  soFar: { revenue: number; lastYearRevenue: number; change: number | null } | null;
  top: Awaited<ReturnType<typeof topProducts>>;
};

const STATUS_ORDER: Record<SeasonStatus, number> = { EN_CURSO: 0, PROXIMA: 1, MAS_ADELANTE: 2 };

export async function listSeasons(options: { withDetail?: boolean; todayKey?: string } = {}): Promise<SeasonView[]> {
  const today = options.todayKey ?? zonedDateKey(new Date());
  const seasons = await prisma.season.findMany({ orderBy: [{ startMonth: "asc" }, { startDay: "asc" }] });
  const views = await Promise.all(
    seasons.map(async (s) => {
      const st = seasonStatus(s, today);
      const prev = previousOccurrence(st, s);
      const detail = options.withDetail || st.status !== "MAS_ADELANTE";
      const [lastYear, top] = await Promise.all([
        detail ? salesIn(prev) : Promise.resolve({ revenue: 0, sales: 0 }),
        detail && s.isActive && st.status !== "MAS_ADELANTE" ? topProducts(prev) : Promise.resolve([]),
      ]);
      let soFar: SeasonView["soFar"] = null;
      if (st.status === "EN_CURSO" && s.isActive) {
        const elapsed = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${st.startKey}T00:00:00Z`)) / 86_400_000);
        const [now, before] = await Promise.all([
          salesIn({ startKey: st.startKey, endKey: today }),
          salesIn({ startKey: prev.startKey, endKey: addDaysToKey(prev.startKey, elapsed) }),
        ]);
        soFar = { revenue: now.revenue, lastYearRevenue: before.revenue, change: changePercent(now.revenue, before.revenue) };
      }
      return {
        id: s.id,
        name: s.name,
        startMonth: s.startMonth,
        startDay: s.startDay,
        endMonth: s.endMonth,
        endDay: s.endDay,
        leadDays: s.leadDays,
        notes: s.notes,
        isActive: s.isActive,
        ...st,
        lastYear: { ...prev, ...lastYear },
        soFar,
        top,
      };
    })
  );
  return views.sort(
    (a, b) =>
      Number(b.isActive) - Number(a.isActive) ||
      STATUS_ORDER[a.status] - STATUS_ORDER[b.status] ||
      a.startKey.localeCompare(b.startKey)
  );
}

// Para el Resumen de Administración: las activas en curso o por empezar.
export async function upcomingSeasons(todayKey?: string) {
  const today = todayKey ?? zonedDateKey(new Date());
  const seasons = await prisma.season.findMany({ where: { isActive: true } });
  return seasons
    .map((s) => ({ id: s.id, name: s.name, ...seasonStatus(s, today) }))
    .filter((s) => s.status !== "MAS_ADELANTE")
    .sort((a, b) => a.startKey.localeCompare(b.startKey));
}
