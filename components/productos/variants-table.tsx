"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ChevronRight, Plus } from "lucide-react";
import type { RecipeOverviewProduct } from "@/lib/recipes";
import { formatCurrency } from "@/lib/utils";
import { withActionErrors } from "@/lib/action-result";
import { updateVariantsQuick as updateVariantsQuickAction } from "@/actions/recipes";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Alert } from "@/components/ui/alert";
import { useToast } from "@/components/ui/toast";
import { temperatureLabels } from "./enum-labels";
import { PetStockBadges } from "./pet-stock-badges";

const updateVariantsQuick = withActionErrors(updateVariantsQuickAction);

type Draft = { price: string; isActive: boolean };

function draftsOf(product: RecipeOverviewProduct): Record<string, Draft> {
  return Object.fromEntries(product.variants.map((v) => [v.id, { price: v.price.toFixed(2), isActive: v.isActive }]));
}

// Todas las variantes de un producto a la vez (dic 2026): el producto se ve
// como un solo objeto y el precio (y si está activa) de cada variante se
// cambia ahí mismo; "Abrir" lleva al detalle de una (receta, modificadores,
// código de barras, existencias).
export function VariantsTable({
  product,
  employeeId,
  onOpenVariant,
  onAddVariant,
}: {
  product: RecipeOverviewProduct;
  employeeId: string;
  onOpenVariant: (variantId: string) => void;
  onAddVariant: () => void;
}) {
  const router = useRouter();
  const notify = useToast();
  const [drafts, setDrafts] = useState<Record<string, Draft>>(() => draftsOf(product));
  // Al guardar/refrescar (o cambiar de producto) se toman los valores nuevos.
  useEffect(() => setDrafts(draftsOf(product)), [product]);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, startSaving] = useTransition();

  const isPet = product.variants.some((v) => v.stock);
  const changed = useMemo(
    () =>
      product.variants.filter((v) => {
        const d = drafts[v.id];
        return d && (Number(d.price) !== v.price || d.isActive !== v.isActive);
      }),
    [product.variants, drafts]
  );
  const invalid = changed.some((v) => !(Number(drafts[v.id].price) > 0));

  function save() {
    setError(null);
    startSaving(async () => {
      try {
        await updateVariantsQuick({
          employeeId,
          productId: product.id,
          variants: changed.map((v) => ({ variantId: v.id, price: Number(drafts[v.id].price), isActive: drafts[v.id].isActive })),
        });
        notify(changed.length === 1 ? "Variante actualizada." : `${changed.length} variantes actualizadas.`);
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudieron guardar los cambios.");
      }
    });
  }

  return (
    <Card>
      <CardContent className="flex flex-col gap-3 pt-4">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-semibold">
            {product.variants.length} {product.variants.length === 1 ? "variante" : "variantes"}
          </p>
          <Button type="button" variant="outline" className="h-11" onClick={onAddVariant}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Agregar variante
          </Button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[34rem] text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted-foreground">
                <th className="py-2 pr-3 font-medium">Variante</th>
                <th className="py-2 pr-3 font-medium">Precio</th>
                {isPet && <th className="py-2 pr-3 font-medium">Existencias</th>}
                <th className="py-2 pr-3 font-medium">Activa</th>
                <th className="py-2 font-medium">
                  <span className="sr-only">Detalle</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {product.variants.map((variant) => {
                const draft = drafts[variant.id] ?? { price: variant.price.toFixed(2), isActive: variant.isActive };
                // Con propiedades (Color, Tamaño…), sus valores; si no, talla y color.
                const details = [
                  variant.temperature ? temperatureLabels[variant.temperature] : null,
                  variant.sizeOz ? `${variant.sizeOz} oz` : null,
                  ...(product.variantProperties.length > 0
                    ? product.variantProperties.map((p, i) => (variant.propertyValues[i] ? `${p}: ${variant.propertyValues[i]}` : null))
                    : [variant.size, variant.color]),
                ].filter(Boolean);
                return (
                  <tr key={variant.id} className="border-b border-border last:border-0">
                    <td className="py-2 pr-3">
                      <p className="font-medium">{variant.name}</p>
                      {details.length > 0 && <p className="text-xs text-muted-foreground">{details.join(" · ")}</p>}
                      {isPet && (
                        <p className="font-mono text-xs text-muted-foreground">{variant.barcode ?? "Sin código"}</p>
                      )}
                    </td>
                    <td className="py-2 pr-3">
                      <div className="relative w-28">
                        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">$</span>
                        <Input
                          type="number"
                          min="0"
                          step="0.5"
                          inputMode="decimal"
                          aria-label={`Precio de ${variant.name}`}
                          value={draft.price}
                          onChange={(e) => setDrafts((prev) => ({ ...prev, [variant.id]: { ...draft, price: e.target.value } }))}
                          className="h-11 pl-6 tabular-nums"
                        />
                      </div>
                    </td>
                    {isPet && <td className="py-2 pr-3">{variant.stock ? <PetStockBadges variant={variant} /> : "—"}</td>}
                    <td className="py-2 pr-3">
                      <label className="flex h-11 items-center gap-2">
                        <input
                          type="checkbox"
                          className="h-5 w-5"
                          aria-label={`${variant.name} activa`}
                          checked={draft.isActive}
                          onChange={(e) => setDrafts((prev) => ({ ...prev, [variant.id]: { ...draft, isActive: e.target.checked } }))}
                        />
                      </label>
                    </td>
                    <td className="py-2 text-right">
                      <Button
                        type="button"
                        variant="ghost"
                        className="h-11"
                        onClick={() => onOpenVariant(variant.id)}
                        aria-label={`Abrir ${variant.name}`}
                      >
                        Abrir
                        <ChevronRight className="h-4 w-4" aria-hidden="true" />
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {error && <Alert variant="error">{error}</Alert>}
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" className="h-11" disabled={changed.length === 0 || invalid || isSaving} onClick={save}>
            {isSaving ? "Guardando…" : "Guardar cambios"}
          </Button>
          {changed.length > 0 && (
            <>
              <Button type="button" variant="ghost" className="h-11" disabled={isSaving} onClick={() => setDrafts(draftsOf(product))}>
                Descartar
              </Button>
              <p className="text-xs text-muted-foreground">
                {changed.length} sin guardar
                {changed.length === 1 && ` (antes ${formatCurrency(changed[0].price)})`}
              </p>
            </>
          )}
        </div>
        <p className="text-xs text-muted-foreground">
          {isPet
            ? "El código de barras, las existencias y los demás datos se editan al abrir cada variante."
            : "La receta, los modificadores y los demás datos se editan al abrir cada variante."}
        </p>
      </CardContent>
    </Card>
  );
}
