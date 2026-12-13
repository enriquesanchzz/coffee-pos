"use client";

import { cn } from "@/lib/utils";

// Chips de categoría de la tienda: fila con scroll horizontal en el celular.
// Botones con aria-pressed (el filtro es en el navegador, sin URL).
export function CategoryChips<T extends string>({
  options,
  value,
  onChange,
  label = "Categoría",
  scroll = true,
}: {
  // tint: color de la categoría (clase bg-pdp-tint-N) cuando no está elegida.
  options: readonly { value: T; label: string; tint?: string }[];
  value: T;
  onChange: (value: T) => void;
  label?: string;
  // Fila con scroll horizontal en el celular; false = se acomodan en varias.
  scroll?: boolean;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn(
        "flex gap-2",
        scroll ? "pdp-scroll-x -mx-5 overflow-x-auto px-5 pb-1 md:mx-0 md:flex-wrap md:px-0" : "flex-wrap"
      )}
    >
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(o.value)}
            className={cn(
              "inline-flex min-h-11 flex-shrink-0 items-center whitespace-nowrap rounded-full border px-4 text-sm font-medium",
              active
                ? "border-pdp-ink bg-pdp-ink text-pdp-surface"
                : o.tint
                  ? cn("border-transparent text-pdp-ink hover:border-pdp-ink", o.tint)
                  : "border-pdp-border bg-pdp-surface text-pdp-ink hover:border-pdp-ink"
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
