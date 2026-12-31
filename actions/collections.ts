"use server";

import { revalidatePath } from "next/cache";
import { moveToTrash } from "@/lib/trash";
import { snapshotRow } from "@/lib/trash-shared";
import { safeAction } from "@/lib/safe-action";
import { prisma } from "@/lib/prisma";
import { DEFAULT_BRANCH_ID } from "@/lib/constants";
import { requirePasswordSession, SessionExpiredError } from "@/lib/session";
import { requirePermission } from "@/lib/permissions";
import { zonedEndOfDay, zonedStartOfDay } from "@/lib/time";

// Colecciones de la tienda en línea (Configuración → Colecciones).

async function requireConfigActor() {
  const actor = await requirePasswordSession();
  if (!actor) {
    throw new SessionExpiredError("Necesitas iniciar sesión de Administración para hacer esto.", "/administracion/login?error=sesion");
  }
  await requirePermission(actor.id, DEFAULT_BRANCH_ID, "CONFIGURACION_SISTEMA_GESTIONAR");
  return actor;
}

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

export type SaveCollectionInput = {
  id?: string;
  name: string;
  slug: string;
  startsOn: string | null;
  endsOn: string | null;
  sortOrder: number;
  isActive: boolean;
  featured: boolean;
  // Cuadro en "¿Qué necesita hoy?" de la portada.
  showAsNeed: boolean;
  // Banner de la tienda cuando es la destacada (vacíos = textos por defecto).
  bannerTitle: string;
  bannerText: string;
  bannerCta: string;
  productIds: string[];
};

export const saveCollection = safeAction(async function saveCollection(input: SaveCollectionInput) {
  await requireConfigActor();
  const name = input.name.trim();
  if (!name || name.length > 60) throw new Error("El nombre es obligatorio (hasta 60 caracteres).");
  const slug = input.slug.trim().toLowerCase();
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) || slug.length > 60) {
    throw new Error("El identificador del link solo lleva letras sin acentos, números y guiones (ej. navidad-2026).");
  }
  for (const d of [input.startsOn, input.endsOn]) {
    if (d !== null && !DATE_KEY.test(d)) throw new Error("Revisa las fechas.");
  }
  if (input.startsOn && input.endsOn && input.startsOn > input.endsOn) {
    throw new Error("La fecha de fin debe ser igual o posterior a la de inicio.");
  }
  if (!Number.isInteger(input.sortOrder) || input.sortOrder < 0 || input.sortOrder > 999) {
    throw new Error("El orden debe ser un número entero de 0 a 999.");
  }
  const banner = (value: string, label: string, max: number) => {
    const text = value.replace(/\s+/g, " ").trim();
    if (text.length > max) throw new Error(`${label} del banner puede tener hasta ${max} caracteres.`);
    return text || null;
  };
  const bannerTitle = banner(input.bannerTitle, "El título", 60);
  const bannerText = banner(input.bannerText, "El texto", 120);
  const bannerCta = banner(input.bannerCta, "El botón", 30);
  const productIds = [...new Set(input.productIds)].slice(0, 200);
  const found = await prisma.product.count({ where: { id: { in: productIds } } });
  if (found !== productIds.length) throw new Error("Algún producto ya no existe. Recarga la página.");

  const taken = await prisma.collection.findUnique({ where: { slug }, select: { id: true } });
  if (taken && taken.id !== input.id) throw new Error("Ya hay otra colección con ese identificador.");

  const data = {
    name,
    slug,
    startsAt: input.startsOn ? zonedStartOfDay(input.startsOn) : null,
    endsAt: input.endsOn ? zonedEndOfDay(input.endsOn) : null,
    sortOrder: input.sortOrder,
    isActive: input.isActive,
    featured: input.featured,
    showAsNeed: input.showAsNeed,
    bannerTitle,
    bannerText,
    bannerCta,
  };
  await prisma.$transaction(async (tx) => {
    const collection = input.id
      ? await tx.collection.update({ where: { id: input.id }, data })
      : await tx.collection.create({ data });
    await tx.collectionProduct.deleteMany({ where: { collectionId: collection.id } });
    await tx.collectionProduct.createMany({
      data: productIds.map((productId, i) => ({ collectionId: collection.id, productId, sortOrder: i })),
    });
  });
  revalidatePath("/configuracion/colecciones");
  revalidatePath("/tienda", "layout");
});

export const deleteCollection = safeAction(async function deleteCollection(id: string) {
  const actor = await requireConfigActor();
  // Los productos se quedan; solo se borra la agrupación (a la papelera,
  // con la lista de productos para poder restaurarla igual).
  const collection = await prisma.collection.findUnique({ where: { id }, include: { products: true } });
  if (!collection) throw new Error("La colección ya no existe.");
  const { products, ...row } = collection;
  await prisma.$transaction(async (tx) => {
    await tx.collection.delete({ where: { id } });
    await moveToTrash(tx, {
      kind: "COLECCION",
      entityId: id,
      label: collection.name,
      detail: `${products.length} producto(s)`,
      data: { ...snapshotRow(row), products: products.map((p) => ({ productId: p.productId, sortOrder: p.sortOrder })) },
      actorId: actor.id,
    });
  });
  revalidatePath("/configuracion/colecciones");
  revalidatePath("/tienda", "layout");
});
