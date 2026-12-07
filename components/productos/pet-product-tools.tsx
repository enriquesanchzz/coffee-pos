"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { RecipeOverviewProduct } from "@/lib/recipes";
import { Card, CardContent } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { useToast } from "@/components/ui/toast";
import { withActionErrors } from "@/lib/action-result";
import {
  setProductOnlineInfo as setProductOnlineInfoAction,
  setProductTracksExpiration as setProductTracksExpirationAction,
} from "@/actions/pet-shop";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";

const setProductTracksExpiration = withActionErrors(setProductTracksExpirationAction);
const setProductOnlineInfo = withActionErrors(setProductOnlineInfoAction);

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

  // Tienda en línea.
  const [showOnline, setShowOnline] = useState(product.showOnline);
  const [description, setDescription] = useState(product.onlineDescription ?? "");
  useEffect(() => {
    setShowOnline(product.showOnline);
    setDescription(product.onlineDescription ?? "");
  }, [product.id, product.showOnline, product.onlineDescription]);
  const [onlineError, setOnlineError] = useState<string | null>(null);
  const [isSavingOnline, startSavingOnline] = useTransition();
  const onlineChanged = showOnline !== product.showOnline || description.trim() !== (product.onlineDescription ?? "");

  function saveOnline() {
    setOnlineError(null);
    startSavingOnline(async () => {
      try {
        await setProductOnlineInfo({ employeeId, productId: product.id, showOnline, onlineDescription: description });
        notify("Tienda en línea actualizada.");
        router.refresh();
      } catch (err) {
        setOnlineError(err instanceof Error ? err.message : "No se pudo guardar.");
      }
    });
  }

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
        <div className="flex flex-col gap-2 border-t border-border pt-3">
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-0.5" checked={showOnline} onChange={(e) => setShowOnline(e.target.checked)} />
            <span>
              <span className="font-medium">Mostrar en la tienda en línea</span>
              <span className="block text-muted-foreground">Con su foto, precio y las piezas disponibles.</span>
            </span>
          </label>
          <Label htmlFor={`online-description-${product.id}`}>Descripción para la tienda (opcional)</Label>
          <textarea
            id={`online-description-${product.id}`}
            rows={3}
            maxLength={1000}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Materiales, tamaño, para qué mascota es…"
            className="rounded-md border border-input bg-background px-3 py-2 text-sm"
          />
          {onlineError && <Alert variant="error">{onlineError}</Alert>}
          <Button type="button" variant="outline" className="h-11 w-fit" disabled={!onlineChanged || isSavingOnline} onClick={saveOnline}>
            {isSavingOnline ? "Guardando…" : "Guardar tienda en línea"}
          </Button>
        </div>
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
