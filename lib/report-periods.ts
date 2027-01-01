import { monthRange, shiftMonth } from "./expense-shared";

// Periodos de Reportes en botones. "30 días" es el periodo de siempre: el que
// pone resolveDateRange (lib/reports.ts) cuando la dirección no trae fechas.
export type ReportPeriod = { key: string; label: string; href: string; active: boolean };

export function reportPeriods({
  view,
  today,
  from,
  to,
  // La dirección trae fechas válidas.
  explicit,
}: {
  view: string;
  today: string;
  from: string;
  to: string;
  explicit: boolean;
}): { periods: ReportPeriod[]; custom: boolean } {
  const base = `/reportes?view=${view}`;
  const month = today.slice(0, 7);
  const ranges = [
    { key: "mes", label: "Este mes", from: monthRange(month).from, to: today },
    { key: "mes-pasado", label: "Mes pasado", ...monthRange(shiftMonth(month, -1)) },
  ];
  const chosen = explicit ? ranges.find((r) => r.from === from && r.to === to)?.key : "30";
  return {
    periods: [
      { key: "30", label: "30 días", href: base, active: chosen === "30" },
      ...ranges.map((r) => ({ key: r.key, label: r.label, href: `${base}&from=${r.from}&to=${r.to}`, active: chosen === r.key })),
    ],
    custom: chosen === undefined,
  };
}
