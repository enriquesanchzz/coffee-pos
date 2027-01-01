"use client";

import { useMemo } from "react";
import type { RecipeCostReportItem } from "@/lib/reports";
import { Select } from "@/components/ui/select";
import { SearchField } from "@/components/layout/search-field";
import { useUrlFilters } from "@/components/layout/use-url-filters";
import { temperatureLabels } from "@/components/productos/enum-labels";
import { cn, formatCurrency } from "@/lib/utils";
import { formatDateTime } from "@/lib/time";
import { matchesSearch } from "@/lib/search";
import { ScrollArea } from "./report-parts";

// Por debajo de este margen, la receta se marca.
const LOW_MARGIN_PERCENT = 50;

// Antes eran 100+ tarjetas en una sola columna sin forma de buscar ni
// ordenar (QA-026). Tabla con búsqueda y orden; el historial de costo de
// cada receta se despliega en su renglón.
export function RecetasTable({ items }: { items: RecipeCostReportItem[] }) {
  const [{ q: query, orden: sort }, setFilters] = useUrlFilters({ q: "", orden: "" });

  const rows = useMemo(() => {
    const filtered = items.filter((item) =>
      matchesSearch(query, item.productName, item.variantName, item.categoryName)
    );
    const sorted = [...filtered];
    if (sort === "margenAsc") sorted.sort((a, b) => a.marginPct - b.marginPct);
    if (sort === "margenDesc") sorted.sort((a, b) => b.marginPct - a.marginPct);
    if (sort === "costoDesc") sorted.sort((a, b) => b.currentCost - a.currentCost);
    return sorted;
  }, [items, query, sort]);

  return (
    <>
      <div className="flex flex-col gap-2 sm:flex-row">
        <SearchField className="sm:flex-1" label="Buscar receta" placeholder="Nombre o categoría" value={query} onChange={(q) => setFilters({ q })} />
        <Select
          className="h-12 rounded-2xl bg-card px-4 text-base sm:w-64"
          value={sort}
          onChange={(e) => setFilters({ orden: e.target.value })}
          aria-label="Ordenar por"
        >
          <option value="">Ordenar por nombre</option>
          <option value="margenAsc">Menor margen primero</option>
          <option value="margenDesc">Mayor margen primero</option>
          <option value="costoDesc">Mayor costo primero</option>
        </Select>
      </div>

      <ScrollArea label="Costo y margen de cada receta" className="rounded-2xl bg-card">
        <table className="w-full text-base">
          <caption className="sr-only">Costo y margen de cada receta</caption>
          <thead className="text-left text-sm text-muted-foreground">
            <tr>
              <th scope="col" className="px-4 py-3 font-medium">Receta</th>
              <th scope="col" className="px-3 py-2 text-right font-medium">Precio</th>
              <th scope="col" className="px-3 py-2 text-right font-medium">Costo</th>
              <th scope="col" className="px-3 py-2 text-right font-medium">Margen</th>
              <th scope="col" className="px-3 py-2 text-right font-medium">Margen %</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={5} className="px-3 py-4 text-muted-foreground">
                  Ninguna receta coincide.
                </td>
              </tr>
            )}
            {rows.map((item) => (
              <tr key={item.variantId} className="border-t border-border align-top">
                <th scope="row" className="min-w-40 px-4 py-3 text-left font-normal">
                  <p className="font-medium">
                    {item.productName} {item.variantName}
                    {item.temperature && ` · ${temperatureLabels[item.temperature]}`}
                  </p>
                  <p className="text-sm text-muted-foreground">{item.categoryName}</p>
                  {item.history.length > 0 && (
                    <details className="text-sm">
                      <summary className="inline-flex min-h-11 cursor-pointer items-center text-muted-foreground hover:text-foreground">
                        Historial de costo ({item.history.length})
                      </summary>
                      <ul className="mt-1 flex flex-col gap-0.5">
                        {item.history.map((entry) => (
                          <li key={entry.id} className="flex justify-between gap-3">
                            <span>{formatDateTime(entry.recordedAt)}</span>
                            <span className="text-muted-foreground">{entry.reason}</span>
                            <span>{formatCurrency(entry.totalCost)}</span>
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                </th>
                <td className="px-3 py-3 text-right tabular-nums">{formatCurrency(item.price)}</td>
                <td className="px-3 py-3 text-right tabular-nums">{formatCurrency(item.currentCost)}</td>
                <td className="px-3 py-3 text-right tabular-nums">{formatCurrency(item.margin)}</td>
                <td className={cn("px-3 py-3 text-right font-semibold tabular-nums", item.marginPct < LOW_MARGIN_PERCENT && "text-destructive")}>
                  {item.marginPct.toFixed(1)}%
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollArea>
    </>
  );
}
