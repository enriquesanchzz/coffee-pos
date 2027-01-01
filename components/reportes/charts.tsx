"use client";

import { useId, useState } from "react";
import { cn } from "@/lib/utils";
import { ScrollArea } from "./report-parts";

// Gráficas de Reportes, hechas con HTML/CSS y los tokens del tema (claro y
// oscuro, acento de Apariencia). Una sola serie por gráfica: sin leyenda, el
// título dice qué se grafica. Reglas (skill dataviz): barras de máx. 24 px
// con la punta redondeada y la base recta, 2 px de aire entre barras,
// cuadrícula de 1 px que no compite, valores en el tooltip y una tabla con
// los mismos datos (el tooltip nunca es el único camino a un número).

export type ColumnPoint = {
  key: string;
  // Etiqueta del eje (corta: "13", "02 dic").
  label: string;
  // Encabezado del tooltip y de la tabla ("13:00", "martes 2 de diciembre").
  title: string;
  value: number;
  // Segunda línea del tooltip ("12 ventas").
  detail?: string;
};

const compactCurrency = new Intl.NumberFormat("es-MX", {
  style: "currency",
  currency: "MXN",
  notation: "compact",
  maximumFractionDigits: 1,
});
const fullCurrency = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });

// Escala "limpia": 0, paso, 2·paso… con paso 1/2/2.5/5 × 10^n.
function niceTicks(max: number, count = 4) {
  if (max <= 0) return [0, 1];
  const raw = max / count;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * magnitude).find((s) => s >= raw) ?? 10 * magnitude;
  const top = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let v = 0; v <= top + step / 2; v += step) ticks.push(Math.round(v * 100) / 100);
  return ticks;
}

function axisMoney(value: number, max: number) {
  return max >= 10_000 ? compactCurrency.format(value) : fullCurrency.format(value).replace(/\.00$/, "");
}

export function ColumnChart({
  points,
  label,
  description,
  highlightKey,
  highlightLabel,
  emptyText = "No hay ventas en este periodo.",
  unit = "money",
  className,
}: {
  points: ColumnPoint[];
  // "count": cantidades (visitas) en vez de pesos.
  unit?: "money" | "count";
  // Nombre accesible de la gráfica.
  label: string;
  // Lo que dice la gráfica, para lector de pantalla.
  description?: string;
  // Énfasis: esta columna en el acento y las demás en gris (p. ej. la hora pico).
  highlightKey?: string;
  // Rótulo directo sobre la columna resaltada ("Pico").
  highlightLabel?: string;
  emptyText?: string;
  className?: string;
}) {
  const descriptionId = useId();
  const [active, setActive] = useState<number | null>(null);
  const max = Math.max(0, ...points.map((p) => p.value));
  const full = (v: number) => (unit === "count" ? v.toLocaleString("es-MX") : fullCurrency.format(v));
  const axis = (v: number, top: number) => (unit === "count" ? v.toLocaleString("es-MX") : axisMoney(v, top));
  if (points.length === 0 || max === 0) return <p className="text-sm text-muted-foreground">{emptyText}</p>;

  const ticks = niceTicks(max);
  const top = ticks[ticks.length - 1];
  // Etiquetas del eje sin encimarse: a lo más ~12 (~5 en celular).
  const every = Math.max(1, Math.ceil(points.length / 12));
  const everyNarrow = Math.max(1, Math.ceil(points.length / 5));
  const activePoint = active !== null ? points[active] : null;

  return (
    <div className={cn("flex flex-col gap-2 pt-2", className)}>
      <div className="flex gap-2">
        {/* Eje Y */}
        <div className="relative h-48 w-14 flex-shrink-0 text-right text-[11px] tabular-nums text-muted-foreground" aria-hidden="true">
          {ticks.map((t) => (
            <span key={t} className="absolute right-0 -translate-y-1/2" style={{ bottom: `${(t / top) * 100}%` }}>
              {axis(t, top)}
            </span>
          ))}
        </div>

        <div className="relative min-w-0 flex-1">
          <div className="relative h-48">
          {/* Cuadrícula */}
          <div className="pointer-events-none absolute inset-0" aria-hidden="true">
            {ticks.map((t) => (
              <div key={t} className="absolute inset-x-0 border-t border-border" style={{ bottom: `${(t / top) * 100}%` }} />
            ))}
          </div>

          {description && (
            <p id={descriptionId} hidden>
              {description}
            </p>
          )}
          <div role="list" aria-label={label} aria-describedby={description ? descriptionId : undefined} className="relative flex h-48 items-end gap-[2px]" onMouseLeave={() => setActive(null)}>
            {points.map((p, i) => {
              const emphasized = highlightKey === undefined || highlightKey === p.key;
              const height = (p.value / top) * 100;
              return (
                <div
                  key={p.key}
                  role="listitem"
                  tabIndex={0}
                  aria-label={`${p.title}: ${full(p.value)}${p.detail ? `, ${p.detail}` : ""}`}
                  onMouseEnter={() => setActive(i)}
                  onFocus={() => setActive(i)}
                  onBlur={() => setActive(null)}
                  // El área de toque es toda la franja, no solo la barra.
                  className="group relative flex h-full min-w-0 flex-1 cursor-default items-end justify-center outline-none focus-visible:bg-muted/60"
                >
                  {highlightKey === p.key && highlightLabel && (
                    <span
                      className="absolute -translate-y-full whitespace-nowrap pb-1 text-[11px] font-semibold text-foreground"
                      style={{ bottom: `${height}%` }}
                    >
                      {highlightLabel}
                    </span>
                  )}
                  <div
                    className={cn(
                      "w-full max-w-6 rounded-t-[4px] transition-opacity",
                      emphasized ? "bg-primary dark:bg-nav-active" : "bg-muted-foreground/35",
                      active !== null && active !== i && "opacity-60"
                    )}
                    style={{ height: `${Math.max(height, p.value > 0 ? 1 : 0)}%` }}
                  />
                </div>
              );
            })}
          </div>

          </div>

          {activePoint && active !== null && (
            <div
              role="status"
              className="pointer-events-none absolute top-0 z-10 -translate-x-1/2 whitespace-nowrap rounded-md border border-border bg-background px-3 py-2 text-xs shadow-md"
              style={{ left: `${Math.min(88, Math.max(12, ((active + 0.5) / points.length) * 100))}%` }}
            >
              <p className="text-sm font-semibold tabular-nums">{full(activePoint.value)}</p>
              <p className="text-muted-foreground">{activePoint.title}</p>
              {activePoint.detail && <p className="text-muted-foreground">{activePoint.detail}</p>}
            </div>
          )}

          {/* Eje X */}
          <div className="mt-1 flex gap-[2px] text-[11px] text-muted-foreground" aria-hidden="true">
            {points.map((p, i) => (
              <span
                key={p.key}
                className={cn(
                  "min-w-0 flex-1 overflow-visible whitespace-nowrap text-center",
                  // Celular: solo las de everyNarrow; desde sm: solo las de every.
                  i % everyNarrow === 0 ? "visible" : "invisible",
                  i % every === 0 ? "sm:visible" : "sm:invisible"
                )}
              >
                {i % every === 0 || i % everyNarrow === 0 ? p.label : ""}
              </span>
            ))}
          </div>
        </div>
      </div>

      <DataTable
        label={label}
        headers={["", unit === "count" ? "Visitas" : "Vendido", ""]}
        rows={points.map((p) => [p.title, full(p.value), p.detail ?? ""])}
      />
    </div>
  );
}

export type BarItem = {
  key: string;
  name: string;
  value: number;
  // Cifra principal del renglón (si no, el valor en pesos).
  figure?: string;
  // Texto secundario bajo el nombre ("12 ventas · 34%").
  detail?: string;
};

// Barras horizontales ordenadas, de mayor a menor, un solo tono: comparar
// partes (productos, canales, métodos de pago). Cada renglón trae su cifra,
// así que no hace falta tooltip; la barra va debajo y es solo apoyo visual.
export function BarList({ items, label, emptyText = "No hay ventas en este periodo." }: { items: BarItem[]; label: string; emptyText?: string }) {
  const max = Math.max(0, ...items.map((i) => i.value));
  if (items.every((i) => i.value === 0)) return <p className="text-base text-muted-foreground">{emptyText}</p>;
  return (
    <ul aria-label={label} className="flex flex-col gap-3">
      {items.map((item) => (
        <li key={item.key} className="flex flex-col gap-1 text-base">
          <span className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 break-words font-medium">{item.name}</span>
            <span className="flex-shrink-0 font-semibold tabular-nums">{item.figure ?? fullCurrency.format(item.value)}</span>
          </span>
          {item.detail && <span className="text-sm text-muted-foreground">{item.detail}</span>}
          <span className="block h-2 overflow-hidden rounded-full bg-muted" aria-hidden="true">
            <span
              className="block h-full rounded-full bg-primary dark:bg-nav-active"
              style={{ width: `${item.value > 0 ? Math.max((item.value / max) * 100, 1) : 0}%` }}
            />
          </span>
        </li>
      ))}
    </ul>
  );
}

// Los mismos datos como tabla (accesible y para leer cifras exactas).
function DataTable({ label, headers, rows }: { label: string; headers: string[]; rows: string[][] }) {
  return (
    <details className="text-sm">
      <summary className="inline-flex min-h-11 cursor-pointer items-center text-muted-foreground hover:text-foreground">
        Ver como tabla
      </summary>
      <ScrollArea label={`${label} en tabla`} className="max-h-72">
        <table className="w-full text-left">
          <thead>
            <tr className="border-b border-border text-xs text-muted-foreground">
              {headers.map((h, i) => (
                <th key={i} className={cn("py-1 pr-3 font-medium", i > 0 && "text-right")}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, r) => (
              <tr key={r} className="border-b border-border last:border-0">
                {row.map((cell, c) => (
                  <td key={c} className={cn("py-1 pr-3", c > 0 && "text-right tabular-nums")}>
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollArea>
    </details>
  );
}
