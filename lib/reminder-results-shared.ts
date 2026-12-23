// ¿Funcionan los recordatorios? De los que se mandaron, cuántos clientes
// regresaron a comprar en los días siguientes y cuánto gastaron. Lógica
// pura (tests/unit/recompra.test.ts); las consultas, en lib/reminder-results.ts.

export const RESULT_WINDOW_DAYS = 14;
export const RESULT_PERIOD_DAYS = 90;

export type ReminderSend = { customerId: string; kind: "CAFE_TE_EXTRANAMOS" | "PET_SHOP_RESURTIDO"; at: Date };
export type ResultSale = { id: string; customerId: string; at: Date; total: number; cafe: boolean; pet: boolean };

export type ReminderResult = { sent: number; returned: number; rate: number; revenue: number };

const DAY_MS = 86_400_000;

// Un envío = cliente + tipo + día (el de Pet Shop guarda un registro por
// producto). Regresó = compró de esa área en los RESULT_WINDOW_DAYS
// siguientes; lo vendido cuenta cada venta una sola vez por tipo.
export function summarizeReminderResults(
  sends: ReminderSend[],
  sales: ResultSale[],
  windowDays = RESULT_WINDOW_DAYS
): Record<ReminderSend["kind"], ReminderResult> {
  const result = {
    CAFE_TE_EXTRANAMOS: { sent: 0, returned: 0, rate: 0, revenue: 0 },
    PET_SHOP_RESURTIDO: { sent: 0, returned: 0, rate: 0, revenue: 0 },
  };
  const unique = new Map<string, ReminderSend>();
  for (const s of sends) {
    const key = `${s.customerId}|${s.kind}|${Math.floor(s.at.getTime() / DAY_MS)}`;
    const prev = unique.get(key);
    if (!prev || s.at < prev.at) unique.set(key, s);
  }
  const salesByCustomer = new Map<string, ResultSale[]>();
  for (const sale of sales) {
    const list = salesByCustomer.get(sale.customerId) ?? [];
    list.push(sale);
    salesByCustomer.set(sale.customerId, list);
  }
  const counted = { CAFE_TE_EXTRANAMOS: new Set<string>(), PET_SHOP_RESURTIDO: new Set<string>() };
  for (const send of unique.values()) {
    const bucket = result[send.kind];
    bucket.sent += 1;
    const end = send.at.getTime() + windowDays * DAY_MS;
    const matching = (salesByCustomer.get(send.customerId) ?? []).filter(
      (sale) =>
        sale.at > send.at && sale.at.getTime() <= end && (send.kind === "CAFE_TE_EXTRANAMOS" ? sale.cafe : sale.pet)
    );
    if (matching.length === 0) continue;
    bucket.returned += 1;
    for (const sale of matching) {
      if (counted[send.kind].has(sale.id)) continue;
      counted[send.kind].add(sale.id);
      bucket.revenue += sale.total;
    }
  }
  for (const bucket of Object.values(result)) {
    bucket.revenue = Math.round(bucket.revenue * 100) / 100;
    bucket.rate = bucket.sent > 0 ? Math.round((bucket.returned / bucket.sent) * 100) : 0;
  }
  return result;
}
