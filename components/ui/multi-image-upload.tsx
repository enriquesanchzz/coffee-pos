"use client";

import { useRef, useState } from "react";
import { ImageIcon, Star, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

// Varias fotos (galería del producto). La primera es la principal: la que
// ve el POS y la portada de la tienda. Se pueden subir varias a la vez,
// quitar y elegir cuál es la principal. Mismo /api/uploads que ImageUpload.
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

  return (
    <div className="flex flex-col gap-1">
      <Label htmlFor={id}>{label}</Label>
      <ul className="flex flex-wrap gap-3">
        {value.map((url, i) => (
          <li key={url} className="relative">
            <div className={cn("h-24 w-24 overflow-hidden rounded-md border bg-muted", i === 0 && "ring-2 ring-primary")}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={url} alt={i === 0 ? "Foto principal" : `Foto ${i + 1}`} className="h-full w-full object-cover" />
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
