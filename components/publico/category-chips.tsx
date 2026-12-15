"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

// Chips de la tienda (categorías, orden, talla, condición). En el celular
// la fila de categorías se desliza de lado: mientras haya más chips fuera
// de la vista, ese borde se desvanece y muestra una flecha (que también
// desliza al tocarla), para que se note que hay más opciones.
export function CategoryChips<T extends string>({
  options,
  value,
  onChange,
  label = "Categoría",
  scroll = true,
}: {
  // tint: color de la categoría (clase bg-pdp-tint-N) cuando no está elegida.
  // disabled: se ve pero no se puede elegir (ej. una talla sin productos).
  options: readonly { value: T; label: string; tint?: string; disabled?: boolean }[];
  value: T;
  onChange: (value: T) => void;
  label?: string;
  // Fila con scroll horizontal en el celular; false = se acomodan en varias.
  scroll?: boolean;
}) {
  const row = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState({ left: false, right: false });

  const measure = useCallback(() => {
    const el = row.current;
    if (!el || !scroll) return;
    const left = el.scrollLeft > 4;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 4;
    setMore((m) => (m.left === left && m.right === right ? m : { left, right }));
  }, [scroll]);

  useEffect(() => {
    measure();
    const el = row.current;
    if (!el || !scroll || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [measure, scroll, options.length]);

  // La elegida (ej. al llegar con ?categoria=limpieza) queda a la vista.
  useEffect(() => {
    if (!scroll) return;
    const el = row.current?.querySelector<HTMLElement>('[aria-pressed="true"]');
    el?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [scroll, value]);

  const nudge = (dir: 1 | -1) => {
    const el = row.current;
    if (el) el.scrollBy({ left: dir * el.clientWidth * 0.7, behavior: "smooth" });
  };

  const chips = (
    <div
      ref={row}
      role="group"
      aria-label={label}
      onScroll={scroll ? measure : undefined}
      className={cn(
        "flex gap-2",
        scroll ? "pdp-scroll-x -mx-5 overflow-x-auto scroll-px-5 px-5 pb-1 md:mx-0 md:flex-wrap md:px-0" : "flex-wrap"
      )}
    >
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={active}
            disabled={o.disabled && !active}
            onClick={() => onChange(o.value)}
            className={cn(
              "inline-flex min-h-11 flex-shrink-0 items-center whitespace-nowrap rounded-full border px-4 text-sm font-medium",
              "disabled:cursor-not-allowed disabled:border-dashed disabled:opacity-40",
              active
                ? "border-pdp-ink bg-pdp-ink text-pdp-surface"
                : o.tint
                  ? cn("border-transparent text-pdp-ink enabled:hover:border-pdp-ink", o.tint)
                  : "border-pdp-border bg-pdp-surface text-pdp-ink enabled:hover:border-pdp-ink"
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );

  if (!scroll) return chips;
  const edge = "pointer-events-none absolute inset-y-0 z-10 flex w-14 items-center md:hidden";
  const arrow =
    "pointer-events-auto inline-flex h-8 w-8 items-center justify-center rounded-full border border-pdp-border bg-pdp-surface text-pdp-ink shadow-sm";
  return (
    <div className="relative" data-testid="fila-categorias" data-more-left={more.left} data-more-right={more.right}>
      {chips}
      {/* Flechas solo para el dedo/ratón: con teclado se recorre con Tab. */}
      {more.left && (
        <div className={cn(edge, "-left-5 justify-start bg-gradient-to-r from-pdp-bg via-pdp-bg to-transparent pl-1")}>
          <button type="button" tabIndex={-1} aria-hidden="true" onClick={() => nudge(-1)} className={arrow}>
            <ChevronLeft className="h-4 w-4" strokeWidth={2} />
          </button>
        </div>
      )}
      {more.right && (
        <div className={cn(edge, "-right-5 justify-end bg-gradient-to-l from-pdp-bg via-pdp-bg to-transparent pr-1")}>
          <button type="button" tabIndex={-1} aria-hidden="true" onClick={() => nudge(1)} className={arrow}>
            <ChevronRight className="h-4 w-4" strokeWidth={2} />
          </button>
        </div>
      )}
    </div>
  );
}
