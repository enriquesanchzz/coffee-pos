import "server-only";
import { prisma } from "./prisma";
import { ORDER_INCLUDE, OPEN_ORDER_STATUSES, toOrderView, type OnlineOrderView } from "./online-store";

export type RouteStop = OnlineOrderView;
export type RouteGroup = { zone: string; stops: RouteStop[]; toCollect: number };

// Hoja de ruta de un día (entregas programadas): pedidos con envío abiertos
// para esa fecha, agrupados por zona. En la hoja de hoy también salen los que
// se quedaron de días anteriores y los que no tienen fecha (zonas sin días
// de reparto), para que no se olviden.
export async function getRouteSheet(date: string, today: string) {
  const base = { kind: "PEDIDO" as const, fulfillment: "ENVIO" as const, status: { in: [...OPEN_ORDER_STATUSES] } };
  const [scheduled, overdue, undated] = await Promise.all([
    prisma.onlineOrder.findMany({ where: { ...base, deliveryDate: date }, include: ORDER_INCLUDE, orderBy: { createdAt: "asc" } }),
    date === today
      ? prisma.onlineOrder.findMany({ where: { ...base, deliveryDate: { lt: today } }, include: ORDER_INCLUDE, orderBy: { deliveryDate: "asc" } })
      : Promise.resolve([]),
    date === today
      ? prisma.onlineOrder.findMany({ where: { ...base, deliveryDate: null }, include: ORDER_INCLUDE, orderBy: { createdAt: "asc" } })
      : Promise.resolve([]),
  ]);
  return {
    groups: groupByZone(scheduled.map(toOrderView)),
    overdue: overdue.map(toOrderView),
    undated: undated.map(toOrderView),
  };
}

// Por zona y, dentro, por horario; los que no tienen, al final.
export function groupByZone(list: RouteStop[]): RouteGroup[] {
  const stops = [...list].sort((a, b) => (a.deliveryTime ?? "~").localeCompare(b.deliveryTime ?? "~", "en"));
  const map = new Map<string, RouteStop[]>();
  for (const stop of stops) {
    const zone = stop.deliveryZoneName ?? "Sin zona";
    map.set(zone, [...(map.get(zone) ?? []), stop]);
  }
  return [...map.entries()]
    .sort(([a], [b]) => a.localeCompare(b, "es"))
    .map(([zone, list]) => ({ zone, stops: list, toCollect: list.reduce((sum, s) => sum + s.due, 0) }));
}
