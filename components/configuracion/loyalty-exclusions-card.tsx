"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Combobox } from "@/components/ui/combobox";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { setLoyaltyEarnPercent as setLoyaltyEarnPercentAction } from "@/actions/settings";
import { withActionErrors } from "@/lib/action-result";
import { useToast } from "@/components/ui/toast";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

const setLoyaltyEarnPercent = withActionErrors(setLoyaltyEarnPercentAction);

export type ExclusionCategory = { id: string; name: string; unitLabel: string; percent: number | null };
export type ExclusionProduct = { id: string; name: string; categoryName: string; percent: number | null };

const CHOICES = [
  { value: "", label: "Normal" },
  { value: "50", label: "Mitad de puntos (bajo margen)" },
  { value: "25", label: "25% de los puntos" },
  { value: "0", label: "Sin puntos (excluido)" },
];

function choiceOf(percent: number | null) {
  return percent === null ? "" : String(percent);
}

function choicesFor(percent: number | null, normalLabel: string) {
  const list = CHOICES.map((c) => (c.value === "" ? { ...c, label: normalLabel } : c));
  if (percent !== null && !list.some((c) => c.value === String(percent))) {
    list.push({ value: String(percent), label: `${percent}% de los puntos` });
  }
  return list;
}

// Lealtad → Exclusiones: categorías o productos que no dan puntos (ni se
// pagan con puntos) o que dan menos. El producto manda sobre su categoría.
export function LoyaltyExclusionsCard({
  categories,
  products,
}: {
  categories: ExclusionCategory[];
  products: ExclusionProduct[];
}) {
  const router = useRouter();
  const notify = useToast();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState<string | null>(null);

  function save(kind: "CATEGORIA" | "PRODUCTO", id: string, value: string) {
    setError(null);
    startTransition(async () => {
      try {
        await setLoyaltyEarnPercent({ kind, id, percent: value === "" ? null : Number(value) });
        notify("Puntos actualizados.");
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo guardar.");
      }
    });
  }

  const custom = products.filter((p) => p.percent !== null);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Exclusiones y puntos reducidos</CardTitle>
        <p className="text-sm text-muted-foreground">
          Lo excluido no da puntos ni se puede pagar con puntos. Con puntos reducidos (bajo margen) da solo ese porcentaje. Cada
          cambio se guarda al elegirlo y aplica a las compras siguientes.
        </p>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
      {error && <p className="text-sm text-destructive">{error}</p>}
      <div className="flex flex-col gap-2">
        <p className="text-sm font-medium">Por categoría</p>
        <ul className="flex flex-col divide-y divide-border rounded-md border border-border">
          {categories.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
              <span className="text-sm">
                {c.name} <span className="text-xs text-muted-foreground">· {c.unitLabel}</span>
              </span>
              <Select
                aria-label={`Puntos de ${c.name}`}
                className="w-56"
                value={choiceOf(c.percent)}
                disabled={pending}
                onChange={(e) => save("CATEGORIA", c.id, e.target.value)}
              >
                {choicesFor(c.percent, "Normal").map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </Select>
            </li>
          ))}
        </ul>
      </div>

      <div className="flex flex-col gap-2">
        <p className="text-sm font-medium">Productos con su propio porcentaje</p>
        {custom.length === 0 ? (
          <p className="text-sm text-muted-foreground">Ninguno: todos usan el de su categoría.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border rounded-md border border-border">
            {custom.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                <span className="text-sm">
                  {p.name} <span className="text-xs text-muted-foreground">· {p.categoryName}</span>
                </span>
                <Select
                  aria-label={`Puntos de ${p.name}`}
                  className="w-56"
                  value={choiceOf(p.percent)}
                  disabled={pending}
                  onChange={(e) => save("PRODUCTO", p.id, e.target.value)}
                >
                  {choicesFor(p.percent, "Como su categoría").map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </Select>
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-col gap-1">
          <Label htmlFor="exclusion-product">Agregar un producto</Label>
          <Combobox
            id="exclusion-product"
            options={products
              .filter((p) => p.percent === null)
              .map((p) => ({ value: p.id, label: p.name, description: p.categoryName }))}
            value={adding}
            placeholder="Buscar producto…"
            onChange={(id) => {
              setAdding(null);
              save("PRODUCTO", id, "0");
            }}
            disabled={pending}
          />
          <p className="text-xs text-muted-foreground">Se agrega como “Sin puntos”; después puedes cambiarlo a puntos reducidos.</p>
        </div>
      </div>
      </CardContent>
    </Card>
  );
}
