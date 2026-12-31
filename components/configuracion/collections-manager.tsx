"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus, Sparkles } from "lucide-react";
import type { CollectionAdmin, CollectionProductOption } from "@/lib/collections";
import { deleteCollection as deleteCollectionAction, saveCollection as saveCollectionAction } from "@/actions/collections";
import { withActionErrors } from "@/lib/action-result";
import { matchesSearch } from "@/lib/search";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert } from "@/components/ui/alert";
import { Dialog } from "@/components/ui/dialog";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useToast } from "@/components/ui/toast";

const saveCollection = withActionErrors(saveCollectionAction);
const deleteCollection = withActionErrors(deleteCollectionAction);

// "Navidad 2026" → "navidad-2026" (sin acentos).
export function slugify(text: string) {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

function status(c: CollectionAdmin, today: string): { label: string; variant: "success" | "outline" | "warning" } {
  if (!c.isActive) return { label: "Apagada", variant: "outline" };
  if (c.startsOn && c.startsOn > today) return { label: `Empieza el ${c.startsOn}`, variant: "warning" };
  if (c.endsOn && c.endsOn < today) return { label: "Terminó", variant: "outline" };
  return { label: "En la tienda", variant: "success" };
}

export function CollectionsManager({
  collections,
  products,
  today,
  siteUrl,
}: {
  collections: CollectionAdmin[];
  products: CollectionProductOption[];
  // "YYYY-MM-DD" en la zona de la sucursal.
  today: string;
  siteUrl: string | null;
}) {
  const [editing, setEditing] = useState<CollectionAdmin | "new" | null>(null);
  const nameOf = useMemo(() => new Map(products.map((p) => [p.id, p.name])), [products]);

  return (
    <div className="flex flex-col gap-3">
      <Button type="button" className="h-11 w-fit gap-2" onClick={() => setEditing("new")}>
        <Plus className="h-4 w-4" aria-hidden="true" />
        Nueva colección
      </Button>
      {collections.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Aún no hay colecciones. Agrupa productos de cualquier categoría (ej. Navidad) y salen como chip en la tienda.
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {collections.map((c) => {
            const s = status(c, today);
            return (
              <li key={c.id}>
                <Card>
                  <CardContent className="flex flex-wrap items-center justify-between gap-3 pt-4">
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-2 font-medium">
                        {c.featured && <Sparkles className="h-4 w-4 text-amber-600" aria-label="Destacada" />}
                        {c.name}
                        <Badge variant={s.variant}>{s.label}</Badge>
                      </p>
                      <p className="text-sm text-muted-foreground">
                        {c.productIds.length === 1 ? "1 producto" : `${c.productIds.length} productos`}
                        {c.startsOn || c.endsOn ? ` · ${c.startsOn ?? "…"} a ${c.endsOn ?? "…"}` : ""}
                        {siteUrl ? ` · ${siteUrl.replace(/^https?:\/\//, "")}/tienda?coleccion=${c.slug}` : ""}
                      </p>
                      <p className="line-clamp-1 text-xs text-muted-foreground">
                        {c.productIds.map((id) => nameOf.get(id) ?? "(producto borrado)").join(" · ")}
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      className="h-11"
                      aria-label={`Editar ${c.name}`}
                      onClick={() => setEditing(c)}
                    >
                      Editar
                    </Button>
                  </CardContent>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
      {editing && (
        <CollectionDialog
          key={editing === "new" ? "new" : editing.id}
          collection={editing === "new" ? null : editing}
          products={products}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

function CollectionDialog({
  collection,
  products,
  onClose,
}: {
  collection: CollectionAdmin | null;
  products: CollectionProductOption[];
  onClose: () => void;
}) {
  const router = useRouter();
  const notify = useToast();
  const [name, setName] = useState(collection?.name ?? "");
  const [slug, setSlug] = useState(collection?.slug ?? "");
  // Mientras no se toque a mano, el identificador sigue al nombre.
  const [slugTouched, setSlugTouched] = useState(!!collection);
  const [startsOn, setStartsOn] = useState(collection?.startsOn ?? "");
  const [endsOn, setEndsOn] = useState(collection?.endsOn ?? "");
  const [sortOrder, setSortOrder] = useState(String(collection?.sortOrder ?? 0));
  const [isActive, setIsActive] = useState(collection?.isActive ?? true);
  const [featured, setFeatured] = useState(collection?.featured ?? false);
  const [showAsNeed, setShowAsNeed] = useState(collection?.showAsNeed ?? false);
  const [bannerTitle, setBannerTitle] = useState(collection?.bannerTitle ?? "");
  const [bannerText, setBannerText] = useState(collection?.bannerText ?? "");
  const [bannerCta, setBannerCta] = useState(collection?.bannerCta ?? "");
  const [selected, setSelected] = useState<string[]>(collection?.productIds ?? []);
  const [query, setQuery] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  // Los que ya estaban en la colección van primero (fijo al abrir, para que
  // la lista no salte al marcar).
  const [initialIds] = useState(() => new Set(collection?.productIds ?? []));
  const shown = products
    .filter((p) => matchesSearch(query, p.name, p.category))
    .sort((a, b) => Number(initialIds.has(b.id)) - Number(initialIds.has(a.id)));
  const selectedSet = new Set(selected);

  function run(task: () => Promise<void>, done: string) {
    setError(null);
    startTransition(async () => {
      try {
        await task();
        notify(done);
        router.refresh();
        onClose();
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo guardar.");
      }
    });
  }

  const save = () =>
    run(
      () =>
        saveCollection({
          id: collection?.id,
          name,
          slug,
          startsOn: startsOn || null,
          endsOn: endsOn || null,
          sortOrder: Number(sortOrder || 0),
          isActive,
          featured,
          showAsNeed,
          bannerTitle,
          bannerText,
          bannerCta,
          productIds: selected,
        }),
      collection ? "Colección guardada." : "Colección creada."
    );

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()} title={collection ? `Editar ${collection.name}` : "Nueva colección"}>
      <div className="flex flex-col gap-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1">
            <Label htmlFor="collection-name">Nombre</Label>
            <Input
              id="collection-name"
              maxLength={60}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (!slugTouched) setSlug(slugify(e.target.value));
              }}
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="collection-slug">Identificador del link</Label>
            <Input
              id="collection-slug"
              maxLength={60}
              value={slug}
              onChange={(e) => {
                setSlugTouched(true);
                setSlug(e.target.value);
              }}
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="collection-start">Desde (opcional)</Label>
            <Input id="collection-start" type="date" value={startsOn} onChange={(e) => setStartsOn(e.target.value)} />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="collection-end">Hasta (opcional)</Label>
            <Input id="collection-end" type="date" value={endsOn} onChange={(e) => setEndsOn(e.target.value)} />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="collection-order">Orden</Label>
            <Input
              id="collection-order"
              type="number"
              inputMode="numeric"
              min="0"
              max="999"
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value)}
            />
            <span className="text-xs text-muted-foreground">Menor = sale antes en la fila de chips.</span>
          </div>
        </div>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-0.5" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
          <span>
            <span className="font-medium">Activa</span>
            <span className="block text-muted-foreground">Se muestra en la tienda dentro de sus fechas.</span>
          </span>
        </label>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-0.5" checked={featured} onChange={(e) => setFeatured(e.target.checked)} />
          <span>
            <span className="font-medium">Destacada</span>
            <span className="block text-muted-foreground">
              Además del chip, la promociona el banner de la tienda (la primera destacada vigente).
            </span>
          </span>
        </label>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-0.5" checked={showAsNeed} onChange={(e) => setShowAsNeed(e.target.checked)} />
          <span>
            <span className="font-medium">Mostrar en “¿Qué necesita hoy?”</span>
            <span className="block text-muted-foreground">
              Sale como cuadro en la portada, con su nombre y la foto de su primer producto con piezas. Marca al menos dos.
            </span>
          </span>
        </label>
        {featured && (
          <fieldset className="flex flex-col gap-3 rounded-md border border-border p-3">
            <legend className="px-1 text-sm font-medium">Banner (opcional)</legend>
            <div className="flex flex-col gap-1">
              <Label htmlFor="collection-banner-title">Título</Label>
              <Input
                id="collection-banner-title"
                maxLength={60}
                placeholder={`Colección ${name.trim() || "…"}`}
                value={bannerTitle}
                onChange={(e) => setBannerTitle(e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="collection-banner-text">Texto</Label>
              <Input
                id="collection-banner-text"
                maxLength={120}
                placeholder="ej. Suéteres y disfraces para las fiestas"
                value={bannerText}
                onChange={(e) => setBannerText(e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="collection-banner-cta">Texto del botón</Label>
              <Input
                id="collection-banner-cta"
                maxLength={30}
                placeholder="Ver colección"
                value={bannerCta}
                onChange={(e) => setBannerCta(e.target.value)}
              />
              <span className="text-xs text-muted-foreground">Vacíos = los textos de ejemplo. El botón abre la colección.</span>
            </div>
          </fieldset>
        )}
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-medium">
            Productos ({selected.length})
          </legend>
          <Input
            type="search"
            aria-label="Buscar productos"
            placeholder="Buscar producto o categoría…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <ul className="max-h-64 overflow-y-auto rounded-md border border-border">
            {shown.map((p) => (
              <li key={p.id}>
                <label className="flex min-h-11 cursor-pointer items-center gap-3 px-3 py-1 text-sm hover:bg-muted">
                  <input
                    type="checkbox"
                    checked={selectedSet.has(p.id)}
                    onChange={(e) =>
                      setSelected((list) => (e.target.checked ? [...list, p.id] : list.filter((id) => id !== p.id)))
                    }
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block">{p.name}</span>
                    <span className="block text-xs text-muted-foreground">
                      {p.category}
                      {p.online ? "" : " · no se ve en la tienda"}
                    </span>
                  </span>
                </label>
              </li>
            ))}
            {shown.length === 0 && <li className="px-3 py-3 text-sm text-muted-foreground">Sin resultados.</li>}
          </ul>
        </fieldset>
        {error && <Alert variant="error">{error}</Alert>}
        <div className="flex flex-wrap gap-2">
          <Button type="button" className="h-11" disabled={isPending} onClick={save}>
            {isPending ? "Guardando…" : "Guardar"}
          </Button>
          <Button type="button" variant="ghost" className="h-11" onClick={onClose}>
            Cancelar
          </Button>
          {collection && (
            <Button type="button" variant="outline" className="ml-auto h-11 text-destructive" onClick={() => setConfirmDelete(true)}>
              Eliminar
            </Button>
          )}
        </div>
      </div>
      {collection && (
        <ConfirmDialog
          open={confirmDelete}
          title={`Eliminar ${collection.name}`}
          message="La colección va a la papelera (30 días para recuperarla); los productos no se tocan."
          confirmLabel="Eliminar"
          destructive
          onCancel={() => setConfirmDelete(false)}
          onConfirm={() => {
            setConfirmDelete(false);
            run(() => deleteCollection(collection.id), "Colección eliminada.");
          }}
        />
      )}
    </Dialog>
  );
}
