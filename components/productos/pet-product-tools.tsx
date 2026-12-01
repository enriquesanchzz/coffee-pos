"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { RecipeOverviewProduct } from "@/lib/recipes";
import { Card, CardContent } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { useToast } from "@/components/ui/toast";
import { withActionErrors } from "@/lib/action-result";
import { setProductTracksExpiration as setProductTracksExpirationAction } from "@/actions/pet-shop";

const setProductTracksExpiration = withActionErrors(setProductTracksExpirationAction);

// Producto de Pet Shop (reventa): si es comestible (pide caducidad). Las
// etiquetas se imprimen a demanda desde cada variante.
export function PetProductTools({ product, employeeId }: { product: RecipeOverviewProduct; employeeId: string }) {
  const router = useRouter();
  const notify = useToast();
  const [tracks, setTracks] = useState(product.tracksExpiration);
  useEffect(() => setTracks(product.tracksExpiration), [product.tracksExpiration]);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const withoutCode = product.variants.filter((v) => v.isActive && !v.barcode).length;

  function toggle(next: boolean) {
    setTracks(next);
    setError(null);
    startTransition(async () => {
      try {
        await setProductTracksExpiration({ employeeId, productId: product.id, tracksExpiration: next });
        notify(next ? "Ahora se pide caducidad en cada entrada." : "Ya no se pide caducidad.");
        router.refresh();
      } catch (err) {
        setTracks(!next);
        setError(err instanceof Error ? err.message : "No se pudo guardar.");
      }
    });
  }

  return (
    <Card>
      <CardContent className="flex flex-col gap-3 pt-4">
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-0.5" checked={tracks} disabled={isPending} onChange={(e) => toggle(e.target.checked)} />
          <span>
            <span className="font-medium">Comestible (snacks, premios)</span>
            <span className="block text-muted-foreground">
              Cada entrada de mercancía pide su fecha de caducidad, y se avisa lo que está por caducar.
            </span>
          </span>
        </label>
        {error && <Alert variant="error">{error}</Alert>}
        {withoutCode > 0 && (
          <p className="border-t border-border pt-3 text-sm text-muted-foreground">
            {withoutCode} {withoutCode === 1 ? "variante no tiene" : "variantes no tienen"} código de barras: ábrela para
            capturarlo o generarlo.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
