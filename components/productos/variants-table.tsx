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

type Draft = { price: string; cost: string; isActive: boolean };
type Variant = RecipeOverviewProduct["variants"][number];

const draftOf = (v: Variant): Draft => ({
  price: v.price.toFixed(2),
  cost: v.cost === null ? "" : String(v.cost),
  isActive: v.isActive,
});

function draftsOf(product: RecipeOverviewProduct): Record<string, Draft> {
  return Object.fromEntries(product.variants.map((v) => [v.id, draftOf(v)]));
}

// Borrar un costo ya guardado también cuenta (y no se deja guardar vacío).
const costChanged = (v: Variant, d: Draft) => (d.cost.trim() === "" ? v.cost !== null : Number(d.cost) !== v.cost);

// Todas las variantes de un producto a la vez (dic 2026): el producto se ve
// como un solo objeto y el precio, el costo por pieza (Pet Shop) y si está
// activa cada variante se cambian ahí mismo; "Abrir" lleva al detalle de una (receta, modificadores,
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
        return d && (Number(d.price) !== v.price || d.isActive !== v.isActive || costChanged(v, d));
      }),
    [product.variants, drafts]
  );
  const invalid = changed.some((v) => {
    const d = drafts[v.id];
    return !(Number(d.price) > 0) || (costChanged(v, d) && !(Number(d.cost) > 0));
  });

  function save() {
    setError(null);
    startSaving(async () => {
      try {
        await updateVariantsQuick({
          employeeId,
          productId: product.id,
          variants: changed.map((v) => {
            const d = drafts[v.id];
            return {
              variantId: v.id,
              price: Number(d.price),
              isActive: d.isActive,
              ...(costChanged(v, d) ? { cost: Number(d.cost) } : {}),
            };
          }),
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
          <table className="w-full text-sm max-md:block md:min-w-[34rem]">
            {/* En celular cada variante es un bloque y cada dato lleva su nombre. */}
            <thead className="max-md:hidden">
              <tr className="border-b border-border text-left text-xs text-muted-foreground">
                <th className="py-2 pr-3 font-medium">Variante</th>
                <th className="py-2 pr-3 font-medium">Precio</th>
                {isPet && <th className="py-2 pr-3 font-medium">Costo</th>}
                {isPet && <th className="py-2 pr-3 font-medium">Existencias</th>}
                <th className="py-2 pr-3 font-medium">Activa</th>
                <th className="py-2 font-medium">
                  <span className="sr-only">Detalle</span>
                </th>
              </tr>
            </thead>
            <tbody className="max-md:block">
              {product.variants.map((variant) => {
                const draft = drafts[variant.id] ?? draftOf(variant);
                // Con propiedades (Color, Tamaño…), sus valores; si no, talla y color.
                const details = [
                  variant.temperature ? temperatureLabels[variant.temperature] : null,
                  variant.sizeOz ? `${variant.sizeOz} oz` : null,
                  ...(product.variantProperties.length > 0
                    ? product.variantProperties.map((p, i) => (variant.propertyValues[i] ? `${p}: ${variant.propertyValues[i]}` : null))
                    : [variant.size, variant.color]),
                ].filter(Boolean);
                return (
                  <tr
                    key={variant.id}
                    className="border-b border-border last:border-0 max-md:grid max-md:grid-cols-2 max-md:items-end max-md:gap-x-3 max-md:py-2"
                  >
                    <td className="py-2 pr-3 max-md:col-span-2">
                      <p className="font-medium">{variant.name}</p>
                      {details.length > 0 && <p className="text-xs text-muted-foreground">{details.join(" · ")}</p>}
                      {isPet && (
                        <p className="font-mono text-xs text-muted-foreground">{variant.barcode ?? "Sin código"}</p>
                      )}
                    </td>
                    <td className="py-2 pr-3 max-md:pr-0">
                      <MobileLabel>Precio</MobileLabel>
                      <div className="relative w-28 max-md:w-full">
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
                    {isPet && (
                      <td className="py-2 pr-3 max-md:pr-0">
                        <MobileLabel>Costo</MobileLabel>
                        {variant.stock ? (
                          <div className="relative w-28 max-md:w-full">
                            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">$</span>
                            <Input
                              type="number"
                              min="0"
                              step="0.5"
                              inputMode="decimal"
                              placeholder="Sin costo"
                              aria-label={`Costo de ${variant.name}`}
                              value={draft.cost}
                              onChange={(e) => setDrafts((prev) => ({ ...prev, [variant.id]: { ...draft, cost: e.target.value } }))}
                              className="h-11 pl-6 tabular-nums"
                            />
                          </div>
                        ) : (
                          "—"
                        )}
                      </td>
                    )}
                    {isPet && (
                      <td className="py-2 pr-3 max-md:col-span-2">
                        <MobileLabel>Existencias</MobileLabel>
                        {variant.stock ? <PetStockBadges variant={variant} /> : "—"}
                      </td>
                    )}
                    <td className="py-2 pr-3">
                      <label className="flex h-11 items-center gap-2">
                        <input
                          type="checkbox"
                          className="h-5 w-5"
                          aria-label={`${variant.name} activa`}
                          checked={draft.isActive}
                          onChange={(e) => setDrafts((prev) => ({ ...prev, [variant.id]: { ...draft, isActive: e.target.checked } }))}
                        />
                        <span className="md:hidden" aria-hidden="true">
                          Activa
                        </span>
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
                {changed.length === 1 && Number(drafts[changed[0].id].price) !== changed[0].price && ` (antes ${formatCurrency(changed[0].price)})`}
              </p>
            </>
          )}
        </div>
        <p className="text-xs text-muted-foreground">
          {isPet
            ? "El costo es por pieza. El código de barras, las existencias y los demás datos se editan al abrir cada variante."
            : "La receta, los modificadores y los demás datos se editan al abrir cada variante."}
        </p>
      </CardContent>
    </Card>
  );
}

// Nombre del dato en celular, donde la tabla no lleva encabezados.
function MobileLabel({ children }: { children: string }) {
  return (
    <span className="mb-1 block text-xs text-muted-foreground md:hidden" aria-hidden="true">
      {children}
    </span>
  );
}
