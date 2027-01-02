import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { DEFAULT_BRANCH_ID } from "./constants";
import { deliveryDaysPhrase, formatTimeSlot, normalizeDeliveryDays, normalizeTimeSlots } from "./delivery-schedule-shared";
import { zoneLabel } from "@/lib/delivery-zones-shared";

// Zonas de envío a domicilio (Administración → Envíos). Cada zona es una
// variante del producto de sistema "Envío a domicilio" (lib/online-store.ts):
// su precio es el costo de la zona y es lo que la caja agrega a la venta.

type Db = Prisma.TransactionClient | typeof prisma;

export type DeliveryZoneAdmin = {
  id: string;
  name: string;
  area: string | null;
  fee: number;
  freeFrom: number | null;
  isActive: boolean;
  orderCount: number;
  // Días de reparto (0 = domingo); vacío = sin fecha de entrega.
  deliveryDays: number[];
  // A domicilio y/o en puntos de entrega, y horarios ("10:00-12:00").
  homeDelivery: boolean;
  deliveryPoints: string[];
  timeSlots: string[];
};

export type DeliveryAdminState = {
  enabled: boolean;
  // Para avisar que apagar el envío deja la tienda sin forma de entrega.
  storeOpen: boolean;
  pickupEnabled: boolean;
  // Entregas programadas: hora límite para entregar el mismo día.
  cutoff: string | null;
  zones: DeliveryZoneAdmin[];
};

// ¿La tienda puede ofrecer envío? Encendido y con al menos una zona activa.
export async function deliveryAvailable(db: Db): Promise<boolean> {
  const branch = await db.branch.findUnique({ where: { id: DEFAULT_BRANCH_ID }, select: { storeDeliveryEnabled: true } });
  if (!branch?.storeDeliveryEnabled) return false;
  return (await db.deliveryZone.count({ where: { branchId: DEFAULT_BRANCH_ID, isActive: true } })) > 0;
}

export async function getDeliveryAdminState(): Promise<DeliveryAdminState> {
  const [branch, zones] = await Promise.all([
    prisma.branch.findUnique({
      where: { id: DEFAULT_BRANCH_ID },
      select: {
        storeDeliveryEnabled: true,
        onlineStoreEnabled: true,
        storePickupEnabled: true,
        storeDeliveryCutoff: true,
      },
    }),
    prisma.deliveryZone.findMany({
      where: { branchId: DEFAULT_BRANCH_ID },
      orderBy: [{ isActive: "desc" }, { fee: "asc" }, { name: "asc" }],
      include: { _count: { select: { orders: true } } },
    }),
  ]);
  return {
    enabled: branch?.storeDeliveryEnabled ?? false,
    storeOpen: branch?.onlineStoreEnabled ?? false,
    pickupEnabled: branch?.storePickupEnabled ?? false,
    cutoff: branch?.storeDeliveryCutoff ?? null,
    zones: zones.map((z) => ({
      id: z.id,
      name: z.name,
      area: z.area,
      fee: z.fee.toNumber(),
      freeFrom: z.freeFrom?.toNumber() ?? null,
      isActive: z.isActive,
      orderCount: z._count.orders,
      deliveryDays: normalizeDeliveryDays(z.deliveryDays),
      homeDelivery: z.homeDelivery,
      deliveryPoints: z.deliveryPoints,
      timeSlots: normalizeTimeSlots(z.timeSlots),
    })),
  };
}

// Para la bitácora: lo que se ve en Envíos, campo por campo.
export async function deliverySnapshot(): Promise<Record<string, unknown>> {
  const state = await getDeliveryAdminState();
  return {
    "Envío a domicilio": state.enabled ? "Encendido" : "Apagado",
    "Entrega el mismo día hasta": state.cutoff ?? "No (desde el día siguiente)",
    ...Object.fromEntries(
      state.zones.map((z) => [
        zoneLabel(z.name),
        `$${z.fee}${z.freeFrom !== null ? ` (gratis desde $${z.freeFrom})` : ""} · ${z.isActive ? "activa" : "apagada"}${z.area ? ` · ${z.area}` : ""} · ${deliveryDaysPhrase(z.deliveryDays) ?? "sin días de reparto"}${z.timeSlots.length > 0 ? ` · ${z.timeSlots.map(formatTimeSlot).join(", ")}` : ""}${z.homeDelivery ? "" : " · sin domicilio"}${z.deliveryPoints.length > 0 ? ` · puntos: ${z.deliveryPoints.join("; ")}` : ""}`,
      ])
    ),
  };
}
