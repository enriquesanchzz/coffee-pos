"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { RecipeOverviewVariant } from "@/lib/recipes";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/components/ui/toast";
import { withActionErrors } from "@/lib/action-result";
import { formatCurrency } from "@/lib/utils";
import { setVariantPromo as setVariantPromoAction } from "@/actions/pet-shop";

const setVariantPromo = withActionErrors(setVariantPromoAction);

// Precio promocional de una variante (lib/promo-price-shared.ts): en la
// tienda en línea (con el normal tachado) y en caja, dentro de sus fechas.
export function PromoPriceCard({ employeeId, variant }: { employeeId: string; variant: RecipeOverviewVariant }) {
  const router = useRouter();
  const notify = useToast();
  const [price, setPrice] = useState(variant.promoPrice?.toFixed(2) ?? "");
  const [startsOn, setStartsOn] = useState(variant.promoStartsOn ?? "");
  const [endsOn, setEndsOn] = useState(variant.promoEndsOn ?? "");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const id = `promo-${variant.id}`;

  function save(nextPrice: string) {
    setError(null);
    startTransition(async () => {
      try {
        const r = await setVariantPromo({
          employeeId,
          variantId: variant.id,
          promoPrice: nextPrice,
          startsOn: startsOn || null,
          endsOn: endsOn || null,
        });
        if (r.promoPrice === null) {
          setPrice("");
          setStartsOn("");
          setEndsOn("");
        }
        notify(r.promoPrice === null ? "Se quitó el precio promocional." : "Precio promocional guardado.");
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo guardar la promoción.");
      }
    });
  }

  let status: React.ReactNode = null;
  if (variant.promoPrice !== null) {
    status = variant.promoActive ? (
      <Badge variant="success">Vigente</Badge>
    ) : (
      <Badge variant="outline">No vigente hoy</Badge>
    );
  }

  return (
    <Card data-testid="promo-card">
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2 text-base">
          Precio promocional {status}
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3 text-sm">
        <p className="text-muted-foreground">
          Se cobra en caja y en la tienda en línea, donde el precio normal ({formatCurrency(variant.price)}) sale tachado. Sin
          fechas, dura hasta que lo quites.
        </p>
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1">
            <Label htmlFor={`${id}-price`}>Precio promocional</Label>
            <Input
              id={`${id}-price`}
              inputMode="decimal"
              className="h-11 w-36"
              placeholder="Sin promoción"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor={`${id}-starts`}>Desde (opcional)</Label>
            <Input id={`${id}-starts`} type="date" className="h-11" value={startsOn} onChange={(e) => setStartsOn(e.target.value)} />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor={`${id}-ends`}>Hasta (opcional)</Label>
            <Input id={`${id}-ends`} type="date" className="h-11" value={endsOn} onChange={(e) => setEndsOn(e.target.value)} />
          </div>
          <Button className="h-11" disabled={isPending} onClick={() => save(price)}>
            Guardar promoción
          </Button>
          {variant.promoPrice !== null ? (
            <Button variant="ghost" className="h-11" disabled={isPending} onClick={() => save("")}>
              Quitar
            </Button>
          ) : null}
        </div>
        {error ? <Alert variant="error">{error}</Alert> : null}
      </CardContent>
    </Card>
  );
}
