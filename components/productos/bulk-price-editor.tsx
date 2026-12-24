"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { BusinessUnit } from "@prisma/client";
import type { BulkPriceRow, PriceBatchView } from "@/lib/bulk-prices";
import {
  MAX_BULK_VARIANTS,
  ROUNDING_LABELS,
  applyPriceRule,
  describePriceRule,
  parsePriceRule,
  PriceRuleError,
  type PriceRounding,
  type PriceRuleMode,
} from "@/lib/bulk-prices-shared";
import { MIN_MARGIN_PERCENT, marginPercent } from "@/lib/catalog-quality-shared";
import { BUSINESS_UNIT_LABELS } from "@/lib/business-unit";
import { withActionErrors } from "@/lib/action-result";
import { applyBulkPriceChange as applyAction, revertPriceBatch as revertAction } from "@/actions/bulk-prices";
import { formatCurrency } from "@/lib/utils";
import { formatDateTime } from "@/lib/time";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useToast } from "@/components/ui/toast";

const applyBulkPriceChange = withActionErrors(applyAction);
const revertPriceBatch = withActionErrors(revertAction);

const MODES: { value: PriceRuleMode; label: string }[] = [
  { value: "PORCENTAJE", label: "Porcentaje" },
  { value: "MONTO", label: "Monto" },
  { value: "FIJO", label: "Precio fijo" },
];
const VALUE_LABELS: Record<PriceRuleMode, string> = {
  PORCENTAJE: "Porcentaje (usa − para bajar)",
  MONTO: "Monto en pesos (usa − para bajar)",
  FIJO: "Precio nuevo ($)",
};
const ROUNDINGS = Object.keys(ROUNDING_LABELS) as PriceRounding[];

type Tax = { taxMode: string; taxRatePercent: number };

export function BulkPriceEditor({
  rows,
  batches,
  employeeId,
  tax,
}: {
  rows: BulkPriceRow[];
  batches: PriceBatchView[];
  employeeId: string;
  tax: Tax;
}) {
  const router = useRouter();
  const notify = useToast();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [unit, setUnit] = useState<BusinessUnit | "">("");
  const [categoryId, setCategoryId] = useState("");
  const [query, setQuery] = useState("");
  // Variantes quitadas a mano de la selección (por omisión van todas las filtradas).
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [mode, setMode] = useState<PriceRuleMode>("PORCENTAJE");
  const [value, setValue] = useState("");
  const [rounding, setRounding] = useState<PriceRounding>("NINGUNO");
  const [confirming, setConfirming] = useState(false);
  const [revertId, setRevertId] = useState<string | null>(null);

  const categories = useMemo(() => {
    const map = new Map<string, { id: string; name: string; unit: BusinessUnit }>();
    for (const r of rows) map.set(r.categoryId, { id: r.categoryId, name: r.categoryName, unit: r.businessUnit });
    return [...map.values()].filter((c) => !unit || c.unit === unit).sort((a, b) => a.name.localeCompare(b.name, "es"));
  }, [rows, unit]);

  const filtered = useMemo(() => {
    const q = query.trim().toLocaleLowerCase("es");
    return rows.filter(
      (r) =>
        (!unit || r.businessUnit === unit) &&
        (!categoryId || r.categoryId === categoryId) &&
        (!q || `${r.productName} ${r.variantName}`.toLocaleLowerCase("es").includes(q))
    );
  }, [rows, unit, categoryId, query]);

  const rule = useMemo(() => {
    if (value.trim() === "") return { rule: null, problem: null };
    try {
      return { rule: parsePriceRule({ mode, value, rounding }), problem: null };
    } catch (err) {
      return { rule: null, problem: err instanceof PriceRuleError ? err.message : "Regla inválida." };
    }
  }, [mode, value, rounding]);

  const preview = filtered.map((r) => {
    const selected = !excluded.has(r.variantId);
    const next = rule.rule ? applyPriceRule(r.price, rule.rule) : null;
    const margin = next !== null ? marginPercent(next, r.cost ?? 0, tax) : null;
    return { ...r, selected, next, margin: r.cost ? margin : null };
  });
  const selected = preview.filter((p) => p.selected);
  const changing = selected.filter((p) => p.next !== null && p.next !== p.price);
  const lowMargin = changing.filter((p) => p.margin !== null && p.margin < MIN_MARGIN_PERCENT);
  const allSelected = filtered.length > 0 && selected.length === filtered.length;

  function toggle(id: string, on: boolean) {
    setExcluded((prev) => {
      const next = new Set(prev);
      if (on) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAll(on: boolean) {
    setExcluded((prev) => {
      const next = new Set(prev);
      for (const r of filtered) {
        if (on) next.delete(r.variantId);
        else next.add(r.variantId);
      }
      return next;
    });
  }

  function apply() {
    if (!rule.rule) return;
    const r = rule.rule;
    setConfirming(false);
    setError(null);
    startTransition(async () => {
      try {
        const res = await applyBulkPriceChange({ employeeId, variantIds: changing.map((p) => p.variantId), rule: r });
        notify(`${res.changed} ${res.changed === 1 ? "precio cambiado" : "precios cambiados"}.`);
        setValue("");
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo guardar.");
      }
    });
  }

  function revert(batchId: string) {
    setRevertId(null);
    setError(null);
    startTransition(async () => {
      try {
        const res = await revertPriceBatch({ employeeId, batchId });
        notify(
          `${res.reverted} ${res.reverted === 1 ? "precio volvió" : "precios volvieron"} a su valor anterior${
            res.skipped
              ? `; ${res.skipped} ${res.skipped === 1 ? "se dejó porque se cambió" : "se dejaron porque se cambiaron"} después`
              : ""
          }.`
        );
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo deshacer.");
      }
    });
  }

  const revertBatch = batches.find((b) => b.id === revertId) ?? null;

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle as="h2">1. Elige los productos</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-3">
          <div className="flex flex-col gap-1">
            <Label htmlFor="precios-negocio">Negocio</Label>
            <Select
              id="precios-negocio"
              value={unit}
              onChange={(e) => {
                setUnit(e.target.value as BusinessUnit | "");
                setCategoryId("");
              }}
            >
              <option value="">Todos</option>
              {(Object.keys(BUSINESS_UNIT_LABELS) as BusinessUnit[]).map((u) => (
                <option key={u} value={u}>
                  {BUSINESS_UNIT_LABELS[u]}
                </option>
              ))}
            </Select>
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="precios-categoria">Categoría</Label>
            <Select id="precios-categoria" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              <option value="">Todas</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="precios-buscar">Buscar</Label>
            <Input id="precios-buscar" placeholder="Nombre del producto" value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle as="h2">2. Cómo cambia el precio</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <SegmentedControl label="Tipo de cambio" options={MODES} value={mode} onChange={setMode} />
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1">
              <Label htmlFor="precios-valor">{VALUE_LABELS[mode]}</Label>
              <Input
                id="precios-valor"
                inputMode="decimal"
                placeholder={mode === "PORCENTAJE" ? "ej. 10 o -15" : mode === "MONTO" ? "ej. 20 o -10" : "ej. 99"}
                value={value}
                onChange={(e) => setValue(e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="precios-redondeo">Redondeo</Label>
              <Select id="precios-redondeo" value={rounding} onChange={(e) => setRounding(e.target.value as PriceRounding)}>
                {ROUNDINGS.map((r) => (
                  <option key={r} value={r}>
                    {ROUNDING_LABELS[r]}
                  </option>
                ))}
              </Select>
            </div>
          </div>
          {rule.problem && <Alert variant="error">{rule.problem}</Alert>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle as="h2">3. Revisa y aplica</CardTitle>
          <p className="text-sm text-muted-foreground" data-testid="precios-resumen">
            {filtered.length === 0
              ? "Ningún producto con esos filtros."
              : rule.rule
                ? `${changing.length} de ${selected.length} ${selected.length === 1 ? "precio elegido cambia" : "precios elegidos cambian"} (${describePriceRule(rule.rule)}).`
                : `${selected.length} ${selected.length === 1 ? "precio elegido" : "precios elegidos"}. Escribe la regla para ver los precios nuevos.`}
          </p>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {lowMargin.length > 0 && (
            <Alert variant="warning">
              {lowMargin.length === 1 ? "1 precio queda" : `${lowMargin.length} precios quedan`} con margen menor a {MIN_MARGIN_PERCENT}%
              {lowMargin.some((p) => (p.margin ?? 0) < 0) ? " (alguno por debajo del costo)" : ""}. Revisa las filas marcadas.
            </Alert>
          )}
          {selected.length > MAX_BULK_VARIANTS && (
            <Alert variant="error">Puedes cambiar hasta {MAX_BULK_VARIANTS} precios a la vez; filtra un poco más.</Alert>
          )}
          {error && <Alert variant="error">{error}</Alert>}
          {filtered.length > 0 && (
            <div className="max-h-[28rem] overflow-auto rounded-md border border-border">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-muted text-left">
                  <tr>
                    <th className="w-10 px-2 py-2">
                      <input
                        type="checkbox"
                        aria-label="Elegir todos"
                        checked={allSelected}
                        onChange={(e) => toggleAll(e.target.checked)}
                      />
                    </th>
                    <th className="px-2 py-2">Producto</th>
                    <th className="px-2 py-2 text-right">Actual</th>
                    <th className="px-2 py-2 text-right">Nuevo</th>
                    <th className="px-2 py-2 text-right">Margen</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.map((p) => {
                    const low = p.selected && p.next !== null && p.margin !== null && p.margin < MIN_MARGIN_PERCENT;
                    return (
                      <tr
                        key={p.variantId}
                        className={low ? "border-t border-border bg-destructive/10" : "border-t border-border"}
                        data-testid="precio-fila"
                      >
                        <td className="px-2 py-1.5">
                          <input
                            type="checkbox"
                            aria-label={`Elegir ${p.productName} ${p.variantName}`}
                            checked={p.selected}
                            onChange={(e) => toggle(p.variantId, e.target.checked)}
                          />
                        </td>
                        <td className="px-2 py-1.5">
                          <span className="font-medium">{p.productName}</span>{" "}
                          <span className="text-muted-foreground">{p.variantName}</span>
                          <span className="block text-xs text-muted-foreground">{p.categoryName}</span>
                        </td>
                        <td className="px-2 py-1.5 text-right tabular-nums">{formatCurrency(p.price)}</td>
                        <td className="px-2 py-1.5 text-right font-semibold tabular-nums">
                          {p.selected && p.next !== null && p.next !== p.price ? formatCurrency(p.next) : "—"}
                        </td>
                        <td className="px-2 py-1.5 text-right tabular-nums">
                          {p.selected && p.margin !== null ? `${p.margin.toLocaleString("es-MX")}%` : "—"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <div>
            <Button
              type="button"
              className="h-11"
              disabled={isPending || !rule.rule || changing.length === 0 || selected.length > MAX_BULK_VARIANTS}
              onClick={() => setConfirming(true)}
            >
              {changing.length > 0 ? `Cambiar ${changing.length} ${changing.length === 1 ? "precio" : "precios"}` : "Cambiar precios"}
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle as="h2">Cambios recientes</CardTitle>
          <p className="text-sm text-muted-foreground">
            Deshacer regresa cada precio a su valor anterior, salvo los que se cambiaron después.
          </p>
        </CardHeader>
        <CardContent>
          {batches.length === 0 ? (
            <p className="text-sm text-muted-foreground">Aún no hay cambios en lote.</p>
          ) : (
            <ul className="flex flex-col gap-2" aria-label="Cambios en lote">
              {batches.map((b) => (
                <li
                  key={b.id}
                  aria-label={`Cambio ${b.description}`}
                  className="flex flex-wrap items-start justify-between gap-2 rounded-md border border-border p-3 text-sm"
                >
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 font-medium">
                      {b.description} · {b.count} {b.count === 1 ? "precio" : "precios"}
                      {b.revertedAt && <Badge variant="outline">Deshecho</Badge>}
                    </p>
                    <p className="text-muted-foreground">
                      {formatDateTime(b.createdAt)}
                      {b.createdBy ? ` · ${b.createdBy}` : ""}
                      {b.revertedAt ? ` · deshecho ${formatDateTime(b.revertedAt)}${b.revertedBy ? ` por ${b.revertedBy}` : ""}` : ""}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {b.sample
                        .map((s) => `${s.productName} ${s.variantName}: ${formatCurrency(s.oldPrice)} → ${formatCurrency(s.newPrice)}`)
                        .join(" · ")}
                      {b.count > b.sample.length ? " · …" : ""}
                    </p>
                  </div>
                  {!b.revertedAt && (
                    <Button type="button" size="sm" variant="outline" disabled={isPending} onClick={() => setRevertId(b.id)}>
                      Deshacer
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <ConfirmDialog
        open={confirming}
        title={`¿Cambiar ${changing.length} ${changing.length === 1 ? "precio" : "precios"}?`}
        message={
          <>
            {rule.rule ? describePriceRule(rule.rule) : ""}. Cambia en caja y en la tienda en línea al momento; los pedidos en línea
            abiertos conservan el precio con el que se pidieron. Puedes deshacerlo desde Cambios recientes.
          </>
        }
        confirmLabel="Cambiar precios"
        onCancel={() => setConfirming(false)}
        onConfirm={apply}
      />
      <ConfirmDialog
        open={revertBatch !== null}
        title="¿Deshacer este cambio?"
        message={revertBatch ? `${revertBatch.description} · ${revertBatch.count} ${revertBatch.count === 1 ? "precio" : "precios"}.` : ""}
        confirmLabel="Deshacer"
        onCancel={() => setRevertId(null)}
        onConfirm={() => revertId && revert(revertId)}
      />
    </div>
  );
}
