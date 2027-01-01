// Horas pico y cajeros (Reportes → Horas pico). Reglas puras: la página
// manda las ventas ya en la zona de la sucursal (fecha y hora).

export const PEAK_HOURS_HREF = "/reportes/horas";
// Semanas completas: cada día de la semana cuenta las mismas veces.
export const PEAK_PERIODS = [28, 56, 91] as const;
// Con menos ventas en el periodo, los patrones todavía no son confiables
// para acomodar turnos.
export const MIN_SALES_FOR_STAFFING = 30;
export const WEEKDAYS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"] as const;
export const WEEKDAY_NAMES = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"] as const;

export type PeakSale = { dateKey: string; hour: number; total: number; employeeId: string | null; employeeName: string };

// 0 = lunes … 6 = domingo.
export function weekdayOf(dateKey: string) {
  const [y, m, d] = dateKey.split("-").map(Number);
  return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
}

export function hourLabel(hour: number) {
  return `${hour}:00`;
}

export function slotLabel(weekday: number, hour: number) {
  return `${WEEKDAY_NAMES[weekday]} de ${hour}:00 a ${hour + 1}:00`;
}

export type HeatCell = {
  weekday: number;
  hour: number;
  // Ventas contadas en el periodo.
  sales: number;
  revenue: number;
  // Cajeros distintos que cobraron, en promedio, cuando hubo ventas.
  cashiers: number;
  level: 0 | 1 | 2 | 3 | 4;
};

export type CashierStat = {
  employeeId: string | null;
  name: string;
  sales: number;
  revenue: number;
  averageTicket: number;
  // Horas (día + hora) en que cobró al menos una venta.
  activeHours: number;
  salesPerHour: number;
  // Parte de sus ventas que cayó en las horas pico.
  peakShare: number;
  topHours: number[];
};

const round1 = (n: number) => Math.round(n * 10) / 10;
const round2 = (n: number) => Math.round(n * 100) / 100;

function levelOf(value: number, max: number): HeatCell["level"] {
  if (value <= 0 || max <= 0) return 0;
  return Math.min(4, Math.max(1, Math.ceil((value / max) * 4))) as HeatCell["level"];
}

export function analyzePeakHours(sales: PeakSale[], days: number) {
  const weeks = Math.max(1, days / 7);
  const hours = sales.map((s) => s.hour);
  const firstHour = hours.length ? Math.min(...hours) : 8;
  const lastHour = hours.length ? Math.max(...hours) : 20;

  // Ventas, ingreso y cajeros por (día de la semana, hora); cajeros por
  // ocurrencia (fecha + hora) para promediar cuántos atendían.
  const cellSales = new Map<string, { sales: number; revenue: number }>();
  const occurrences = new Map<string, Set<string>>();
  for (const s of sales) {
    const key = `${weekdayOf(s.dateKey)}-${s.hour}`;
    const c = cellSales.get(key) ?? { sales: 0, revenue: 0 };
    c.sales += 1;
    c.revenue += s.total;
    cellSales.set(key, c);
    const occ = `${key}|${s.dateKey}`;
    const set = occurrences.get(occ) ?? new Set<string>();
    set.add(s.employeeId ?? "—");
    occurrences.set(occ, set);
  }
  const cashiersByCell = new Map<string, number[]>();
  for (const [occ, set] of occurrences) {
    const key = occ.split("|")[0];
    cashiersByCell.set(key, [...(cashiersByCell.get(key) ?? []), set.size]);
  }

  const raw: Omit<HeatCell, "level">[] = [];
  for (let weekday = 0; weekday < 7; weekday++) {
    for (let hour = firstHour; hour <= lastHour; hour++) {
      const key = `${weekday}-${hour}`;
      const c = cellSales.get(key) ?? { sales: 0, revenue: 0 };
      const counts = cashiersByCell.get(key) ?? [];
      raw.push({
        weekday,
        hour,
        sales: c.sales,
        revenue: round2(c.revenue),
        cashiers: counts.length ? round1(counts.reduce((a, b) => a + b, 0) / counts.length) : 0,
      });
    }
  }
  const max = Math.max(0, ...raw.map((c) => c.sales));
  const cells: HeatCell[] = raw.map((c) => ({ ...c, level: levelOf(c.sales, max) }));

  // Horas pico: las 5 franjas con más ventas.
  const peaks = cells
    .filter((c) => c.sales > 0)
    .sort((a, b) => b.sales - a.sales || a.weekday - b.weekday || a.hour - b.hour)
    .slice(0, 5);
  const peakKeys = new Set(peaks.map((p) => `${p.weekday}-${p.hour}`));

  // Reforzar: franjas fuertes (nivel 3–4) atendidas en promedio por una
  // sola persona.
  const reinforce = cells.filter((c) => c.level >= 3 && c.cashiers > 0 && c.cashiers < 1.5).sort((a, b) => b.sales - a.sales);

  const byDay = WEEKDAYS.map((_, weekday) => ({
    weekday,
    sales: cells.filter((c) => c.weekday === weekday).reduce((a, c) => a + c.sales, 0),
    revenue: round2(cells.filter((c) => c.weekday === weekday).reduce((a, c) => a + c.revenue, 0)),
  }));
  const byHour: { hour: number; sales: number }[] = [];
  for (let hour = firstHour; hour <= lastHour; hour++) {
    byHour.push({ hour, sales: cells.filter((c) => c.hour === hour).reduce((a, c) => a + c.sales, 0) });
  }
  const best = <T extends { sales: number }>(list: T[]) => list.reduce<T | null>((b, x) => (x.sales > 0 && (!b || x.sales > b.sales) ? x : b), null);

  // Por cajero.
  const byCashier = new Map<string, { name: string; employeeId: string | null; sales: number; revenue: number; slots: Set<string>; peak: number; hours: Map<number, number> }>();
  for (const s of sales) {
    const id = s.employeeId ?? "—";
    const c = byCashier.get(id) ?? { name: s.employeeName, employeeId: s.employeeId, sales: 0, revenue: 0, slots: new Set(), peak: 0, hours: new Map() };
    c.sales += 1;
    c.revenue += s.total;
    c.slots.add(`${s.dateKey}-${s.hour}`);
    if (peakKeys.has(`${weekdayOf(s.dateKey)}-${s.hour}`)) c.peak += 1;
    c.hours.set(s.hour, (c.hours.get(s.hour) ?? 0) + 1);
    byCashier.set(id, c);
  }
  const cashiers: CashierStat[] = [...byCashier.values()]
    .map((c) => ({
      employeeId: c.employeeId,
      name: c.name,
      sales: c.sales,
      revenue: round2(c.revenue),
      averageTicket: round2(c.revenue / c.sales),
      activeHours: c.slots.size,
      salesPerHour: round1(c.sales / c.slots.size),
      peakShare: Math.round((c.peak / c.sales) * 100),
      topHours: [...c.hours.entries()]
        .sort((a, b) => b[1] - a[1] || a[0] - b[0])
        .slice(0, 3)
        .map(([h]) => h),
    }))
    .sort((a, b) => b.sales - a.sales);

  return {
    totalSales: sales.length,
    salesPerWeek: round1(sales.length / weeks),
    firstHour,
    lastHour,
    cells,
    peaks,
    reinforce,
    bestDay: best(byDay),
    bestHour: best(byHour),
    byDay,
    cashiers,
  };
}
