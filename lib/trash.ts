import "server-only";
import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { hardDeleteProduct, isForeignKeyError } from "./product-delete";
import { isTrashKind, trashExpiry, TRASH_KINDS, type TrashKind } from "./trash-shared";

type Tx = Prisma.TransactionClient;

// Papelera: lo que se borra se guarda 30 días (TRASH_DAYS) para poder
// recuperarlo desde Administración → Papelera.
//   - Gastos, temporadas, colecciones, insumos y mascotas se borran de la
//     tabla y su copia queda en TrashItem.data; al restaurar se vuelven a
//     crear con el mismo id.
//   - Un producto no se borra mientras está en la papelera: queda oculto
//     (Product.deletedAt, inactivo y fuera de la tienda). Al vencer se borra
//     de verdad (lib/product-delete.ts).
// Lo vencido se limpia al abrir la papelera o al mandar algo nuevo.

export async function moveToTrash(
  tx: Tx,
  input: { kind: TrashKind; entityId: string; label: string; detail?: string | null; data: Prisma.InputJsonValue; actorId?: string | null }
) {
  const deletedAt = new Date();
  await tx.trashItem.create({
    data: {
      kind: input.kind,
      entityId: input.entityId,
      label: input.label.slice(0, 200),
      detail: input.detail?.slice(0, 300) ?? null,
      data: input.data,
      deletedById: input.actorId ?? null,
      deletedAt,
      expiresAt: trashExpiry(deletedAt),
    },
  });
}

export type TrashListItem = {
  id: string;
  kind: TrashKind;
  kindLabel: string;
  label: string;
  detail: string | null;
  deletedBy: string | null;
  deletedAt: string;
  expiresAt: string;
};

export async function listTrash(): Promise<TrashListItem[]> {
  await purgeExpiredTrash();
  const items = await prisma.trashItem.findMany({
    orderBy: { deletedAt: "desc" },
    include: { deletedBy: { select: { name: true } } },
  });
  return items.flatMap((item) =>
    isTrashKind(item.kind)
      ? [
          {
            id: item.id,
            kind: item.kind,
            kindLabel: TRASH_KINDS[item.kind],
            label: item.label,
            detail: item.detail,
            deletedBy: item.deletedBy?.name ?? null,
            deletedAt: item.deletedAt.toISOString(),
            expiresAt: item.expiresAt.toISOString(),
          },
        ]
      : []
  );
}

export async function countTrash() {
  return prisma.trashItem.count({ where: { expiresAt: { gt: new Date() } } });
}

type Row = Record<string, unknown>;
const obj = (v: Prisma.JsonValue) => (v && typeof v === "object" && !Array.isArray(v) ? (v as Row) : {});

function alreadyExists(err: unknown) {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";
}

// Vuelve a crear lo borrado. Regresa a dónde ir para verlo.
export async function restoreTrashItem(id: string): Promise<{ kind: TrashKind; label: string; href: string }> {
  return prisma.$transaction(async (tx) => {
    const item = await tx.trashItem.findUnique({ where: { id } });
    if (!item || !isTrashKind(item.kind)) throw new Error("Eso ya no está en la papelera.");
    const data = obj(item.data);
    let href = "/administracion";
    try {
      switch (item.kind) {
        case "PRODUCTO": {
          const { count } = await tx.product.updateMany({
            where: { id: item.entityId, deletedAt: { not: null } },
            data: { deletedAt: null, isActive: data.isActive !== false, showOnline: data.showOnline === true },
          });
          if (count === 0) throw new Error("El producto ya no existe.");
          href = "/productos";
          break;
        }
        case "GASTO": {
          // El retiro de caja de donde salió se conserva; si ya se ligó a
          // otro gasto (o no existe), el gasto vuelve sin liga.
          const movementId = typeof data.cashMovementId === "string" ? data.cashMovementId : null;
          const movementFree =
            movementId &&
            (await tx.cashMovement.findUnique({ where: { id: movementId }, select: { id: true } })) &&
            !(await tx.expense.findUnique({ where: { cashMovementId: movementId }, select: { id: true } }));
          await tx.expense.create({ data: { ...(data as Prisma.ExpenseUncheckedCreateInput), cashMovementId: movementFree ? movementId : null } });
          href = "/compras/gastos";
          break;
        }
        case "TEMPORADA":
          await tx.season.create({ data: data as Prisma.SeasonUncheckedCreateInput });
          href = "/promociones/temporadas";
          break;
        case "COLECCION": {
          const { products, ...collection } = data as Row & { products?: { productId: string; sortOrder: number }[] };
          await tx.collection.create({ data: collection as Prisma.CollectionUncheckedCreateInput });
          const ids = (products ?? []).map((p) => p.productId);
          const existing = new Set((await tx.product.findMany({ where: { id: { in: ids } }, select: { id: true } })).map((p) => p.id));
          await tx.collectionProduct.createMany({
            data: (products ?? []).filter((p) => existing.has(p.productId)).map((p) => ({ collectionId: item.entityId, productId: p.productId, sortOrder: p.sortOrder })),
            skipDuplicates: true,
          });
          href = "/configuracion/colecciones";
          break;
        }
        case "INSUMO": {
          const categoryId = String(data.categoryId ?? "");
          if (!(await tx.ingredientCategory.findUnique({ where: { id: categoryId }, select: { id: true } }))) {
            throw new Error("La categoría de ese insumo ya no existe: créala de nuevo antes de restaurarlo.");
          }
          await tx.ingredient.create({ data: data as Prisma.IngredientUncheckedCreateInput });
          href = "/inventario";
          break;
        }
        case "MASCOTA": {
          // Si el dueño se fusionó con otro cliente, la mascota vuelve con él.
          let ownerId = String(data.customerId ?? "");
          for (let i = 0; i < 5; i++) {
            const owner = await tx.customer.findUnique({ where: { id: ownerId }, select: { mergedIntoId: true } });
            if (!owner) throw new Error("El dueño de esa mascota ya no existe.");
            if (!owner.mergedIntoId) break;
            ownerId = owner.mergedIntoId;
          }
          await tx.pet.create({ data: { ...(data as Prisma.PetUncheckedCreateInput), customerId: ownerId } });
          href = `/clientes/${ownerId}`;
          break;
        }
      }
    } catch (err) {
      if (alreadyExists(err)) throw new Error(`Ya existe otro registro igual (${item.label}): cámbiale el nombre antes de restaurar este.`);
      throw err;
    }
    await tx.trashItem.delete({ where: { id: item.id } });
    return { kind: item.kind, label: item.label, href };
  });
}

// Borra para siempre (botón o al vencer). Un producto que ya no se puede
// borrar (lo usó algo mientras estaba en la papelera) se queda archivado.
export async function purgeTrashItem(id: string) {
  const item = await prisma.trashItem.findUnique({ where: { id } });
  if (!item) return null;
  if (item.kind === "PRODUCTO") {
    try {
      await prisma.$transaction(async (tx) => {
        const product = await tx.product.findUnique({ where: { id: item.entityId }, select: { deletedAt: true } });
        if (product?.deletedAt) await hardDeleteProduct(tx, item.entityId);
        await tx.trashItem.delete({ where: { id: item.id } });
      });
      return item;
    } catch (err) {
      if (!isForeignKeyError(err)) throw err;
      await prisma.$transaction([
        prisma.product.updateMany({ where: { id: item.entityId }, data: { deletedAt: null, isActive: false, showOnline: false } }),
        prisma.trashItem.delete({ where: { id: item.id } }),
      ]);
      return item;
    }
  }
  await prisma.trashItem.delete({ where: { id: item.id } });
  return item;
}

export async function purgeExpiredTrash(now = new Date()) {
  const expired = await prisma.trashItem.findMany({ where: { expiresAt: { lte: now } }, select: { id: true } });
  for (const { id } of expired) {
    try {
      await purgeTrashItem(id);
    } catch (err) {
      console.error("[papelera] no se pudo vaciar", id, err);
    }
  }
  return expired.length;
}
