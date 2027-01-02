"use client";

import { useEffect, useState } from "react";
import { getPhotoCutouts as getPhotoCutoutsAction, setPhotoCutout as setPhotoCutoutAction } from "@/actions/pet-shop";
import { useToast } from "@/components/ui/toast";
import { withActionErrors } from "@/lib/action-result";
import type { PhotoCutoutState } from "@/lib/photo-cutouts";

const getPhotoCutouts = withActionErrors(getPhotoCutoutsAction);
const setPhotoCutout = withActionErrors(setPhotoCutoutAction);

// Cuánto se espera a que salgan los recortes (unos segundos por foto).
const POLL_MS = 3000;
const POLLS_MAX = 40;

// "Sin fondo" de cada foto en la tienda (lib/photo-cutouts.ts): cómo se ve y
// un interruptor para dejar la original. Se guarda al momento.
export function PhotoBackgrounds({ photos, employeeId }: { photos: string[]; employeeId: string }) {
  const notify = useToast();
  const [states, setStates] = useState<PhotoCutoutState[]>([]);
  const key = photos.join("|");
  useEffect(() => {
    const urls = key ? key.split("|") : [];
    if (urls.length === 0) {
      setStates([]);
      return;
    }
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = async (left: number) => {
      try {
        const next = await getPhotoCutouts({ employeeId, urls });
        if (stopped) return;
        setStates(next);
        if (left > 0 && next.some((s) => s.pending)) timer = setTimeout(() => void load(left - 1), POLL_MS);
      } catch {
        // Sin conexión: la foto sigue como está; se vuelve a ver al abrir.
      }
    };
    void load(POLLS_MAX);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [key, employeeId]);

  const shown = states.filter((s) => s.pending || s.cutoutUrl);
  if (shown.length === 0) return null;

  async function change(url: string, enabled: boolean) {
    const put = (value: boolean) => setStates((list) => list.map((s) => (s.url === url ? { ...s, enabled: value } : s)));
    put(enabled);
    try {
      await setPhotoCutout({ employeeId, url, enabled });
      notify(enabled ? "La foto sale sin fondo en la tienda." : "La foto sale como la subiste.");
    } catch (err) {
      put(!enabled);
      notify(err instanceof Error ? err.message : "No se pudo guardar.", "error");
    }
  }

  return (
    <fieldset className="flex flex-col gap-2 text-sm">
      <legend className="font-medium">Cómo salen en la tienda</legend>
      <ul className="flex flex-wrap gap-3">
        {shown.map((s) => {
          const n = photos.indexOf(s.url) + 1;
          return (
            <li key={s.url} className="flex w-28 flex-col gap-1">
              <div className="flex h-28 w-28 items-center justify-center overflow-hidden rounded-md bg-pdp-honey">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={s.enabled && s.cutoutUrl ? s.cutoutUrl : s.url}
                  alt={`Foto ${n} en la tienda`}
                  className={s.enabled && s.cutoutUrl ? "h-full w-full object-contain p-2" : "h-full w-full object-cover"}
                />
              </div>
              {s.pending ? (
                <span className="text-muted-foreground">Quitando el fondo…</span>
              ) : (
                <label className="flex min-h-9 items-center gap-2">
                  <input type="checkbox" checked={s.enabled} onChange={(e) => void change(s.url, e.target.checked)} />
                  Sin fondo
                </label>
              )}
            </li>
          );
        })}
      </ul>
      <span className="text-muted-foreground">Si el recorte no quedó bien, apágalo y sale la foto como la subiste.</span>
    </fieldset>
  );
}
