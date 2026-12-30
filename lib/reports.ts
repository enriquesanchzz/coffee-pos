import "server-only";
import { kitComponentsByVariant } from "./kit-pieces";
import { Prisma, type BusinessUnit, type PaymentMethod, type VariantTemperature } from "@prisma/client";
import { netByUnit, BUSINESS_UNITS } from "./business-unit";
import { prisma } from "./prisma";
import { netOfReturns } from "./return-math";
import { DEFAULT_BRANCH_ID, DEFAULT_STOCK_LOCATION_ID, DELIVERY_PRODUCT_ID } from "./constants";
import { calculateRecipeVersionCost } from "./recipe-cost";
import { buildProfitReport, type ProfitReport, type ProfitSaleInput } from "./profit";
import { addDaysToKey, zonedClock, zonedDateKey, zonedEndOfDay, zonedStartOfDay } from "./time";

// Resuelve el rango de fechas de ?from=&to= en la URL, con default de los
// últimos 30 días. `to` se extiende al final del día para incluir todas las
// ventas/movimientos de esa fecha.
//
// Los días se interpretan en la zona horaria de la sucursal (lib/time.ts),
// no la del servidor. Si el rango viene invertido (desde > hasta) se
// intercambia y se avisa con `swapped` para que la UI lo muestre.
const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function resolveDateRange(fromParam?: string, toParam?: string) {
  const defaultTo = zonedDateKey(new Date());
  const defaultFrom = addDaysToKey(defaultTo, -30);

  let fromStr = fromParam && DATE_KEY_PATTERN.test(fromParam) ? fromParam : defaultFrom;
  let toStr = toParam && DATE_KEY_PATTERN.test(toParam) ? toParam : defaultTo;
  const swapped = fromStr > toStr;
  if (swapped) {
    [fromStr, toStr] = [toStr, fromStr];
  }

  return {
    from: zonedStartOfDay(fromStr),
    to: zonedEndOfDay(toStr),
    fromStr,
    toStr,
    swapped,
  };
}

// -----------------------------------------------------------------------
// Reporte de utilidad: por cada línea de venta, costo = costo de su receta
// (calculado con el costo ACTUAL de los ingredientes aplicado a la
// composición histórica exacta vía SaleItem.recipeVersionId) + costo de
// los modificadores que consumen ingrediente propio (ej. "Shot extra").
// No cruza IngredientCostHistory por fecha — ver limitación documentada en
// docs/CONTINUE.md.
// -----------------------------------------------------------------------

export type { ProfitReport, ProfitReportLine, UncostedLine } from "./profit";

export async function getProfitReport(from: Date, to: Date): Promise<ProfitReport> {
  const sales = await prisma.sale.findMany({
    where: { branchId: DEFAULT_BRANCH_ID, status: "COMPLETADA", createdAt: { gte: from, lte: to } },
    include: {
      items: {
        include: {
          productVariant: { include: { product: true } },
          combo: { select: { name: true } },
          modifiers: { include: { modifierOption: true } },
        },
      },
      returns: { select: { refundAmount: true, refundMethod: true, items: { select: { saleItemId: true, quantity: true } } } },
    },
  });

  // Costo por pieza: receta (insumos cotizados) o, en reventa de Pet Shop,
  // el costo del proveedor de su artículo de inventario. null = sin costo.
  const recipeCostCache = new Map<string, Prisma.Decimal>();
  const supplierCostCache = new Map<string, Prisma.Decimal | null>();
  async function supplierCost(ingredientId: string) {
    if (!supplierCostCache.has(ingredientId)) {
      const row = await prisma.ingredientSupplier.findFirst({ where: { ingredientId, isSelected: true } });
      supplierCostCache.set(ingredientId, row?.cost ?? null);
    }
    return supplierCostCache.get(ingredientId) ?? null;
  }

  const inputs: ProfitSaleInput[] = [];
  for (const sale of sales) {
    // Sin lo devuelto (ver netOfReturns): piezas, importe, total e IVA.
    const net = netOfReturns(
      { total: sale.total.toNumber(), items: sale.items.map((item) => ({ id: item.id, quantity: item.quantity, lineTotal: item.lineTotal.toNumber() })) },
      sale.returns.map((r) => ({ refundAmount: r.refundAmount.toNumber(), items: r.items }))
    );
    if (net.fullyReturned) continue;
    const netById = new Map(net.items.map((i) => [i.id, i]));
    const items: ProfitSaleInput["items"] = [];
    for (const rawItem of sale.items) {
      const netItem = netById.get(rawItem.id)!;
      if (netItem.netQuantity === 0) continue;
      const item = { ...rawItem, quantity: netItem.netQuantity };
      let unitCost: Prisma.Decimal | null = null;
      if (item.recipeVersionId) {
        let recipeCost = recipeCostCache.get(item.recipeVersionId);
        if (!recipeCost) {
          recipeCost = await calculateRecipeVersionCost(prisma, item.recipeVersionId);
          recipeCostCache.set(item.recipeVersionId, recipeCost);
        }
        // Una receta cuyos insumos no tienen costo cotizado da $0: sin costo.
        if (recipeCost.greaterThan(0)) unitCost = recipeCost;
      } else if (item.productVariant?.stockItemId) {
        unitCost = await supplierCost(item.productVariant.stockItemId);
      } else if (item.productVariant?.product.isKit) {
        // Kit: la suma de sus piezas; sin costo si alguna no lo tiene.
        const pieces = (await kitComponentsByVariant(prisma, [item.productVariant.id])).get(item.productVariant.id) ?? [];
        let kitCost: Prisma.Decimal | null = pieces.length > 0 ? new Prisma.Decimal(0) : null;
        for (const piece of pieces) {
          const pieceCost = piece.stockItemId ? await supplierCost(piece.stockItemId) : null;
          kitCost = kitCost && pieceCost ? kitCost.add(pieceCost.mul(piece.quantity)) : null;
        }
        unitCost = kitCost;
      }

      let cost: number | null = null;
      if (unitCost) {
        let lineCost = unitCost.mul(item.quantity);
        for (const modifier of item.modifiers) {
          const option = modifier.modifierOption;
          if (option.ingredientId && option.quantityDelta) {
            const optionCost = await supplierCost(option.ingredientId);
            if (optionCost) lineCost = lineCost.add(option.quantityDelta.mul(optionCost).mul(item.quantity));
          }
        }
        cost = lineCost.toNumber();
      }

      items.push({
        key: item.productVariantId ?? `combo:${item.comboId ?? item.id}`,
        productName: item.productVariant?.product.name ?? item.combo?.name ?? "Combo",
        variantName: item.productVariant?.name ?? "",
        quantity: item.quantity,
        lineTotal: netItem.netLineTotal,
        cost,
      });
    }
    const returnedLines = net.items.reduce((sum, i) => sum + (i.lineTotal - i.netLineTotal), 0);
    const total = sale.total.toNumber();
    inputs.push({
      subtotal: Math.round((sale.subtotal.toNumber() - returnedLines) * 100) / 100,
      total: net.total,
      taxAmount: total > 0 ? Math.round(((sale.taxAmount.toNumber() * net.total) / total) * 100) / 100 : 0,
      items,
    });
  }

  return buildProfitReport(inputs);
}

// -----------------------------------------------------------------------
// Reporte de inventario: valor de stock actual + movimientos del periodo
// agrupados por tipo.
// -----------------------------------------------------------------------

export type InventoryValueItem = {
  ingredientId: string;
  name: string;
  categoryId: string;
  baseUnit: string;
  quantity: number;
  unitCost: number;
  value: number;
};

export type MovementSummary = {
  type: string;
  totalQuantity: number;
  count: number;
};

export type InventoryReport = {
  items: InventoryValueItem[];
  totalValue: number;
  movementSummary: MovementSummary[];
};

export async function getInventoryReport(from: Date, to: Date): Promise<InventoryReport> {
  const ingredients = await prisma.ingredient.findMany({
    where: { isActive: true },
    orderBy: { name: "asc" },
    include: {
      stocks: { where: { stockLocationId: DEFAULT_STOCK_LOCATION_ID } },
      suppliers: { where: { isSelected: true }, take: 1 },
    },
  });

  const items: InventoryValueItem[] = ingredients.map((ingredient) => {
    const quantity = ingredient.stocks[0]?.quantity.toNumber() ?? 0;
    const unitCost = ingredient.suppliers[0]?.cost.toNumber() ?? 0;
    return {
      ingredientId: ingredient.id,
      name: ingredient.name,
      categoryId: ingredient.categoryId,
      baseUnit: ingredient.baseUnit,
      quantity,
      unitCost,
      value: quantity * unitCost,
    };
  });

  const totalValue = items.reduce((sum, item) => sum + item.value, 0);

  const movements = await prisma.inventoryMovement.groupBy({
    by: ["type"],
    where: { stockLocationId: DEFAULT_STOCK_LOCATION_ID, createdAt: { gte: from, lte: to } },
    _sum: { quantity: true },
    _count: { _all: true },
  });

  const movementSummary: MovementSummary[] = movements.map((movement) => ({
    type: movement.type,
    totalQuantity: movement._sum.quantity?.toNumber() ?? 0,
    count: movement._count._all,
  }));

  return { items, totalValue, movementSummary };
}

// -----------------------------------------------------------------------
// Reporte de recetas: costo actual vs. precio por variante activa, y el
// historial de RecipeCostHistory de cada una (vacío hasta que se edite esa
// receta después de este cambio — no hay backfill de recetas sembradas).
// -----------------------------------------------------------------------

export type RecipeCostHistoryEntry = {
  id: string;
  totalCost: number;
  recordedAt: string;
  reason: string | null;
};

export type RecipeCostReportItem = {
  variantId: string;
  productName: string;
  variantName: string;
  categoryId: string;
  categoryName: string;
  temperature: VariantTemperature | null;
  price: number;
  currentCost: number;
  margin: number;
  marginPct: number;
  history: RecipeCostHistoryEntry[];
};

export type RecipeCostReportFilters = {
  categoryId?: string;
  temperature?: VariantTemperature;
};

export async function getRecipeCostReport(
  filters: RecipeCostReportFilters = {}
): Promise<RecipeCostReportItem[]> {
  const variants = await prisma.productVariant.findMany({
    where: {
      isActive: true,
      product: {
        type: "RECETA",
        categoryId: filters.categoryId || undefined,
      },
      temperature: filters.temperature || undefined,
    },
    orderBy: [
      { product: { name: "asc" } },
      { sizeOz: { sort: "asc", nulls: "last" } },
      { price: "asc" },
      { temperature: "asc" },
    ],
    include: {
      product: { include: { category: true } },
      recipes: {
        where: { kind: "PRODUCTO_VENDIBLE" },
        include: {
          versions: {
            where: { isActive: true },
            take: 1,
            include: { costHistory: { orderBy: { recordedAt: "desc" } } },
          },
        },
      },
    },
  });

  const result: RecipeCostReportItem[] = [];

  for (const variant of variants) {
    const version = variant.recipes[0]?.versions[0];
    if (!version) continue;

    const currentCost = await calculateRecipeVersionCost(prisma, version.id);
    const margin = variant.price.sub(currentCost);

    result.push({
      variantId: variant.id,
      productName: variant.product.name,
      variantName: variant.name,
      categoryId: variant.product.categoryId,
      categoryName: variant.product.category.name,
      temperature: variant.temperature,
      price: variant.price.toNumber(),
      currentCost: currentCost.toNumber(),
      margin: margin.toNumber(),
      marginPct: variant.price.isZero() ? 0 : margin.div(variant.price).mul(100).toNumber(),
      history: version.costHistory.map((entry) => ({
        id: entry.id,
        totalCost: entry.totalCost.toNumber(),
        recordedAt: entry.recordedAt.toISOString(),
        reason: entry.reason,
      })),
    });
  }

  return result;
}

// -----------------------------------------------------------------------
// Estadísticas: productos más vendidos, ventas por día, ticket promedio.
// -----------------------------------------------------------------------

export type TopProductStat = {
  productVariantId: string;
  productName: string;
  variantName: string;
  quantitySold: number;
  revenue: number;
};

export type DailySalesStat = {
  date: string;
  salesCount: number;
  revenue: number;
};

// Hora del día (0-23) en la zona horaria de la sucursal (lib/time.ts) —
// mismo criterio que dailySales para el día.
export type HourlySalesStat = {
  hour: number;
  salesCount: number;
  revenue: number;
};

export type ChannelSalesStat = {
  orderType: string;
  salesCount: number;
  revenue: number;
};

export type SaleDetailStat = {
  id: string;
  createdAt: string;
  orderType: string;
  total: number;
};

// Por unidad de negocio (Cafetería / Pet Shop): lo cobrado se reparte por
// el peso de sus líneas (allocateByUnit), así un descuento general no infla
// a ninguna. `tickets` cuenta ventas que tocaron esa unidad.
export type BusinessUnitStat = { unit: BusinessUnit; revenue: number; tickets: number };

// Cobrado por método sin propinas (cuadra con totalRevenue); un pago
// dividido cuenta en cada método por su parte.
export type PaymentMethodStat = { method: PaymentMethod; revenue: number; payments: number };

export type StatsReport = {
  totalSales: number;
  totalRevenue: number;
  averageTicket: number;
  topProducts: TopProductStat[];
  dailySales: DailySalesStat[];
  hourlySales: HourlySalesStat[];
  channelSales: ChannelSalesStat[];
  paymentMethodSales: PaymentMethodStat[];
  businessUnitSales: BusinessUnitStat[];
  // Tickets que incluyen productos de ambas unidades (venta cruzada).
  mixedTickets: number;
  sales: SaleDetailStat[];
};

export async function getStatsReport(from: Date, to: Date): Promise<StatsReport> {
  const rawSales = await prisma.sale.findMany({
    where: { branchId: DEFAULT_BRANCH_ID, status: "COMPLETADA", createdAt: { gte: from, lte: to } },
    include: {
      discountCode: { select: { businessUnit: true, productVariantId: true } },
      payments: { select: { method: true, amount: true, tipAmount: true } },
      returns: { select: { refundAmount: true, refundMethod: true, items: { select: { saleItemId: true, quantity: true } } } },
      items: {
        include: { productVariant: { include: { product: { include: { category: { select: { businessUnit: true } } } } } } },
      },
    },
    orderBy: { createdAt: "asc" },
  });

  // Devoluciones: restan en la fecha de la venta original (ver netOfReturns);
  // una venta devuelta completa ya no cuenta como ticket.
  const sales = rawSales
    .map((sale) => {
      const net = netOfReturns(
        { total: sale.total.toNumber(), items: sale.items.map((item) => ({ ...item, id: item.id, quantity: item.quantity, lineTotal: item.lineTotal.toNumber() })) },
        sale.returns.map((r) => ({ refundAmount: r.refundAmount.toNumber(), items: r.items }))
      );
      return { ...sale, netTotal: net.total, fullyReturned: net.fullyReturned, netItems: net.items };
    })
    .filter((sale) => !sale.fullyReturned);
  const totalSales = sales.length;
  const totalRevenue = sales.reduce((sum, sale) => sum + sale.netTotal, 0);
  const averageTicket = totalSales === 0 ? 0 : totalRevenue / totalSales;

  const byVariant = new Map<string, TopProductStat>();
  const byDay = new Map<string, { salesCount: number; revenue: number }>();
  const byHour = new Map<number, { salesCount: number; revenue: number }>();
  const byChannel = new Map<string, { salesCount: number; revenue: number }>();
  const byMethod = new Map<PaymentMethod, { revenue: number; payments: number }>();
  const byUnit: Record<BusinessUnit, { revenue: number; tickets: number }> = {
    CAFE: { revenue: 0, tickets: 0 },
    PET_SHOP: { revenue: 0, tickets: 0 },
  };
  let mixedTickets = 0;

  for (const sale of sales) {
    const unitLines = sale.netItems
      .filter((item) => item.netQuantity > 0)
      .map((item) => ({
        unit: item.productVariant?.product.category.businessUnit ?? ("CAFE" as const),
        amount: item.netLineTotal,
        productVariantId: item.productVariantId,
        discountable:
          item.comboId === null &&
          item.lineTotal === item.unitPrice.mul(item.quantity).toNumber() &&
          // Un cupón no descuenta el envío (lib/discount-rules.ts).
          !(sale.discountCode && item.productVariant?.productId === DELIVERY_PRODUCT_ID),
      }));
    const split = netByUnit(unitLines, sale.netTotal, sale.discountCode);
    const touched = new Set(unitLines.map((l) => l.unit));
    for (const unit of BUSINESS_UNITS) {
      byUnit[unit].revenue += split[unit];
      if (touched.has(unit)) byUnit[unit].tickets += 1;
    }
    if (touched.size > 1) mixedTickets += 1;

    const day = zonedDateKey(sale.createdAt);
    const dayEntry = byDay.get(day) ?? { salesCount: 0, revenue: 0 };
    dayEntry.salesCount += 1;
    dayEntry.revenue += sale.netTotal;
    byDay.set(day, dayEntry);

    const hour = zonedClock(sale.createdAt).hour;
    const hourEntry = byHour.get(hour) ?? { salesCount: 0, revenue: 0 };
    hourEntry.salesCount += 1;
    hourEntry.revenue += sale.netTotal;
    byHour.set(hour, hourEntry);

    const channelEntry = byChannel.get(sale.orderType) ?? { salesCount: 0, revenue: 0 };
    channelEntry.salesCount += 1;
    channelEntry.revenue += sale.netTotal;
    byChannel.set(sale.orderType, channelEntry);

    for (const payment of sale.payments) {
      const methodEntry = byMethod.get(payment.method) ?? { revenue: 0, payments: 0 };
      methodEntry.revenue += payment.amount.toNumber() - payment.tipAmount.toNumber();
      methodEntry.payments += 1;
      byMethod.set(payment.method, methodEntry);
    }
    // Lo reembolsado sale del método con que se regresó (así la suma por
    // método sigue cuadrando con totalRevenue).
    for (const r of sale.returns) {
      const methodEntry = byMethod.get(r.refundMethod) ?? { revenue: 0, payments: 0 };
      methodEntry.revenue -= r.refundAmount.toNumber();
      byMethod.set(r.refundMethod, methodEntry);
    }

    for (const item of sale.netItems) {
      if (!item.productVariantId || !item.productVariant || item.netQuantity === 0) continue;
      const entry = byVariant.get(item.productVariantId) ?? {
        productVariantId: item.productVariantId,
        productName: item.productVariant.product.name,
        variantName: item.productVariant.name,
        quantitySold: 0,
        revenue: 0,
      };
      entry.quantitySold += item.netQuantity;
      entry.revenue += item.netLineTotal;
      byVariant.set(item.productVariantId, entry);
    }
  }

  const topProducts = Array.from(byVariant.values())
    .sort((a, b) => b.quantitySold - a.quantitySold)
    .slice(0, 10);
  const dailySales = Array.from(byDay.entries())
    .map(([date, v]) => ({ date, ...v }))
    .sort((a, b) => a.date.localeCompare(b.date));
  const hourlySales = Array.from(byHour.entries())
    .map(([hour, v]) => ({ hour, ...v }))
    .sort((a, b) => a.hour - b.hour);
  const channelSales = Array.from(byChannel.entries())
    .map(([orderType, v]) => ({ orderType, ...v }))
    .sort((a, b) => b.revenue - a.revenue);
  const paymentMethodSales = Array.from(byMethod.entries())
    .map(([method, v]) => ({ method, ...v }))
    .sort((a, b) => b.revenue - a.revenue);
  // Detalle venta por venta — permite ver exactamente qué se cobró un día
  // específico acotando from/to al mismo día (DateRangePicker ya lo
  // soporta), no solo el agregado diario de arriba.
  const saleDetails = sales
    .map((sale) => ({
      id: sale.id,
      createdAt: sale.createdAt.toISOString(),
      orderType: sale.orderType,
      total: sale.netTotal,
    }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return {
    totalSales,
    totalRevenue,
    averageTicket,
    topProducts,
    dailySales,
    hourlySales,
    channelSales,
    paymentMethodSales,
    businessUnitSales: BUSINESS_UNITS.map((unit) => ({ unit, ...byUnit[unit] })),
    mixedTickets,
    sales: saleDetails,
  };
}
