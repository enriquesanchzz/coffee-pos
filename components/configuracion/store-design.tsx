"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, Plus } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert } from "@/components/ui/alert";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { ImageUpload } from "@/components/ui/image-upload";
import { useToast } from "@/components/ui/toast";
import { withActionErrors } from "@/lib/action-result";
import type { StoreBannerAdmin, StoreDesignState } from "@/lib/store-banners";
import {
  BANNER_LINK_MAX,
  BANNER_SECONDS_MAX,
  BANNER_SECONDS_MIN,
  BANNER_TITLE_MAX,
  BANNERS_MAX,
  bannerLive,
} from "@/lib/store-banners-shared";
import {
  deleteStoreBanner as deleteStoreBannerAction,
  moveStoreBanner as moveStoreBannerAction,
  saveStoreBanner as saveStoreBannerAction,
  updateStoreDesign as updateStoreDesignAction,
} from "@/actions/store-banners";
import { SettingsCard, useSyncedState } from "./settings-card";

const updateStoreDesign = withActionErrors(updateStoreDesignAction);
const saveStoreBanner = withActionErrors(saveStoreBannerAction);
const moveStoreBanner = withActionErrors(moveStoreBannerAction);
const deleteStoreBanner = withActionErrors(deleteStoreBannerAction);

function bannerStatus(b: StoreBannerAdmin, today: string): { label: string; variant: "success" | "outline" | "warning" } {
  if (!b.isActive) return { label: "Apagado", variant: "outline" };
  if (b.startsOn && b.startsOn > today) return { label: `Empieza el ${b.startsOn}`, variant: "warning" };
  if (b.endsOn && b.endsOn < today) return { label: "Terminó", variant: "outline" };
  return { label: "En la tienda", variant: "success" };
}

export function StoreDesign({ state, today }: { state: StoreDesignState; today: string }) {
  const [enabled, setEnabled] = useSyncedState(state.enabled);
  const [seconds, setSeconds] = useSyncedState(String(state.seconds));
  const live = state.banners.filter((b) => bannerLive(b, today)).length;

  return (
    <>
      <SettingsCard
        title="Carrusel de banners"
        description="Arriba del catálogo, en la portada de la tienda. Pasa solo al siguiente banner; el cliente también puede deslizarlo."
        onSave={() => updateStoreDesign({ enabled, seconds: Number(seconds) })}
      >
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-0.5" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
          <span>
            <span className="font-medium">Mostrar los banners en la tienda</span>
            <span className="block text-muted-foreground">Apagado, la portada muestra su encabezado de siempre.</span>
          </span>
        </label>
        <div className="flex max-w-xs flex-col gap-1">
          <Label htmlFor="banner-seconds">Segundos por banner</Label>
          <Input
            id="banner-seconds"
            type="number"
            inputMode="numeric"
            min={BANNER_SECONDS_MIN}
            max={BANNER_SECONDS_MAX}
            step="1"
            value={seconds}
            onChange={(e) => setSeconds(e.target.value)}
          />
          <p className="text-xs text-muted-foreground">
            De {BANNER_SECONDS_MIN} a {BANNER_SECONDS_MAX}. Con un solo banner no se mueve.
          </p>
        </div>
        {enabled && live === 0 && (
          <Alert variant="warning">No hay banners vigentes: la tienda muestra su encabezado de siempre. Agrega o enciende uno abajo.</Alert>
        )}
      </SettingsCard>
      <BannersCard banners={state.banners} today={today} />
    </>
  );
}

function BannersCard({ banners, today }: { banners: StoreBannerAdmin[]; today: string }) {
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Banners</CardTitle>
        <p className="text-sm text-muted-foreground">
          Imagen horizontal (de preferencia 1200 × 600 px). Sale completa, sin recorte; en celular se ve chica, así que evita el texto pequeño. Hasta {BANNERS_MAX}.
        </p>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {banners.length === 0 && <p className="text-sm text-muted-foreground">Aún no hay banners.</p>}
        <ol className="flex flex-col gap-3" aria-label="Banners de la tienda">
          {banners.map((banner, i) =>
            editing === banner.id ? (
              <li key={banner.id}>
                <BannerForm banner={banner} onDone={() => setEditing(null)} />
              </li>
            ) : (
              <BannerRow
                key={banner.id}
                banner={banner}
                position={i}
                total={banners.length}
                today={today}
                onEdit={() => setEditing(banner.id)}
              />
            )
          )}
        </ol>
        {adding ? (
          <BannerForm onDone={() => setAdding(false)} />
        ) : (
          banners.length < BANNERS_MAX && (
            <div>
              <Button type="button" variant="outline" className="gap-2" onClick={() => setAdding(true)}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                Agregar banner
              </Button>
            </div>
          )
        )}
      </CardContent>
    </Card>
  );
}

function useRun() {
  const router = useRouter();
  const notify = useToast();
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  function run(task: () => Promise<unknown>, ok: string, after?: () => void) {
    setError(null);
    startTransition(async () => {
      try {
        await task();
        notify(ok);
        after?.();
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo guardar.");
      }
      router.refresh();
    });
  }
  return { run, error, isPending };
}

function BannerRow({
  banner,
  position,
  total,
  today,
  onEdit,
}: {
  banner: StoreBannerAdmin;
  position: number;
  total: number;
  today: string;
  onEdit: () => void;
}) {
  const { run, error, isPending } = useRun();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const status = bannerStatus(banner, today);
  const label = `Banner ${position + 1}: ${banner.title}`;
  return (
    <li className="flex flex-col gap-2 rounded-md border border-border p-3" aria-label={label}>
      <div className="flex flex-wrap items-start gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={banner.imageUrl} alt="" className="aspect-[2/1] w-40 flex-shrink-0 rounded-md object-cover" />
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2 font-medium">
            <span className="break-words">{banner.title}</span>
            <Badge variant={status.variant}>{status.label}</Badge>
          </p>
          <p className="break-all text-sm text-muted-foreground">{banner.linkUrl ?? "Sin link"}</p>
          {(banner.startsOn || banner.endsOn) && (
            <p className="text-sm text-muted-foreground">
              {banner.startsOn ? `Del ${banner.startsOn}` : "Desde ya"} {banner.endsOn ? `al ${banner.endsOn}` : "sin fecha de fin"}
            </p>
          )}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={isPending || position === 0}
          aria-label={`Subir ${label}`}
          onClick={() => run(() => moveStoreBanner({ id: banner.id, direction: "up" }), "Orden guardado.")}
        >
          <ArrowUp className="h-4 w-4" aria-hidden="true" />
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={isPending || position === total - 1}
          aria-label={`Bajar ${label}`}
          onClick={() => run(() => moveStoreBanner({ id: banner.id, direction: "down" }), "Orden guardado.")}
        >
          <ArrowDown className="h-4 w-4" aria-hidden="true" />
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={onEdit} aria-label={`Editar ${label}`}>
          Editar
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={isPending}
          aria-label={`${banner.isActive ? "Apagar" : "Encender"} ${label}`}
          onClick={() =>
            run(
              () =>
                saveStoreBanner({
                  id: banner.id,
                  imageUrl: banner.imageUrl,
                  title: banner.title,
                  linkUrl: banner.linkUrl ?? "",
                  startsOn: banner.startsOn,
                  endsOn: banner.endsOn,
                  isActive: !banner.isActive,
                }),
              banner.isActive ? "Banner apagado." : "Banner encendido."
            )
          }
        >
          {banner.isActive ? "Apagar" : "Encender"}
        </Button>
        <Button type="button" size="sm" variant="ghost" disabled={isPending} aria-label={`Borrar ${label}`} onClick={() => setConfirmDelete(true)}>
          Borrar
        </Button>
      </div>
      {error && <Alert variant="error">{error}</Alert>}
      <ConfirmDialog
        open={confirmDelete}
        title="¿Borrar este banner?"
        message="Deja de verse en la tienda. Si solo quieres pausarlo, apágalo."
        confirmLabel="Borrar"
        destructive
        onCancel={() => setConfirmDelete(false)}
        onConfirm={() => {
          setConfirmDelete(false);
          run(() => deleteStoreBanner({ id: banner.id }), "Banner borrado.");
        }}
      />
    </li>
  );
}

function BannerForm({ banner, onDone }: { banner?: StoreBannerAdmin; onDone: () => void }) {
  const { run, error, isPending } = useRun();
  const [imageUrl, setImageUrl] = useState(banner?.imageUrl ?? "");
  const [title, setTitle] = useState(banner?.title ?? "");
  const [linkUrl, setLinkUrl] = useState(banner?.linkUrl ?? "");
  const [startsOn, setStartsOn] = useState(banner?.startsOn ?? "");
  const [endsOn, setEndsOn] = useState(banner?.endsOn ?? "");
  const [isActive, setIsActive] = useState(banner?.isActive ?? true);
  const prefix = banner ? `banner-${banner.id}` : "banner-nuevo";
  return (
    <form
      className="flex flex-col gap-3 rounded-md border border-primary/40 p-3"
      aria-label={banner ? "Editar banner" : "Banner nuevo"}
      onSubmit={(e) => {
        e.preventDefault();
        run(
          () =>
            saveStoreBanner({
              id: banner?.id,
              imageUrl,
              title,
              linkUrl,
              startsOn: startsOn || null,
              endsOn: endsOn || null,
              isActive,
            }),
          banner ? "Banner guardado." : "Banner agregado.",
          onDone
        );
      }}
    >
      <ImageUpload id={`${prefix}-image`} label="Imagen" value={imageUrl} onChange={setImageUrl} hint="Horizontal, 1200 × 600 px de preferencia." />
      <div className="flex flex-col gap-1">
        <Label htmlFor={`${prefix}-title`}>Qué dice el banner</Label>
        <Input
          id={`${prefix}-title`}
          maxLength={BANNER_TITLE_MAX}
          placeholder="ej. 2x1 en premios este fin de semana"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <p className="text-xs text-muted-foreground">Se lee en voz alta para quien no ve la imagen.</p>
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor={`${prefix}-link`}>Link al tocarlo (opcional)</Label>
        <Input
          id={`${prefix}-link`}
          maxLength={BANNER_LINK_MAX}
          placeholder="ej. /tienda/producto/… o https://…"
          value={linkUrl}
          onChange={(e) => setLinkUrl(e.target.value)}
        />
      </div>
      <div className="flex flex-wrap gap-3">
        <div className="flex flex-col gap-1">
          <Label htmlFor={`${prefix}-starts`}>Desde (opcional)</Label>
          <Input id={`${prefix}-starts`} type="date" value={startsOn} onChange={(e) => setStartsOn(e.target.value)} />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor={`${prefix}-ends`}>Hasta (opcional)</Label>
          <Input id={`${prefix}-ends`} type="date" value={endsOn} onChange={(e) => setEndsOn(e.target.value)} />
        </div>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
        Encendido
      </label>
      {error && <Alert variant="error">{error}</Alert>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={isPending}>
          {banner ? "Guardar banner" : "Agregar banner"}
        </Button>
        <Button type="button" variant="ghost" onClick={onDone} disabled={isPending}>
          Cancelar
        </Button>
      </div>
    </form>
  );
}
