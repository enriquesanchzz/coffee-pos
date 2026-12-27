"use client";

import { useRef, useState } from "react";
import { ChevronLeft, ChevronRight, ImageIcon, Star, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

// Varias fotos (galería del producto). La primera es la principal: la que
// ve el POS y la portada de la tienda. Se pueden subir varias a la vez,
// quitar y ordenar: arrastrando (mouse) o con ◀ ▶ (touch y teclado); la
// galería de la tienda sigue este orden. Mismo /api/uploads que ImageUpload.
export const MAX_PRODUCT_PHOTOS = 8;

export function MultiImageUpload({
  id,
  label,
  value,
  onChange,
  hint,
  max = MAX_PRODUCT_PHOTOS,
}: {
  id: string;
  label: string;
  value: string[];
  onChange: (urls: string[]) => void;
  hint?: string;
  max?: number;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(0);
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const [dragOver, setDragOver] = useState<number | null>(null);
  const notify = useToast();
  // Las subidas terminan en cualquier orden: se acumulan sobre la lista más reciente.
  const latest = useRef(value);
  latest.current = value;

  async function upload(file: File): Promise<string | null> {
    try {
      const body = new FormData();
      body.append("file", file);
      const res = await fetch("/api/uploads", { method: "POST", body });
      const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!res.ok || !data.url) throw new Error(data.error ?? "No se pudo subir la imagen.");
      return data.url;
    } catch (err) {
      notify(
        err instanceof TypeError
          ? "Sin conexión con el servidor — intenta de nuevo."
          : err instanceof Error
            ? `${file.name}: ${err.message}`
            : "No se pudo subir la imagen.",
        "error"
      );
      return null;
    }
  }

  async function handleFiles(files: File[]) {
    const room = max - latest.current.length;
    if (room <= 0) return;
    if (files.length > room) notify(`Máximo ${max} fotos: se subirán ${room}.`, "error");
    const batch = files.slice(0, room);
    setUploading((n) => n + batch.length);
    for (const file of batch) {
      const url = await upload(file);
      setUploading((n) => n - 1);
      if (url) onChange([...latest.current, url]);
    }
    if (inputRef.current) inputRef.current.value = "";
  }

  function move(from: number, to: number) {
    if (to < 0 || to >= value.length || from === to) return;
    const next = [...value];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    onChange(next);
  }

  return (
    <div className="flex flex-col gap-1">
      <Label htmlFor={id}>{label}</Label>
      <ul className="flex flex-wrap gap-3">
        {value.map((url, i) => (
          <li
            key={url}
            className={cn("relative", dragFrom === i && "opacity-40")}
            aria-label={i === 0 ? "Foto principal" : `Foto ${i + 1}`}
            draggable={value.length > 1}
            onDragStart={(e) => {
              setDragFrom(i);
              e.dataTransfer.effectAllowed = "move";
            }}
            onDragOver={(e) => {
              if (dragFrom === null) return;
              e.preventDefault();
              setDragOver(i);
            }}
            onDragLeave={() => setDragOver((o) => (o === i ? null : o))}
            onDrop={(e) => {
              e.preventDefault();
              if (dragFrom !== null) move(dragFrom, i);
              setDragFrom(null);
              setDragOver(null);
            }}
            onDragEnd={() => {
              setDragFrom(null);
              setDragOver(null);
            }}
          >
            <div
              className={cn(
                "h-24 w-24 overflow-hidden rounded-md border bg-muted",
                i === 0 && "ring-2 ring-primary",
                value.length > 1 && "cursor-grab active:cursor-grabbing",
                dragOver === i && dragFrom !== i && "ring-2 ring-offset-2 ring-foreground"
              )}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={url}
                alt={i === 0 ? "Foto principal" : `Foto ${i + 1}`}
                className="pointer-events-none h-full w-full object-cover"
              />
            </div>
            {i === 0 ? (
              <span className="absolute bottom-1 left-1 rounded bg-primary px-1.5 py-0.5 text-[10px] font-semibold text-primary-foreground">
                Principal
              </span>
            ) : (
              <button
                type="button"
                aria-label={`Hacer principal la foto ${i + 1}`}
                title="Hacer principal"
                className="absolute bottom-1 left-1 inline-flex h-7 w-7 items-center justify-center rounded bg-background/90 shadow"
                onClick={() => onChange([url, ...value.filter((u) => u !== url)])}
              >
                <Star className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
            {value.length > 1 && (
              <div className="absolute bottom-1 right-1 flex gap-0.5">
                <button
                  type="button"
                  aria-label={`Mover la foto ${i + 1} a la izquierda`}
                  title="Mover a la izquierda"
                  disabled={i === 0}
                  className="inline-flex h-7 w-7 items-center justify-center rounded bg-background/90 shadow disabled:opacity-30"
                  onClick={() => move(i, i - 1)}
                >
                  <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label={`Mover la foto ${i + 1} a la derecha`}
                  title="Mover a la derecha"
                  disabled={i === value.length - 1}
                  className="inline-flex h-7 w-7 items-center justify-center rounded bg-background/90 shadow disabled:opacity-30"
                  onClick={() => move(i, i + 1)}
                >
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            )}
            <button
              type="button"
              aria-label={`Quitar la foto ${i + 1}`}
              title="Quitar"
              className="absolute right-1 top-1 inline-flex h-7 w-7 items-center justify-center rounded bg-background/90 shadow"
              onClick={() => onChange(value.filter((u) => u !== url))}
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </li>
        ))}
        {Array.from({ length: uploading }, (_, i) => (
          <li key={`subiendo-${i}`} className="flex h-24 w-24 items-center justify-center rounded-md border bg-muted text-xs text-muted-foreground">
            Subiendo…
          </li>
        ))}
        {value.length + uploading < max && (
          <li>
            <Button
              type="button"
              variant="outline"
              className="flex h-24 w-24 flex-col gap-1 text-xs"
              onClick={() => inputRef.current?.click()}
            >
              <ImageIcon className="h-5 w-5" aria-hidden="true" />
              {value.length === 0 ? "Subir fotos" : "Agregar"}
            </Button>
          </li>
        )}
      </ul>
      <input
        ref={inputRef}
        id={id}
        type="file"
        multiple
        accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
        className="sr-only"
        tabIndex={-1}
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          if (files.length) void handleFiles(files);
        }}
      />
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}
