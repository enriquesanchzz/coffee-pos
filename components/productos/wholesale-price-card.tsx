"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { RecipeOverviewVariant } from "@/lib/recipes";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert } from "@/components/ui/alert";
import { useToast } from "@/components/ui/toast";
import { withActionErrors } from "@/lib/action-result";
import { formatCurrency } from "@/lib/utils";
import { wholesaleLabel } from "@/lib/wholesale-shared";
import { setVariantWholesale as setVariantWholesaleAction } from "@/actions/pet-shop";

const setVariantWholesale = withActionErrors(setVariantWholesaleAction);

// Precio de mayoreo de una variante (lib/wholesale-shared.ts).
export function WholesalePriceCard({ employeeId, variant }: { employeeId: string; variant: RecipeOverviewVariant }) {
  const router = useRouter();
  const notify = useToast();
  const [price, setPrice] = useState(variant.wholesalePrice?.toFixed(2) ?? "");
  const [minQty, setMinQty] = useState(variant.wholesaleMinQty ? String(variant.wholesaleMinQty) : "");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const current = wholesaleLabel(variant.wholesalePrice, variant.wholesaleMinQty, formatCurrency);

  function save(nextPrice: string, nextQty: string) {
    setError(null);
    startTransition(async () => {
      try {
        const r = await setVariantWholesale({ employeeId, variantId: variant.id, wholesalePrice: nextPrice, wholesaleMinQty: nextQty });
        setPrice(r.wholesalePrice?.toFixed(2) ?? "");
        setMinQty(r.wholesaleMinQty ? String(r.wholesaleMinQty) : "");
        notify(r.wholesalePrice === null ? "Se quitó el precio de mayoreo." : "Precio de mayoreo guardado.");
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo guardar el mayoreo.");
      }
    });
  }

  return (
    <Card data-testid="wholesale-card">
      <CardHeader>
        <CardTitle className="text-base">Mayoreo</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3 text-sm">
        <p className="text-muted-foreground">
          Precio por pieza para clientes mayoristas. Con cantidad mínima, también para cualquiera que lleve esa cantidad o más.
          Precio normal: {formatCurrency(variant.price)}.
          {current ? ` Ahora: ${current}.` : ""}
        </p>
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1">
            <Label htmlFor={`wholesale-price-${variant.id}`}>Precio de mayoreo</Label>
            <Input
              id={`wholesale-price-${variant.id}`}
              inputMode="decimal"
              className="h-11 w-36"
              placeholder="Sin mayoreo"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor={`wholesale-qty-${variant.id}`}>Desde (piezas)</Label>
            <Input
              id={`wholesale-qty-${variant.id}`}
              inputMode="numeric"
              className="h-11 w-32"
              placeholder="Solo mayoristas"
              value={minQty}
              onChange={(e) => setMinQty(e.target.value)}
            />
          </div>
          <Button className="h-11" disabled={isPending} onClick={() => save(price, minQty)}>
            Guardar mayoreo
          </Button>
          {variant.wholesalePrice !== null ? (
            <Button variant="ghost" className="h-11" disabled={isPending} onClick={() => save("", "")}>
              Quitar
            </Button>
          ) : null}
        </div>
        {error ? <Alert variant="error">{error}</Alert> : null}
      </CardContent>
    </Card>
  );
}
