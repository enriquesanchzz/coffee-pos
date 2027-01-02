import type { Customer, Prisma, PrismaClient } from "@prisma/client";

// Limpieza de la base pedida por el dueño (2/1/2027): se quedan los empleados,
// Pet Shop y una sola clienta; se borran las ventas, los demás clientes y todo
// lo de Cafetería. La corre scripts/limpiar-base.ts, nunca la app.
//
// Todo va en una transacción: o se hace completo o no se hace nada. El ensayo
// hace lo mismo y lo deshace al final, así que sus números son los reales.

type Tx = Prisma.TransactionClient;

// Motivo por el que no se puede limpiar, para mostrarlo tal cual.
export class CleanupError extends Error {}
class Rehearsal extends Error {}

export type CleanupReport = {
  deleted: [string, number][];
  kept: [string, number][];
  warnings: string[];
};

const PET_STOCK_CATEGORY = "Pet Shop"; // lib/pet-stock.ts

// La clienta que se queda: por nombre o, si hay varias, por teléfono.
export async function findCustomerToKeep(db: PrismaClient | Tx, search: string): Promise<Customer> {
  const text = search.trim();
  if (!text) throw new CleanupError("Falta decir qué cliente se queda.");
  const digits = text.replace(/\D/g, "");
  const found = await db.customer.findMany({
    where: {
      mergedIntoId: null,
      ...(digits.length === 10 ? { phone: { endsWith: digits } } : { name: { contains: text, mode: "insensitive" as const } }),
    },
    orderBy: { createdAt: "asc" },
  });
  if (found.length === 0) throw new CleanupError(`No hay ningún cliente "${text}".`);
  if (found.length > 1) {
    const list = found.map((c) => `  ${c.name} · ${c.phone ?? "sin teléfono"}`).join("\n");
    throw new CleanupError(`Hay ${found.length} clientes "${text}":\n${list}\nVuelve a correrlo con --cliente y su teléfono a 10 dígitos.`);
  }
  return found[0];
}

// Insumos que Pet Shop sigue usando: el artículo de cada variante, lo de sus
// recetas (también las compuestas) y opciones, y los vasos si vende bebidas.
async function ingredientsToKeep(tx: Tx) {
  const variants = await tx.productVariant.findMany({
    where: { product: { category: { businessUnit: "PET_SHOP" } } },
    select: {
      stockItemId: true,
      sizeOz: true,
      recipes: { select: { id: true } },
      modifierGroups: { select: { options: { select: { ingredientId: true } } } },
    },
  });
  const ingredients = new Set<string>();
  for (const v of variants) {
    if (v.stockItemId) ingredients.add(v.stockItemId);
    for (const o of v.modifierGroups.flatMap((g) => g.options)) if (o.ingredientId) ingredients.add(o.ingredientId);
  }
  const recipes = new Set(variants.flatMap((v) => v.recipes.map((r) => r.id)));
  let pending = [...recipes];
  while (pending.length > 0) {
    const lines = await tx.recipeIngredient.findMany({ where: { recipeVersion: { recipeId: { in: pending } } } });
    pending = [];
    for (const l of lines) {
      if (l.ingredientId) ingredients.add(l.ingredientId);
      if (l.composedRecipeId && !recipes.has(l.composedRecipeId)) {
        recipes.add(l.composedRecipeId);
        pending.push(l.composedRecipeId);
      }
    }
  }
  const usesCups = variants.some((v) => v.sizeOz !== null);
  const others = await tx.ingredient.findMany({
    where: { OR: [{ category: { name: PET_STOCK_CATEGORY } }, ...(usesCups ? [{ cupCapacityOz: { not: null } }] : [])] },
    select: { id: true },
  });
  for (const i of others) ingredients.add(i.id);
  return { ingredients: [...ingredients], recipes: [...recipes] };
}

async function clean(tx: Tx, customerId: string): Promise<CleanupReport> {
  const counts = new Map<string, number>();
  const del = async (label: string | null, run: Promise<{ count: number }>) => {
    const { count } = await run;
    if (label) counts.set(label, (counts.get(label) ?? 0) + count);
  };
  const warnings: string[] = [];

  if ((await tx.shift.count({ where: { status: "ABIERTO" } })) > 0) {
    throw new CleanupError("Hay un turno de caja abierto: haz el corte en Caja y vuelve a intentar.");
  }
  const cafe = { category: { businessUnit: "CAFE" as const } };
  const mixedKits = await tx.kitComponent.findMany({
    where: { kitVariant: { product: { category: { businessUnit: "PET_SHOP" } } }, component: { product: cafe } },
    select: { kitVariant: { select: { product: { select: { name: true } } } } },
  });
  if (mixedKits.length > 0) {
    const names = [...new Set(mixedKits.map((k) => k.kitVariant.product.name))].join(", ");
    throw new CleanupError(`Estos kits de Pet Shop llevan productos de Cafetería: ${names}. Quítaselos primero.`);
  }
  const openOrders = await tx.onlineOrder.count({ where: { status: { in: ["POR_PAGAR", "NUEVO", "LISTO"] } } });
  if (openOrders > 0) warnings.push(`Hay ${openOrders} pedidos en línea o apartados sin entregar: también se borran.`);
  const paidOnline = await tx.onlinePayment.count({ where: { status: { in: ["PAGADO", "REEMBOLSANDO"] }, order: { status: { in: ["POR_PAGAR", "NUEVO", "LISTO", "CANCELADO"] } } } });
  if (paidOnline > 0) warnings.push(`${paidOnline} pedidos sin entregar ya están pagados con Clip: el dinero no se regresa solo.`);
  const vouchers = await tx.voucher.count({ where: { balance: { gt: 0 }, OR: [{ customerId: null }, { customerId: { not: customerId } }] } });
  if (vouchers > 0) warnings.push(`${vouchers} vales de otros clientes todavía tienen saldo: también se borran.`);

  const keep = await ingredientsToKeep(tx);

  // --- Ventas, pedidos y caja ---------------------------------------------
  // Los movimientos de inventario de las ventas se van; las existencias no cambian.
  await del(
    "Movimientos de inventario",
    tx.inventoryMovement.deleteMany({
      where: {
        OR: [
          { type: "VENTA" },
          { relatedSaleItemId: { not: null } },
          ...["Corrección cuenta ", "Anulación venta ", "Devolución venta ", "Merma por devolución venta "].map((p) => ({ notes: { startsWith: p } })),
        ],
      },
    })
  );
  await del(null, tx.whatsAppMessage.deleteMany({ where: { onlineOrderId: { not: null } } }));
  await del("Pedidos en línea y apartados", tx.onlineOrder.deleteMany());
  await del(null, tx.saleItemModifier.deleteMany());
  await del(null, tx.saleItemIngredientAdjustment.deleteMany());
  await del(null, tx.saleReturnItem.deleteMany());
  await del(null, tx.saleItemVoid.deleteMany());
  await del(null, tx.manualDiscount.deleteMany());
  await del(null, tx.salePayment.deleteMany());
  await del(null, tx.saleCorrection.deleteMany());
  // Los gastos pagados con efectivo de la caja se conservan sin su retiro.
  await del("Retiros e ingresos de caja", tx.cashMovement.deleteMany());
  await del("Devoluciones", tx.saleReturn.deleteMany());
  await del(null, tx.saleItem.deleteMany());
  await del("Ventas", tx.sale.deleteMany());
  await del("Turnos y cortes de caja", tx.shift.deleteMany());
  await del("Conciliaciones de pagos", tx.paymentReconciliation.deleteMany());
  await del("Visitas de la tienda en línea", tx.storeEvent.deleteMany());

  // --- Clientes -------------------------------------------------------------
  const others = { NOT: { customerId } };
  const othersOrNone = { OR: [{ customerId: null }, { customerId: { not: customerId } }] };
  const personal = { customerId: { not: null }, ...others };
  await del("Vales", tx.voucher.deleteMany({ where: othersOrNone }));
  await del(null, tx.loyaltyTierGrant.deleteMany({ where: others }));
  await del(null, tx.loyaltyPointsEntry.deleteMany({ where: others }));
  await del(null, tx.loyaltyWalletEntry.deleteMany({ where: others }));
  await del(null, tx.loyaltyBalance.deleteMany({ where: others }));
  await del(null, tx.loyaltyCard.deleteMany({ where: others }));
  // Antes que el cliente: sin dueño, un cupón personal serviría para cualquiera.
  await del("Cupones", tx.discountCode.deleteMany({ where: personal }));
  await del("Mensajes de WhatsApp", tx.whatsAppMessage.deleteMany({ where: othersOrNone }));
  await del("Avisos de existencia", tx.stockAlert.deleteMany({ where: othersOrNone }));
  await del("Carritos guardados", tx.savedCart.deleteMany({ where: othersOrNone }));
  await del("Mensajes del buzón", tx.feedback.deleteMany({ where: othersOrNone }));
  await del("Mascotas", tx.pet.deleteMany({ where: others }));
  await del(null, tx.customerDuplicateDismissal.deleteMany());
  await del("Clientes", tx.customer.deleteMany({ where: { id: { not: customerId } } }));
  const pets = await tx.trashItem.findMany({ where: { kind: "MASCOTA" }, select: { id: true, data: true } });
  const isHers = (data: Prisma.JsonValue) => !!data && typeof data === "object" && !Array.isArray(data) && data.customerId === customerId;
  await del("Papelera", tx.trashItem.deleteMany({ where: { id: { in: pets.filter((p) => !isHers(p.data)).map((p) => p.id) } } }));

  // --- Cafetería ------------------------------------------------------------
  const cafeProducts = (await tx.product.findMany({ where: cafe, select: { id: true } })).map((p) => p.id);
  const ofCafe = { productVariant: { product: cafe } };
  await del("Cupones", tx.discountCode.deleteMany({ where: { OR: [{ businessUnit: "CAFE" }, ofCafe] } }));
  const combos = (await tx.combo.findMany({ where: { items: { some: { product: cafe } } }, select: { id: true } })).map((c) => c.id);
  await del(null, tx.comboItem.deleteMany({ where: { comboId: { in: combos } } }));
  await del("Paquetes", tx.combo.deleteMany({ where: { id: { in: combos } } }));
  const promotions = (await tx.promotion.findMany({ where: { variants: { some: ofCafe } }, select: { id: true } })).map((p) => p.id);
  await del(null, tx.promotionVariant.deleteMany({ where: ofCafe }));
  await del("Promociones", tx.promotion.deleteMany({ where: { id: { in: promotions }, variants: { none: {} } } }));
  await del(null, tx.loyaltyTierGrant.deleteMany({ where: { program: "CAFE" } }));
  await del("Niveles de lealtad", tx.loyaltyTier.deleteMany({ where: { program: "CAFE" } }));
  const tiers = await tx.loyaltyTier.updateMany({
    where: { rewardVariant: { product: cafe } },
    data: { rewardType: "NINGUNA", rewardVariantId: null },
  });
  if (tiers.count > 0) warnings.push(`${tiers.count} niveles de lealtad regalaban un producto de Cafetería: se quedan sin premio.`);

  await del(null, tx.modifierOption.deleteMany({ where: { group: ofCafe } }));
  await del(null, tx.variantModifierGroup.deleteMany({ where: ofCafe }));
  const oldRecipe = { recipe: { id: { notIn: keep.recipes } } };
  await del(null, tx.recipeIngredient.deleteMany({ where: { recipeVersion: oldRecipe } }));
  await del(null, tx.recipeCostHistory.deleteMany({ where: { recipeVersion: oldRecipe } }));
  await del(null, tx.recipeVersion.deleteMany({ where: oldRecipe }));
  await del("Recetas", tx.recipe.deleteMany({ where: { id: { notIn: keep.recipes } } }));
  await del(null, tx.kitComponent.deleteMany({ where: { kitVariant: { product: cafe } } }));
  await del(null, tx.branchProduct.deleteMany({ where: { product: cafe } }));
  await del(null, tx.productVariant.deleteMany({ where: { product: cafe } }));
  await del("Productos de Cafetería", tx.product.deleteMany({ where: cafe }));
  await del("Categorías de Cafetería", tx.productCategory.deleteMany({ where: { businessUnit: "CAFE" } }));
  await del(null, tx.priceChangeBatch.deleteMany({ where: { items: { none: {} } } }));
  await del(null, tx.flashSale.deleteMany({ where: { products: { none: {} } } }));
  await del("Papelera", tx.trashItem.deleteMany({ where: { OR: [{ kind: "INSUMO" }, { kind: "PRODUCTO", entityId: { in: cafeProducts } }] } }));

  // --- Insumos de Cafetería ---------------------------------------------------
  const gone = { ingredientId: { notIn: keep.ingredients } };
  await del("Movimientos de inventario", tx.inventoryMovement.deleteMany({ where: gone }));
  await del(null, tx.ingredientBatch.deleteMany({ where: gone }));
  await del(null, tx.inventoryStock.deleteMany({ where: gone }));
  await del(null, tx.reorderPoint.deleteMany({ where: gone }));
  const touched = { items: { some: gone } };
  const orders = (await tx.purchaseOrder.findMany({ where: touched, select: { id: true } })).map((o) => o.id);
  const countIds = (await tx.physicalCount.findMany({ where: { lines: { some: gone } }, select: { id: true } })).map((c) => c.id);
  const transfers = (await tx.transferManifest.findMany({ where: { lines: { some: gone } }, select: { id: true } })).map((t) => t.id);
  const suppliers = (await tx.supplier.findMany({ where: { OR: [{ ingredientLinks: { some: gone } }, { purchaseOrders: { some: touched } }] }, select: { id: true } })).map((s) => s.id);
  await del(null, tx.purchaseOrderItem.deleteMany({ where: gone }));
  await del("Órdenes de compra", tx.purchaseOrder.deleteMany({ where: { id: { in: orders }, items: { none: {} } } }));
  await del(null, tx.physicalCountLine.deleteMany({ where: gone }));
  await del("Conteos físicos", tx.physicalCount.deleteMany({ where: { id: { in: countIds }, lines: { none: {} } } }));
  await del(null, tx.transferLine.deleteMany({ where: gone }));
  await del("Transferencias", tx.transferManifest.deleteMany({ where: { id: { in: transfers }, lines: { none: {} } } }));
  await del(null, tx.ingredientCostHistory.deleteMany({ where: gone }));
  await del(null, tx.ingredientSupplier.deleteMany({ where: gone }));
  await del("Insumos", tx.ingredient.deleteMany({ where: { id: { notIn: keep.ingredients } } }));
  await del(null, tx.ingredientCategory.deleteMany({ where: { ingredients: { none: {} }, name: { not: PET_STOCK_CATEGORY } } }));
  // Solo los que surtían nada más a Cafetería.
  await del("Proveedores", tx.supplier.deleteMany({ where: { id: { in: suppliers }, ingredientLinks: { none: {} }, purchaseOrders: { none: {} } } }));
  await del("Gastos de Cafetería", tx.expense.deleteMany({ where: { businessUnit: "CAFE" } }));

  const deleted = [...counts].filter(([, n]) => n > 0);
  const branch = await tx.branch.findFirst({ select: { id: true } });
  if (branch) {
    await tx.auditLog.create({
      data: { branchId: branch.id, action: "sistema.limpieza", summary: "Limpieza de la base: ventas, clientes y Cafetería", details: Object.fromEntries(deleted) },
    });
  }
  return {
    deleted,
    kept: [
      ["Empleados", await tx.employee.count()],
      ["Clientes", await tx.customer.count()],
      ["Productos de Pet Shop", await tx.product.count({ where: { deletedAt: null, id: { not: "tienda-envio-producto" } } })],
      ["Categorías de Pet Shop", await tx.productCategory.count({ where: { id: { not: "tienda-envios" } } })],
      ["Artículos de inventario", await tx.ingredient.count()],
      ["Proveedores", await tx.supplier.count()],
      ["Gastos (Pet Shop y de los dos negocios)", await tx.expense.count()],
    ],
    warnings,
  };
}

export async function cleanDatabase(db: PrismaClient, customerId: string, { apply }: { apply: boolean }): Promise<CleanupReport> {
  let report: CleanupReport | null = null;
  try {
    await db.$transaction(
      async (tx) => {
        report = await clean(tx, customerId);
        if (!apply) throw new Rehearsal();
      },
      { timeout: 10 * 60_000, maxWait: 15_000 }
    );
  } catch (err) {
    if (!(err instanceof Rehearsal)) throw err;
  }
  return report!;
}
