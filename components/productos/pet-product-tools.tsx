"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { RecipeOverviewProduct } from "@/lib/recipes";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { MultiImageUpload } from "@/components/ui/multi-image-upload";
import { Alert } from "@/components/ui/alert";
import { useToast } from "@/components/ui/toast";
import { withActionErrors } from "@/lib/action-result";
import {
  roundVariantPrice as roundVariantPriceAction,
  setProductOnlineInfo as setProductOnlineInfoAction,
  setProductTracksExpiration as setProductTracksExpirationAction,
} from "@/actions/pet-shop";
import { Input } from "@/components/ui/input";
import { formatCurrency } from "@/lib/utils";
import {
  CHEW_LEVELS,
  CONDITION_NOTE_LENGTH,
  DESCRIPTION_LENGTH,
  hasCents,
  ITEM_CONDITIONS,
  KEY_POINTS_MAX,
  type ChewLevelValue,
  type ItemConditionValue,
  TAGLINE_LENGTH,
} from "@/lib/store-sheet";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";

import { BrandInput } from "./brand-input";
import { ComplementPicker, type ComplementOption } from "./complement-picker";
import { PhotoBackgrounds } from "./photo-backgrounds";
import { DOG_SIZES, type DogSizeValue } from "@/lib/store-look";

const setProductTracksExpiration = withActionErrors(setProductTracksExpirationAction);
const setProductOnlineInfo = withActionErrors(setProductOnlineInfoAction);
const roundVariantPrice = withActionErrors(roundVariantPriceAction);

const MEASURE_FIELDS = [
  { key: "neckCm", label: "Cuello", unit: "cm" },
  { key: "chestCm", label: "Pecho", unit: "cm" },
  { key: "backCm", label: "Lomo", unit: "cm" },
  { key: "weightMinKg", label: "Peso mín.", unit: "kg" },
  { key: "weightMaxKg", label: "Peso máx.", unit: "kg" },
] as const;
type MeasureKey = (typeof MEASURE_FIELDS)[number]["key"];
type MeasureDraft = { variantId: string } & Record<MeasureKey, string>;

// Ficha de la tienda tal como está guardada, en forma de formulario.
function sheetFromProduct(product: RecipeOverviewProduct) {
  return {
    condition: (product.condition ?? "") as ItemConditionValue | "",
    conditionNote: product.conditionNote ?? "",
    breeds: product.breedExamples.join(", "),
    chewLevel: (product.chewLevel ?? "") as ChewLevelValue | "",
    keyPoints: product.keyPoints.join("\n"),
    measures: product.variants
      .filter((v) => v.isActive)
      .map(
        (v): MeasureDraft => ({
          variantId: v.id,
          neckCm: v.neckCm === null ? "" : String(v.neckCm),
          chestCm: v.chestCm === null ? "" : String(v.chestCm),
          backCm: v.backCm === null ? "" : String(v.backCm),
          weightMinKg: v.weightMinKg === null ? "" : String(v.weightMinKg),
          weightMaxKg: v.weightMaxKg === null ? "" : String(v.weightMaxKg),
        })
      ),
  };
}
type SheetDraft = ReturnType<typeof sheetFromProduct>;

// Producto de Pet Shop (reventa): fotos, descripción y si se muestra en la
// tienda en línea; si es comestible (pide caducidad). Las etiquetas se
// imprimen a demanda desde cada variante.
export function PetProductTools({
  product,
  employeeId,
  brands,
  complementOptions,
}: {
  product: RecipeOverviewProduct;
  employeeId: string;
  // Marcas ya capturadas, para sugerirlas.
  brands: string[];
  // Productos de la tienda que se pueden elegir en "Se llevan bien".
  complementOptions: ComplementOption[];
}) {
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
  const [tagline, setTagline] = useState(product.tagline ?? "");
  const [brand, setBrand] = useState(product.brand ?? "");
  const savedComplements = product.complementIds.join(",");
  const [complementIds, setComplementIds] = useState(product.complementIds);
  useEffect(() => setComplementIds(savedComplements ? savedComplements.split(",") : []), [product.id, savedComplements]);
  const savedPhotos = [product.imageUrl, ...product.imageUrls].filter((u): u is string => !!u);
  const savedPhotosKey = savedPhotos.join("|");
  const [photos, setPhotos] = useState(savedPhotos);
  useEffect(() => {
    setShowOnline(product.showOnline);
    setFeatured(product.featured);
    setDogSizes(savedDogSizes ? (savedDogSizes.split(",") as DogSizeValue[]) : []);
    setDescription(product.onlineDescription ?? "");
    setTagline(product.tagline ?? "");
    setBrand(product.brand ?? "");
    setPhotos(savedPhotosKey ? savedPhotosKey.split("|") : []);
  }, [product.id, product.showOnline, product.featured, savedDogSizes, product.onlineDescription, product.tagline, product.brand, savedPhotosKey]);
  // Ficha (ropa: estado, razas y medidas; juguetes: mordida y puntos clave).
  const savedSheet = useMemo(() => sheetFromProduct(product), [product]);
  const savedSheetKey = JSON.stringify(savedSheet);
  const [sheet, setSheet] = useState<SheetDraft>(savedSheet);
  useEffect(() => setSheet(JSON.parse(savedSheetKey) as SheetDraft), [savedSheetKey]);
  const setSheetField = <K extends keyof SheetDraft>(key: K, value: SheetDraft[K]) => setSheet((s) => ({ ...s, [key]: value }));
  const setMeasure = (variantId: string, key: MeasureKey, value: string) =>
    setSheet((s) => ({ ...s, measures: s.measures.map((m) => (m.variantId === variantId ? { ...m, [key]: value } : m)) }));
  const keyPointLines = sheet.keyPoints.split("\n").filter((l) => l.trim()).length;
  const [rounding, startRounding] = useTransition();
  const centsVariants = product.variants.filter((v) => v.isActive && hasCents(v.price));

  const [onlineError, setOnlineError] = useState<string | null>(null);
  const [isSavingOnline, startSavingOnline] = useTransition();
  const onlineChanged =
    showOnline !== product.showOnline ||
    featured !== product.featured ||
    DOG_SIZES.filter((d) => dogSizes.includes(d.value)).map((d) => d.value).join(",") !== savedDogSizes ||
    brand.trim() !== (product.brand ?? "") ||
    description.trim() !== (product.onlineDescription ?? "") ||
    tagline.trim() !== (product.tagline ?? "") ||
    photos.join("|") !== savedPhotosKey ||
    complementIds.join(",") !== savedComplements ||
    JSON.stringify(sheet) !== savedSheetKey;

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
          tagline,
          brand,
          photos,
          complementIds,
          condition: sheet.condition || null,
          conditionNote: sheet.conditionNote,
          breedExamples: sheet.breeds.split(","),
          chewLevel: sheet.chewLevel || null,
          keyPoints: sheet.keyPoints.split("\n"),
          measures: sheet.measures,
        });
        notify("Tienda en línea guardada.");
        router.refresh();
      } catch (err) {
        setOnlineError(err instanceof Error ? err.message : "No se pudo guardar.");
      }
    });
  }

  function round(variantId: string) {
    setOnlineError(null);
    startRounding(async () => {
      try {
        const { price } = await roundVariantPrice({ employeeId, variantId });
        notify(`Precio redondeado a ${formatCurrency(price)}.`);
        router.refresh();
      } catch (err) {
        setOnlineError(err instanceof Error ? err.message : "No se pudo redondear.");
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
            hint="Hasta 8. Arrastra o usa ◀ ▶ para ordenarlas: la primera es la principal (POS y tienda) y las demás salen en ese orden en la galería."
          />
          {/* Las guardadas: una recién subida se recorta al guardar. */}
          <PhotoBackgrounds photos={savedPhotos} employeeId={employeeId} />
          <BrandInput id={`brand-${product.id}`} value={brand} onChange={setBrand} brands={brands} />
          <div className="flex flex-col gap-1">
            <Label htmlFor={`tagline-${product.id}`}>Frase de la portada (opcional)</Label>
            <Input
              id={`tagline-${product.id}`}
              maxLength={TAGLINE_LENGTH}
              value={tagline}
              onChange={(e) => setTagline(e.target.value)}
              placeholder="ej. Que duerma como rey."
            />
            <span className="text-xs text-muted-foreground">
              Título grande cuando es producto destacado. Hasta {TAGLINE_LENGTH} caracteres; vacía = su nombre.
            </span>
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor={`online-description-${product.id}`}>Descripción (opcional)</Label>
            <textarea
              id={`online-description-${product.id}`}
              rows={8}
              maxLength={DESCRIPTION_LENGTH}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Materiales, medidas, para qué mascota es…"
              className="rounded-md border border-input bg-background px-3 py-2 text-sm"
            />
            <span className="text-xs text-muted-foreground">
              Para darle formato: <code>**negritas**</code>, <code>## Título</code> y renglones que empiezan con <code>-</code> para una
              lista.
            </span>
          </div>
          <ComplementPicker
            id={`complements-${product.id}`}
            options={complementOptions}
            value={complementIds}
            onChange={setComplementIds}
          />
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
                Sale primero en la tienda y hasta 3 son el producto estrella de la portada (mientras tengan piezas).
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
          <fieldset className="flex flex-col gap-3 border-t border-border pt-3 text-sm">
            <legend className="sr-only">Ficha en la tienda</legend>
            <div>
              <p className="font-medium">Ficha en la tienda (opcional)</p>
              <p className="text-muted-foreground">
                Sale arriba de la descripción. Llena lo que aplique: lo vacío no se muestra.
              </p>
            </div>
            <p className="font-medium">Ropa</p>
            <div className="grid gap-3 sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)]">
              <div className="flex flex-col gap-1">
                <Label htmlFor={`condition-${product.id}`}>Estado</Label>
                <select
                  id={`condition-${product.id}`}
                  value={sheet.condition}
                  onChange={(e) => setSheetField("condition", e.target.value as ItemConditionValue | "")}
                  className="h-10 rounded-md border border-input bg-background px-3 text-sm"
                >
                  <option value="">Sin indicar</option>
                  {ITEM_CONDITIONS.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-col gap-1">
                <Label htmlFor={`condition-note-${product.id}`}>Nota del estado</Label>
                <Input
                  id={`condition-note-${product.id}`}
                  maxLength={CONDITION_NOTE_LENGTH}
                  placeholder="ej. Detalle pequeño en el puño izquierdo"
                  value={sheet.conditionNote}
                  onChange={(e) => setSheetField("conditionNote", e.target.value)}
                />
              </div>
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor={`breeds-${product.id}`}>Razas de ejemplo</Label>
              <Input
                id={`breeds-${product.id}`}
                placeholder="Separadas por coma, ej. Chihuahua, Pug"
                value={sheet.breeds}
                onChange={(e) => setSheetField("breeds", e.target.value)}
              />
            </div>
            {sheet.measures.length > 0 && (
              <div className="flex flex-col gap-1">
                <p className="font-medium">Medidas de la prenda y peso del perro</p>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm max-md:block md:min-w-[34rem]">
                    {/* En celular cada opción es un bloque y cada medida lleva su nombre. */}
                    <thead className="max-md:hidden">
                      <tr className="text-left text-muted-foreground">
                        <th scope="col" className="py-1 pr-2 font-medium">
                          Opción
                        </th>
                        {MEASURE_FIELDS.map((f) => (
                          <th key={f.key} scope="col" className="px-1 py-1 font-medium">
                            {f.label} ({f.unit})
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="max-md:block">
                      {sheet.measures.map((m) => {
                        const variant = product.variants.find((v) => v.id === m.variantId);
                        const label = variant ? `${variant.name}${variant.size ? ` · ${variant.size}` : ""}` : "";
                        return (
                          <tr
                            key={m.variantId}
                            className="max-md:grid max-md:grid-cols-3 max-md:gap-x-2 max-md:border-b max-md:border-border max-md:py-2 max-md:last:border-0"
                          >
                            <th
                              scope="row"
                              className="py-1 pr-2 text-left font-normal max-md:col-span-3 max-md:font-medium md:max-w-[10rem] md:truncate"
                            >
                              {label}
                            </th>
                            {MEASURE_FIELDS.map((f) => (
                              <td key={f.key} className="py-1 md:px-1">
                                <span className="mb-1 block text-xs text-muted-foreground md:hidden" aria-hidden="true">
                                  {f.label} ({f.unit})
                                </span>
                                <Input
                                  aria-label={`${f.label} (${f.unit}) de ${label}`}
                                  inputMode="decimal"
                                  className="h-9 w-20 max-md:h-11 max-md:w-full"
                                  value={m[f.key]}
                                  onChange={(e) => setMeasure(m.variantId, f.key, e.target.value)}
                                />
                              </td>
                            ))}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <span className="text-muted-foreground">
                  La talla se captura en cada opción. Cuello, pecho y lomo de la prenda en cm; peso recomendado del perro en kg.
                </span>
              </div>
            )}
            <p className="font-medium">Juguetes y accesorios</p>
            <div className="flex flex-col gap-1">
              <Label htmlFor={`chew-${product.id}`}>Nivel de mordida</Label>
              <select
                id={`chew-${product.id}`}
                value={sheet.chewLevel}
                onChange={(e) => setSheetField("chewLevel", e.target.value as ChewLevelValue | "")}
                className="h-10 w-fit max-w-full rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value="">Sin indicar</option>
                {CHEW_LEVELS.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label} — {c.hint.toLowerCase()}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor={`key-points-${product.id}`}>Puntos clave</Label>
              <textarea
                id={`key-points-${product.id}`}
                rows={4}
                value={sheet.keyPoints}
                onChange={(e) => setSheetField("keyPoints", e.target.value)}
                placeholder={"Uno por renglón, ej.\nMadera natural libre de BPA\nAyuda a limpiar los dientes"}
                className="rounded-md border border-input bg-background px-3 py-2 text-sm"
              />
              <span className={keyPointLines > KEY_POINTS_MAX ? "text-destructive" : "text-muted-foreground"}>
                Hasta {KEY_POINTS_MAX}, uno por renglón
                {keyPointLines > KEY_POINTS_MAX ? `: se guardan los primeros ${KEY_POINTS_MAX}.` : "."}
              </span>
            </div>
          </fieldset>
          {centsVariants.length > 0 && (
            <Alert variant="warning">
              <span className="block">
                {centsVariants.length === 1 ? "Este precio tiene" : "Estos precios tienen"} centavos; en la tienda se ve y se
                cobra tal cual.
              </span>
              <span className="mt-2 flex flex-col gap-2">
                {centsVariants.map((v) => (
                  <span key={v.id} className="flex flex-wrap items-center gap-2">
                    <span>
                      {v.name}: <span className="tabular-nums">{formatCurrency(v.price)}</span>
                    </span>
                    <Button type="button" variant="outline" size="sm" disabled={rounding} onClick={() => round(v.id)}>
                      Redondear a {formatCurrency(Math.max(1, Math.round(v.price)))}
                    </Button>
                  </span>
                ))}
              </span>
            </Alert>
          )}
          {onlineError && <Alert variant="error">{onlineError}</Alert>}
          <Button type="button" className="h-11 w-fit" disabled={!onlineChanged || isSavingOnline} onClick={saveOnline}>
            {isSavingOnline ? "Guardando…" : "Guardar tienda en línea"}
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
