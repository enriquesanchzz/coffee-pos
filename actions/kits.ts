"use server";

import { revalidatePath } from "next/cache";
import { safeAction } from "@/lib/safe-action";
import { prisma } from "@/lib/prisma";
import { recordAudit } from "@/lib/audit";
import { DEFAULT_BRANCH_ID } from "@/lib/constants";
import { assertSessionEmployee } from "@/lib/session";
import { requireAdminRole, requirePermission } from "@/lib/permissions";
import { assertKitComponents } from "@/lib/kits";
import { KITS_HREF, parseKitComponents, type KitComponentInput } from "@/lib/kits-shared";

async function requireKitEditor(employeeId: string) {
  await assertSessionEmployee(employeeId);
  await requirePermission(employeeId, DEFAULT_BRANCH_ID, "RECETA_MODIFICAR");
  await requireAdminRole(employeeId, DEFAULT_BRANCH_ID);
}

function refresh() {
  revalidatePath(KITS_HREF);
  revalidatePath("/productos");
  revalidatePath("/pos");
  revalidatePath("/tienda", "layout");
}

// Crea o cambia un kit: nombre, categoría de Pet Shop, precio, si se ve en la
// tienda y sus piezas. La foto, descripción y código de barras se editan en
// Productos, como cualquier producto.
export const saveKit = safeAction(async function saveKit(input: {
  employeeId: string;
  productId?: string | null;
  name: string;
  categoryId: string;
  price: number;
  showOnline: boolean;
  components: KitComponentInput[];
}): Promise<{ productId: string }> {
  await requireKitEditor(input.employeeId);
  const name = String(input.name ?? "")
    .replace(/\s+/g, " ")
    .trim();
  if (name.length < 3 || name.length > 80) throw new Error("El nombre del kit va de 3 a 80 caracteres.");
  const price = Math.round(Number(input.price) * 100) / 100;
  if (!Number.isFinite(price) || price <= 0 || price > 100000) throw new Error("Pon un precio mayor a $0.");
  const components = parseKitComponents(input.components);

  const result = await prisma.$transaction(async (tx) => {
    const category = await tx.productCategory.findFirst({ where: { id: input.categoryId, businessUnit: "PET_SHOP" } });
    if (!category) throw new Error("Elige una categoría de Pet Shop.");
    await assertKitComponents(
      tx,
      components.map((c) => c.variantId)
    );
    const clash = await tx.product.findFirst({
      where: { name: { equals: name, mode: "insensitive" }, ...(input.productId ? { id: { not: input.productId } } : {}) },
      select: { id: true },
    });
    if (clash) throw new Error(`Ya hay un producto llamado "${name}".`);

    if (input.productId) {
      const product = await tx.product.findFirst({
        where: { id: input.productId, isKit: true },
        include: { variants: { orderBy: { id: "asc" }, take: 1, select: { id: true, price: true } } },
      });
      const variant = product?.variants[0];
      if (!product || !variant) throw new Error("El kit ya no existe.");
      await tx.product.update({ where: { id: product.id }, data: { name, categoryId: category.id, showOnline: input.showOnline } });
      await tx.productVariant.update({ where: { id: variant.id }, data: { price } });
      await tx.kitComponent.deleteMany({ where: { kitVariantId: variant.id } });
      await tx.kitComponent.createMany({
        data: components.map((c) => ({ kitVariantId: variant.id, componentVariantId: c.variantId, quantity: c.quantity })),
      });
      return { productId: product.id, created: false, oldPrice: variant.price.toNumber() };
    }

    const product = await tx.product.create({
      data: {
        name,
        categoryId: category.id,
        type: "REVENTA_DIRECTA",
        isKit: true,
        isPerishable: false,
        showOnline: input.showOnline,
        branchProducts: { create: { branchId: DEFAULT_BRANCH_ID } },
        variants: {
          create: {
            name: "Única",
            price,
            kitComponents: { create: components.map((c) => ({ componentVariantId: c.variantId, quantity: c.quantity })) },
          },
        },
      },
    });
    return { productId: product.id, created: true, oldPrice: null };
  });

  await recordAudit({
    action: "catalogo.producto",
    actorId: input.employeeId,
    entityType: "Product",
    entityId: result.productId,
    summary: result.created ? `Creó el kit ${name} ($${price})` : `Cambió el kit ${name}`,
    details: {
      precio: price,
      ...(result.oldPrice !== null && result.oldPrice !== price ? { precioAnterior: result.oldPrice } : {}),
      piezas: components,
    },
  });
  refresh();
  return { productId: result.productId };
});

// Deja de venderse (caja y tienda) o vuelve a venderse. Las ventas pasadas
// no cambian.
export const setKitActive = safeAction(async function setKitActive(input: { employeeId: string; productId: string; isActive: boolean }) {
  await requireKitEditor(input.employeeId);
  const product = await prisma.product.findFirst({ where: { id: input.productId, isKit: true }, select: { id: true, name: true } });
  if (!product) throw new Error("El kit ya no existe.");
  await prisma.product.update({ where: { id: product.id }, data: { isActive: input.isActive } });
  await recordAudit({
    action: "catalogo.producto",
    actorId: input.employeeId,
    entityType: "Product",
    entityId: product.id,
    summary: `${input.isActive ? "Reactivó" : "Desactivó"} el kit ${product.name}`,
  });
  refresh();
});
