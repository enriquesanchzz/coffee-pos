"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeftRight } from "lucide-react";
import type { RecipeOverviewProduct } from "@/lib/recipes";
import {
  PROPERTIES_MAX,
  PROPERTY_NAME_MAX,
  PROPERTY_SUGGESTIONS,
  PROPERTY_VALUE_MAX,
  duplicateCombination,
  normalizeProperties,
  remapPropertyValues,
  seedPropertyValue,
  variantNameFromValues,
} from "@/lib/variant-properties-shared";
import { withActionErrors } from "@/lib/action-result";
import { setProductVariantProperties as setPropertiesAction } from "@/actions/recipes";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert } from "@/components/ui/alert";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

const setProductVariantProperties = withActionErrors(setPropertiesAction);

type Values = Record<string, string[]>;

function initialValues(product: RecipeOverviewProduct): Values {
  return Object.fromEntries(
    product.variants.map((v) => [
      v.id,
      product.variantProperties.map((p, i) => v.propertyValues[i] ?? seedPropertyValue(p, v)),
    ])
  );
}

// En qué cambian las variantes de un producto ya creado (Color, Tamaño…,
// hasta 2) y el valor de cada variante. Al guardar, el nombre de cada
// variante se arma de sus valores ("Rojo · Chico").
export function VariantPropertiesCard({ product, employeeId }: { product: RecipeOverviewProduct; employeeId: string }) {
  const router = useRouter();
  const notify = useToast();
  const [editing, setEditing] = useState(false);
  const [properties, setProperties] = useState<string[]>(product.variantProperties);
  const [values, setValues] = useState<Values>(() => initialValues(product));
  const [custom, setCustom] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSaving, startSaving] = useTransition();

  // Otro producto o datos nuevos tras guardar: se parte de lo guardado.
  useEffect(() => {
    setEditing(false);
    setProperties(product.variantProperties);
    setValues(initialValues(product));
    setCustom("");
    setError(null);
  }, [product]);

  function changeProperties(next: string[]) {
    setValues((prev) =>
      Object.fromEntries(
        product.variants.map((v) => {
          const kept = remapPropertyValues(properties, next, prev[v.id] ?? []);
          // Una propiedad nueva Talla/Color arranca con lo que ya tenía la variante.
          return [v.id, next.map((p, i) => kept[i] || seedPropertyValue(p, v))];
        })
      )
    );
    setProperties(next);
  }

  function toggle(property: string) {
    changeProperties(
      properties.includes(property) ? properties.filter((p) => p !== property) : [...properties, property].slice(0, PROPERTIES_MAX)
    );
  }

  function addCustom() {
    try {
      const [p] = normalizeProperties([custom]);
      if (p && !properties.some((x) => x.toLowerCase() === p.toLowerCase())) toggle(p);
      setCustom("");
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Nombre no válido.");
    }
  }

  const rowValues = (id: string) => properties.map((_, i) => values[id]?.[i] ?? "");
  const missing = properties.length > 0 && product.variants.some((v) => rowValues(v.id).some((x) => !x.trim()));
  const duplicate = properties.length > 0 ? duplicateCombination(product.variants.map((v) => rowValues(v.id))) : null;

  function save() {
    setError(null);
    startSaving(async () => {
      try {
        await setProductVariantProperties({
          employeeId,
          productId: product.id,
          properties,
          variants: product.variants.map((v) => ({ variantId: v.id, values: rowValues(v.id) })),
        });
        notify("Propiedades guardadas.");
        setEditing(false);
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudieron guardar las propiedades.");
      }
    });
  }

  function cancel() {
    setEditing(false);
    setProperties(product.variantProperties);
    setValues(initialValues(product));
    setError(null);
  }

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">Propiedades de las variantes</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {!editing ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">
              {product.variantProperties.length > 0
                ? `Cambian en ${product.variantProperties.join(" y ")}.`
                : "Sin propiedades: cada variante lleva un nombre libre."}
            </p>
            <Button type="button" variant="outline" className="h-11" onClick={() => setEditing(true)}>
              Cambiar propiedades
            </Button>
          </div>
        ) : (
          <>
            <fieldset className="flex flex-col gap-2">
              <legend className="text-sm font-medium">¿En qué cambian? (hasta {PROPERTIES_MAX})</legend>
              <div className="flex flex-wrap gap-2" role="group" aria-label="Propiedades del producto">
                {[...new Set([...PROPERTY_SUGGESTIONS, ...product.variantProperties, ...properties])].map((p) => {
                  const on = properties.includes(p);
                  return (
                    <button
                      key={p}
                      type="button"
                      aria-pressed={on}
                      disabled={!on && properties.length >= PROPERTIES_MAX}
                      onClick={() => toggle(p)}
                      className={cn(
                        "min-h-9 rounded-full border px-3 text-sm disabled:opacity-40",
                        on ? "border-primary bg-primary text-primary-foreground" : "border-border hover:bg-muted"
                      )}
                    >
                      {p}
                    </button>
                  );
                })}
              </div>
              <div className="flex flex-wrap items-end gap-2">
                {properties.length < PROPERTIES_MAX && (
                  <>
                    <div className="flex flex-col gap-1">
                      <Label htmlFor={`otra-propiedad-${product.id}`} className="text-xs">
                        Otra
                      </Label>
                      <Input
                        id={`otra-propiedad-${product.id}`}
                        className="h-9 w-40"
                        maxLength={PROPERTY_NAME_MAX}
                        placeholder="ej. Diseño"
                        value={custom}
                        onChange={(e) => setCustom(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            addCustom();
                          }
                        }}
                      />
                    </div>
                    <Button type="button" variant="outline" size="sm" className="h-9" disabled={!custom.trim()} onClick={addCustom}>
                      Agregar
                    </Button>
                  </>
                )}
                {properties.length === 2 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-9"
                    onClick={() => changeProperties([properties[1], properties[0]])}
                  >
                    <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
                    Invertir orden
                  </Button>
                )}
              </div>
            </fieldset>

            {properties.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[30rem] text-sm">
                  <thead>
                    <tr className="border-b border-border text-left text-xs text-muted-foreground">
                      <th className="py-2 pr-3 font-medium">Variante</th>
                      {properties.map((p) => (
                        <th key={p} className="py-2 pr-3 font-medium">
                          {p}
                        </th>
                      ))}
                      <th className="py-2 font-medium">Nuevo nombre</th>
                    </tr>
                  </thead>
                  <tbody>
                    {product.variants.map((v) => {
                      const row = rowValues(v.id);
                      const next = variantNameFromValues(row);
                      return (
                        <tr key={v.id} className="border-b border-border last:border-0">
                          <td className="py-2 pr-3">
                            {v.name}
                            {!v.isActive && <span className="text-xs text-muted-foreground"> (inactiva)</span>}
                          </td>
                          {properties.map((p, i) => (
                            <td key={p} className="py-2 pr-3">
                              <Input
                                aria-label={`${p} de ${v.name}`}
                                className="h-11 w-32"
                                maxLength={PROPERTY_VALUE_MAX}
                                value={row[i]}
                                onChange={(e) =>
                                  setValues((prev) => {
                                    const updated = [...row];
                                    updated[i] = e.target.value;
                                    return { ...prev, [v.id]: updated };
                                  })
                                }
                              />
                            </td>
                          ))}
                          <td className={cn("py-2", next !== v.name ? "font-medium" : "text-muted-foreground")}>{next || "—"}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                Sin propiedades, las variantes conservan su nombre actual y se renombran al abrir cada una.
              </p>
            )}

            {duplicate && <Alert variant="error">Dos variantes quedarían iguales: {duplicate}.</Alert>}
            {error && <Alert variant="error">{error}</Alert>}
            <div className="flex flex-wrap items-center gap-3">
              <Button type="button" className="h-11" disabled={missing || !!duplicate || isSaving} onClick={save}>
                {isSaving ? "Guardando…" : "Guardar propiedades"}
              </Button>
              <Button type="button" variant="ghost" className="h-11" disabled={isSaving} onClick={cancel}>
                Cancelar
              </Button>
              {missing && <p className="text-xs text-muted-foreground">Captura el valor de cada variante.</p>}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
