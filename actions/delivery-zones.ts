"use server";

import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { safeAction } from "@/lib/safe-action";
import { auditSettings } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import { DEFAULT_BRANCH_ID } from "@/lib/constants";
import { requirePasswordSession, SessionExpiredError } from "@/lib/session";
import { requirePermission } from "@/lib/permissions";
import { deliveryAvailable, deliverySnapshot } from "@/lib/delivery-zones";
import { DELIVERY_PRODUCT_ID, ensureDeliveryProduct } from "@/lib/online-store";
import { FREE_FROM_MAX, ZONE_AREA_MAX, ZONE_FEE_MAX, ZONE_NAME_MAX } from "@/lib/delivery-zones-shared";
import {
  DELIVERY_POINT_MAX,
  DELIVERY_POINTS_MAX,
  isTimeSlot,
  isValidCutoff,
  normalizeDeliveryDays,
  normalizeTimeSlots,
  TIME_SLOTS_MAX,
} from "@/lib/delivery-schedule-shared";

// Administración → Envíos (lib/delivery-zones.ts): envío a domicilio
// encendido o apagado y las zonas con su costo y su envío gratis.

async function requireConfigActor() {
  const actor = await requirePasswordSession();
  if (!actor) {
    throw new SessionExpiredError("Necesitas iniciar sesión de Administración para hacer esto.", "/administracion/login?error=sesion");
  }
  await requirePermission(actor.id, DEFAULT_BRANCH_ID, "CONFIGURACION_SISTEMA_GESTIONAR");
  return actor;
}

function money(value: number, label: string, max: number) {
  if (!Number.isFinite(value) || value < 0 || value > max) {
    throw new Error(`${label} debe estar entre $0 y $${max.toLocaleString("es-MX")}.`);
  }
  return Math.round(value * 100) / 100;
}

// La tienda abierta sin recoger en tienda necesita el envío: no se deja
// apagarlo ni apagar su última zona (se revierte toda la operación).
async function assertStoreCanDeliver(tx: Prisma.TransactionClient) {
  const branch = await tx.branch.findUnique({
    where: { id: DEFAULT_BRANCH_ID },
    select: { onlineStoreEnabled: true, storePickupEnabled: true },
  });
  if (branch?.onlineStoreEnabled && !branch.storePickupEnabled && !(await deliveryAvailable(tx))) {
    throw new Error(
      "La tienda en línea está abierta y el envío es su única forma de entrega: deja al menos una zona activa, o cierra la tienda en Sitio web."
    );
  }
}

function done() {
  revalidatePath("/", "layout");
}

const audited = <A extends unknown[], R>(fn: (...args: A) => Promise<R>) => auditSettings("Envíos", fn, deliverySnapshot);

export const updateDeliverySettings = safeAction(
  audited(async function updateDeliverySettings(input: { enabled: boolean; cutoff?: string | null }) {
    await requireConfigActor();
    const cutoff = typeof input.cutoff === "string" && input.cutoff.trim() ? input.cutoff.trim() : null;
    if (cutoff !== null && !isValidCutoff(cutoff)) throw new Error("La hora límite debe ser como 12:00.");
    await prisma.$transaction(async (tx) => {
      await tx.branch.update({
        where: { id: DEFAULT_BRANCH_ID },
        data: {
          storeDeliveryEnabled: input.enabled,
          ...(input.cutoff !== undefined ? { storeDeliveryCutoff: cutoff } : {}),
        },
      });
      await assertStoreCanDeliver(tx);
    });
    done();
  })
);

export type SaveZoneInput = {
  id?: string;
  name: string;
  area: string;
  fee: number;
  // Envío gratis desde este subtotal; null = sin envío gratis en la zona.
  freeFrom?: number | null;
  deliveryDays?: number[];
  // Sin mandarlos: a domicilio, sin puntos y sin horarios.
  homeDelivery?: boolean;
  deliveryPoints?: string[];
  timeSlots?: string[];
};

export const saveDeliveryZone = safeAction(
  audited(async function saveDeliveryZone(input: SaveZoneInput) {
    await requireConfigActor();
    const name = input.name.replace(/\s+/g, " ").trim();
    if (!name) throw new Error("Ponle nombre a la zona.");
    if (name.length > ZONE_NAME_MAX) throw new Error(`El nombre de la zona puede tener hasta ${ZONE_NAME_MAX} caracteres.`);
    const area = input.area.replace(/\s+/g, " ").trim();
    if (area.length > ZONE_AREA_MAX) throw new Error(`Las colonias pueden tener hasta ${ZONE_AREA_MAX} caracteres.`);
    const fee = money(input.fee, "El costo de envío", ZONE_FEE_MAX);
    const deliveryDays = normalizeDeliveryDays(input.deliveryDays ?? []);
    const freeFrom = input.freeFrom == null ? null : money(input.freeFrom, "El envío gratis desde", FREE_FROM_MAX);
    if (freeFrom === 0) throw new Error("El envío gratis desde debe ser mayor a $0; déjalo vacío para no tenerlo.");
    const homeDelivery = input.homeDelivery !== false;
    const deliveryPoints = [...new Set((input.deliveryPoints ?? []).map((p) => p.replace(/\s+/g, " ").trim()).filter(Boolean))];
    if (deliveryPoints.length > DELIVERY_POINTS_MAX) throw new Error(`Puedes poner hasta ${DELIVERY_POINTS_MAX} puntos de entrega.`);
    if (deliveryPoints.some((p) => p.length > DELIVERY_POINT_MAX)) {
      throw new Error(`Cada punto de entrega puede tener hasta ${DELIVERY_POINT_MAX} caracteres.`);
    }
    if (!homeDelivery && deliveryPoints.length === 0) {
      throw new Error("Elige cómo se entrega: a domicilio, o agrega al menos un punto de entrega.");
    }
    if ((input.timeSlots ?? []).some((s) => !isTimeSlot(s))) throw new Error("Revisa los horarios: la hora final debe ser después de la inicial.");
    const timeSlots = normalizeTimeSlots(input.timeSlots);
    if (timeSlots.length > TIME_SLOTS_MAX) throw new Error(`Puedes poner hasta ${TIME_SLOTS_MAX} horarios.`);
    if (timeSlots.length > 0 && deliveryDays.length === 0) throw new Error("Para ofrecer horarios, elige también los días de reparto.");
    const delivery = { deliveryDays, homeDelivery, deliveryPoints, timeSlots };

    await prisma.$transaction(async (tx) => {
      const duplicate = await tx.deliveryZone.findFirst({
        where: { branchId: DEFAULT_BRANCH_ID, name: { equals: name, mode: "insensitive" }, NOT: input.id ? { id: input.id } : undefined },
        select: { id: true },
      });
      if (duplicate) throw new Error(`Ya hay una zona "${name}".`);
      if (input.id) {
        const zone = await tx.deliveryZone.findUnique({ where: { id: input.id } });
        if (!zone || zone.branchId !== DEFAULT_BRANCH_ID) throw new Error("No se encontró la zona.");
        await tx.deliveryZone.update({ where: { id: zone.id }, data: { name, area: area || null, fee, freeFrom, ...delivery } });
        await tx.productVariant.update({ where: { id: zone.variantId }, data: { name, price: fee } });
      } else {
        await ensureDeliveryProduct(tx);
        const variant = await tx.productVariant.create({ data: { productId: DELIVERY_PRODUCT_ID, name, price: fee } });
        await tx.deliveryZone.create({
          data: { branchId: DEFAULT_BRANCH_ID, name, area: area || null, fee, freeFrom, ...delivery, variantId: variant.id },
        });
      }
    });
    done();
  })
);

export const setDeliveryZoneActive = safeAction(
  audited(async function setDeliveryZoneActive(input: { id: string; isActive: boolean }) {
    await requireConfigActor();
    await prisma.$transaction(async (tx) => {
      const zone = await tx.deliveryZone.findUnique({ where: { id: input.id } });
      if (!zone || zone.branchId !== DEFAULT_BRANCH_ID) throw new Error("No se encontró la zona.");
      await tx.deliveryZone.update({ where: { id: zone.id }, data: { isActive: input.isActive } });
      await tx.productVariant.update({ where: { id: zone.variantId }, data: { isActive: input.isActive } });
      if (input.isActive) await ensureDeliveryProduct(tx);
      else await assertStoreCanDeliver(tx);
    });
    done();
  })
);

// Solo una zona que nunca se usó (sin pedidos ni ventas); las demás se apagan.
export const deleteDeliveryZone = safeAction(
  audited(async function deleteDeliveryZone(input: { id: string }) {
    await requireConfigActor();
    await prisma.$transaction(async (tx) => {
      const zone = await tx.deliveryZone.findUnique({
        where: { id: input.id },
        include: { _count: { select: { orders: true } }, variant: { include: { _count: { select: { saleItems: true } } } } },
      });
      if (!zone || zone.branchId !== DEFAULT_BRANCH_ID) throw new Error("No se encontró la zona.");
      if (zone._count.orders > 0 || zone.variant._count.saleItems > 0) {
        throw new Error("Esa zona ya se usó en pedidos o ventas: apágala en lugar de borrarla.");
      }
      await tx.deliveryZone.delete({ where: { id: zone.id } });
      // La variante se queda apagada (puede estar en una cuenta abierta).
      await tx.productVariant.update({ where: { id: zone.variantId }, data: { isActive: false } });
      await assertStoreCanDeliver(tx);
    });
    done();
  })
);
