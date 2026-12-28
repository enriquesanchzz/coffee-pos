"use server";

import { revalidatePath } from "next/cache";
import { safeAction } from "@/lib/safe-action";
import { auditSettings } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import { DEFAULT_BRANCH_ID } from "@/lib/constants";
import { requirePasswordSession, SessionExpiredError } from "@/lib/session";
import { requirePermission } from "@/lib/permissions";
import { normalizeImageUrl } from "@/lib/validation";
import { zonedEndOfDay, zonedStartOfDay } from "@/lib/time";
import { getStoreDesignState } from "@/lib/store-banners";
import {
  BANNER_SECONDS_MAX,
  BANNER_SECONDS_MIN,
  BANNER_TITLE_MAX,
  BANNERS_MAX,
  normalizeBannerLink,
  validBannerSeconds,
} from "@/lib/store-banners-shared";

// Administración → Diseño de tienda (lib/store-banners.ts): carrusel
// encendido o apagado, segundos por banner y los banners.

async function requireConfigActor() {
  const actor = await requirePasswordSession();
  if (!actor) {
    throw new SessionExpiredError("Necesitas iniciar sesión de Administración para hacer esto.", "/administracion/login?error=sesion");
  }
  await requirePermission(actor.id, DEFAULT_BRANCH_ID, "CONFIGURACION_SISTEMA_GESTIONAR");
  return actor;
}

// Para la bitácora: lo que se ve en Diseño de tienda.
async function designSnapshot(): Promise<Record<string, unknown>> {
  const state = await getStoreDesignState();
  return {
    Carrusel: state.enabled ? "Encendido" : "Apagado",
    "Segundos por banner": state.seconds,
    ...Object.fromEntries(
      state.banners.map((b, i) => [
        `Banner ${i + 1}`,
        `${b.title} · ${b.isActive ? "activo" : "apagado"}${b.linkUrl ? ` · ${b.linkUrl}` : ""}${
          b.startsOn || b.endsOn ? ` · ${b.startsOn ?? "…"} a ${b.endsOn ?? "…"}` : ""
        }`,
      ])
    ),
  };
}

const audited = <A extends unknown[], R>(fn: (...args: A) => Promise<R>) => auditSettings("Diseño de tienda", fn, designSnapshot);

function done() {
  revalidatePath("/configuracion/diseno-tienda");
  revalidatePath("/tienda", "layout");
}

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

export const updateStoreDesign = safeAction(
  audited(async function updateStoreDesign(input: { enabled: boolean; seconds: number }) {
    await requireConfigActor();
    if (!validBannerSeconds(input.seconds)) {
      throw new Error(`Cada banner se ve de ${BANNER_SECONDS_MIN} a ${BANNER_SECONDS_MAX} segundos.`);
    }
    await prisma.branch.update({
      where: { id: DEFAULT_BRANCH_ID },
      data: { storeBannersEnabled: input.enabled, storeBannerSeconds: input.seconds },
    });
    done();
  })
);

export type SaveStoreBannerInput = {
  id?: string;
  imageUrl: string;
  title: string;
  linkUrl: string;
  startsOn: string | null;
  endsOn: string | null;
  isActive: boolean;
};

export const saveStoreBanner = safeAction(
  audited(async function saveStoreBanner(input: SaveStoreBannerInput) {
    await requireConfigActor();
    const imageUrl = normalizeImageUrl(input.imageUrl);
    if (!imageUrl) throw new Error("Sube la imagen del banner.");
    const title = input.title.replace(/\s+/g, " ").trim();
    if (!title) throw new Error("Escribe qué dice el banner (se lee en voz alta para quien no ve la imagen).");
    if (title.length > BANNER_TITLE_MAX) throw new Error(`El texto puede tener hasta ${BANNER_TITLE_MAX} caracteres.`);
    const linkUrl = normalizeBannerLink(input.linkUrl);
    for (const d of [input.startsOn, input.endsOn]) {
      if (d !== null && !DATE_KEY.test(d)) throw new Error("Revisa las fechas.");
    }
    if (input.startsOn && input.endsOn && input.startsOn > input.endsOn) {
      throw new Error("La fecha de fin debe ser igual o posterior a la de inicio.");
    }
    const data = {
      imageUrl,
      title,
      linkUrl,
      isActive: input.isActive,
      startsAt: input.startsOn ? zonedStartOfDay(input.startsOn) : null,
      endsAt: input.endsOn ? zonedEndOfDay(input.endsOn) : null,
    };
    if (input.id) {
      const found = await prisma.storeBanner.findUnique({ where: { id: input.id }, select: { id: true } });
      if (!found) throw new Error("El banner ya no existe.");
      await prisma.storeBanner.update({ where: { id: input.id }, data });
    } else {
      const count = await prisma.storeBanner.count();
      if (count >= BANNERS_MAX) throw new Error(`Puedes tener hasta ${BANNERS_MAX} banners; borra o reutiliza uno.`);
      const last = await prisma.storeBanner.findFirst({ orderBy: { sortOrder: "desc" }, select: { sortOrder: true } });
      await prisma.storeBanner.create({ data: { ...data, sortOrder: (last?.sortOrder ?? -1) + 1 } });
    }
    done();
  })
);

// Sube o baja un lugar en el carrusel.
export const moveStoreBanner = safeAction(
  audited(async function moveStoreBanner(input: { id: string; direction: "up" | "down" }) {
    await requireConfigActor();
    await prisma.$transaction(async (tx) => {
      const banners = await tx.storeBanner.findMany({ orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }], select: { id: true } });
      const from = banners.findIndex((b) => b.id === input.id);
      if (from < 0) throw new Error("El banner ya no existe.");
      const to = input.direction === "up" ? from - 1 : from + 1;
      if (to < 0 || to >= banners.length) return;
      const order = banners.map((b) => b.id);
      [order[from], order[to]] = [order[to], order[from]];
      for (const [i, id] of order.entries()) await tx.storeBanner.update({ where: { id }, data: { sortOrder: i } });
    });
    done();
  })
);

export const deleteStoreBanner = safeAction(
  audited(async function deleteStoreBanner(input: { id: string }) {
    await requireConfigActor();
    await prisma.storeBanner.deleteMany({ where: { id: input.id } });
    done();
  })
);
