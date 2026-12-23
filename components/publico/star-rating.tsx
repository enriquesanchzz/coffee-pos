"use client";

import { useId } from "react";
import { Star } from "lucide-react";
import { cn } from "@/lib/utils";
import { RATING_LABELS } from "@/lib/reviews-shared";

// Selector de 1 a 5 estrellas: un grupo de radios (teclado y lector de
// pantalla), con estrellas grandes para el dedo.
export function StarPicker({
  label,
  value,
  onChange,
  name,
}: {
  label: string;
  value: number;
  onChange: (n: number) => void;
  name?: string;
}) {
  const id = useId();
  return (
    <fieldset className="flex flex-col gap-1">
      <legend className="text-sm font-medium text-pdp-ink">{label}</legend>
      <div className="flex items-center gap-1">
        {[1, 2, 3, 4, 5].map((n) => (
          <label key={n} className="cursor-pointer">
            <input
              type="radio"
              className="peer sr-only"
              name={name ?? id}
              value={n}
              checked={value === n}
              onChange={() => onChange(n)}
              aria-label={`${n} ${n === 1 ? "estrella" : "estrellas"}: ${RATING_LABELS[n]}`}
            />
            <span className="flex h-11 w-11 items-center justify-center rounded-full peer-focus-visible:ring-2 peer-focus-visible:ring-pdp-ink">
              <Star
                className={cn("h-8 w-8", n <= value ? "fill-pdp-honey text-pdp-caramel-dark" : "text-pdp-border-input")}
                strokeWidth={1.75}
                aria-hidden="true"
              />
            </span>
          </label>
        ))}
        <span className="ml-1 text-sm text-pdp-text-2" aria-live="polite">
          {value ? RATING_LABELS[value] : ""}
        </span>
      </div>
    </fieldset>
  );
}

// Estrellas de solo lectura (promedio o una opinión).
export function StarsShow({ value, className }: { value: number; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-0.5", className)} aria-hidden="true">
      {[1, 2, 3, 4, 5].map((n) => (
        <Star
          key={n}
          className={cn("h-4 w-4", n <= Math.round(value) ? "fill-pdp-honey text-pdp-caramel-dark" : "text-pdp-border-input")}
          strokeWidth={1.75}
        />
      ))}
    </span>
  );
}
