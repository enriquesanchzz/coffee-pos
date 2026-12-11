// Cálculo del reporte de Utilidad, sin acceso a la base (se prueba en
// tests/unit/profit.test.ts). lib/reports.ts getProfitReport junta los datos.
//
// - Ingresos SIN IVA: cada línea recibe su parte de (total − IVA) de la venta
//   en proporción a su importe, así el descuento y el IVA de la venta se
//   reparten entre sus líneas y la suma de las líneas cuadra con el total.
// - Una línea sin costo registrado (receta sin insumos cotizados, producto de
//   reventa sin costo de proveedor) no entra al margen: con costo $0 el
//   margen salía de 100 % y "inflaba" el total. Va en un grupo aparte.

export type ProfitSaleInput = {
  subtotal: number;
  total: number; // IVA incluido, ya con descuento
  taxAmount: number; // IVA contenido en total (0 si no se desglosa)
  items: {
    key: string;
    productName: string;
    variantName: string;
    quantity: number;
    lineTotal: number;
    // Costo de la línea completa (todas sus piezas); null = sin costo registrado.
    cost: number | null;
  }[];
};

export type ProfitReportLine = {
  productVariantId: string;
  productName: string;
  variantName: string;
  quantitySold: number;
  revenue: number; // sin IVA
  cogs: number;
  margin: number;
  marginPct: number;
};

export type UncostedLine = {
  productVariantId: string;
  productName: string;
  variantName: string;
  quantitySold: number;
  revenue: number; // sin IVA
};

export type ProfitReport = {
  // Todo lo vendido, sin IVA.
  revenue: number;
  // IVA contenido en las ventas (aparte, no es ingreso del negocio).
  taxTotal: number;
  // Solo de las líneas con costo registrado.
  costedRevenue: number;
  cogs: number;
  margin: number;
  marginPct: number;
  lines: ProfitReportLine[];
  uncostedRevenue: number;
  uncosted: UncostedLine[];
};

const round2 = (n: number) => Math.round(n * 100) / 100;

export function buildProfitReport(sales: ProfitSaleInput[]): ProfitReport {
  const costed = new Map<string, { productName: string; variantName: string; quantitySold: number; revenue: number; cogs: number }>();
  const uncosted = new Map<string, { productName: string; variantName: string; quantitySold: number; revenue: number }>();
  let revenue = 0;
  let taxTotal = 0;

  for (const sale of sales) {
    const net = sale.total - sale.taxAmount;
    revenue += net;
    taxTotal += sale.taxAmount;
    const factor = sale.subtotal > 0 ? net / sale.subtotal : 0;

    for (const item of sale.items) {
      const lineNet = item.lineTotal * factor;
      if (item.cost === null) {
        const entry = uncosted.get(item.key) ?? {
          productName: item.productName,
          variantName: item.variantName,
          quantitySold: 0,
          revenue: 0,
        };
        entry.quantitySold += item.quantity;
        entry.revenue += lineNet;
        uncosted.set(item.key, entry);
      } else {
        const entry = costed.get(item.key) ?? {
          productName: item.productName,
          variantName: item.variantName,
          quantitySold: 0,
          revenue: 0,
          cogs: 0,
        };
        entry.quantitySold += item.quantity;
        entry.revenue += lineNet;
        entry.cogs += item.cost;
        costed.set(item.key, entry);
      }
    }
  }

  const lines: ProfitReportLine[] = [...costed.entries()]
    .map(([productVariantId, v]) => {
      const margin = v.revenue - v.cogs;
      return {
        productVariantId,
        productName: v.productName,
        variantName: v.variantName,
        quantitySold: v.quantitySold,
        revenue: round2(v.revenue),
        cogs: round2(v.cogs),
        margin: round2(margin),
        marginPct: v.revenue === 0 ? 0 : (margin / v.revenue) * 100,
      };
    })
    .sort((a, b) => b.margin - a.margin);

  const uncostedLines: UncostedLine[] = [...uncosted.entries()]
    .map(([productVariantId, v]) => ({
      productVariantId,
      productName: v.productName,
      variantName: v.variantName,
      quantitySold: v.quantitySold,
      revenue: round2(v.revenue),
    }))
    .sort((a, b) => b.revenue - a.revenue);

  const costedRevenue = [...costed.values()].reduce((s, v) => s + v.revenue, 0);
  const cogs = [...costed.values()].reduce((s, v) => s + v.cogs, 0);
  const uncostedRevenue = [...uncosted.values()].reduce((s, v) => s + v.revenue, 0);
  const margin = costedRevenue - cogs;

  return {
    revenue: round2(revenue),
    taxTotal: round2(taxTotal),
    costedRevenue: round2(costedRevenue),
    cogs: round2(cogs),
    margin: round2(margin),
    marginPct: costedRevenue === 0 ? 0 : (margin / costedRevenue) * 100,
    lines,
    uncostedRevenue: round2(uncostedRevenue),
    uncosted: uncostedLines,
  };
}
