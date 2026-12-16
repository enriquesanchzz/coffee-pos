"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { RecipeOverviewProduct } from "@/lib/recipes";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { MultiImageUpload } from "@/components/ui/multi-image-upload";
import { Alert } from "@/components/ui/alert";
import { useToast } from "@/components/ui/toast";
import { withActionErrors } from "@/lib/action-result";
import {
  setProductOnlineInfo as setProductOnlineInfoAction,
  setProductTracksExpiration as setProductTracksExpirationAction,
} from "@/actions/pet-shop";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";

import { DOG_SIZES, type DogSizeValue } from "@/lib/store-look";

const setProductTracksExpiration = withActionErrors(setProductTracksExpirationAction);
const setProductOnlineInfo = withActionErrors(setProductOnlineInfoAction);

// Producto de Pet Shop (reventa): fotos, descripción y si se muestra en la
// tienda en línea; si es comestible (pide caducidad). Las etiquetas se
// imprimen a demanda desde cada variante.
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
  const [featured, setFeatured] = useState(product.featured);
  const [dogSizes, setDogSizes] = useState<DogSizeValue[]>(product.dogSizes);
  const savedDogSizes = product.dogSizes.join(",");
  const [description, setDescription] = useState(product.onlineDescription ?? "");
  const savedPhotos = [product.imageUrl, ...product.imageUrls].filter((u): u is string => !!u);
  const savedPhotosKey = savedPhotos.join("|");
  const [photos, setPhotos] = useState(savedPhotos);
  useEffect(() => {
    setShowOnline(product.showOnline);
    setFeatured(product.featured);
    setDogSizes(savedDogSizes ? (savedDogSizes.split(",") as DogSizeValue[]) : []);
    setDescription(product.onlineDescription ?? "");
    setPhotos(savedPhotosKey ? savedPhotosKey.split("|") : []);
  }, [product.id, product.showOnline, product.featured, savedDogSizes, product.onlineDescription, savedPhotosKey]);
  const [onlineError, setOnlineError] = useState<string | null>(null);
  const [isSavingOnline, startSavingOnline] = useTransition();
  const onlineChanged =
    showOnline !== product.showOnline ||
    featured !== product.featured ||
    DOG_SIZES.filter((d) => dogSizes.includes(d.value)).map((d) => d.value).join(",") !== savedDogSizes ||
    description.trim() !== (product.onlineDescription ?? "") ||
    photos.join("|") !== savedPhotosKey;

  function saveOnline() {
    setOnlineError(null);
    startSavingOnline(async () => {
      try {
        await setProductOnlineInfo({
          employeeId,
          productId: product.id,
          showOnline,
          featured,
          dogSizes,
          onlineDescription: description,
          photos,
        });
        notify("Fotos y descripción guardadas.");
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
    <>
      <Card>
        <CardHeader>
          <CardTitle as="h3">Fotos y tienda en línea</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <MultiImageUpload
            id={`product-photos-${product.id}`}
            label="Fotos"
            value={photos}
            onChange={setPhotos}
            hint="Hasta 8. La principal (★ para cambiarla) es la que se ve en el POS y en la tienda; las demás, en la galería del producto."
          />
          <div className="flex flex-col gap-1">
            <Label htmlFor={`online-description-${product.id}`}>Descripción (opcional)</Label>
            <textarea
              id={`online-description-${product.id}`}
              rows={4}
              maxLength={1000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Materiales, medidas, para qué mascota es…"
              className="rounded-md border border-input bg-background px-3 py-2 text-sm"
            />
          </div>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-0.5" checked={showOnline} onChange={(e) => setShowOnline(e.target.checked)} />
            <span>
              <span className="font-medium">Mostrar en la tienda en línea</span>
              <span className="block text-muted-foreground">Con sus fotos, precio y las piezas disponibles.</span>
            </span>
          </label>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-0.5" checked={featured} onChange={(e) => setFeatured(e.target.checked)} />
            <span>
              <span className="font-medium">Destacado</span>
              <span className="block text-muted-foreground">
                Sale primero en &quot;Recomendados&quot; de la tienda (mientras tenga piezas).
              </span>
            </span>
          </label>
          <fieldset className="flex flex-col gap-1 text-sm">
            <legend className="font-medium">Tamaño de perro (opcional)</legend>
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              {DOG_SIZES.map((d) => (
                <label key={d.value} className="flex min-h-9 items-center gap-2">
                  <input
                    type="checkbox"
                    checked={dogSizes.includes(d.value)}
                    onChange={(e) =>
                      setDogSizes((list) => (e.target.checked ? [...list, d.value] : list.filter((x) => x !== d.value)))
                    }
                  />
                  {d.label}
                </label>
              ))}
            </div>
            <span className="text-muted-foreground">Para el filtro &quot;Tamaño de perro&quot; de la tienda.</span>
          </fieldset>
          {onlineError && <Alert variant="error">{onlineError}</Alert>}
          <Button type="button" className="h-11 w-fit" disabled={!onlineChanged || isSavingOnline} onClick={saveOnline}>
            {isSavingOnline ? "Guardando…" : "Guardar fotos y descripción"}
          </Button>
        </CardContent>
      </Card>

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
    </>
  );
}
