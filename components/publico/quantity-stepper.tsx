"use client";

import { Minus, Plus } from "lucide-react";
import { cn } from "@/lib/utils";

// Cantidad de la tienda: botones circulares negros. "md" (detalle) mide
// 44 px; "sm" (carrito) dibuja 32 px con área táctil de 44 px.
export function QuantityStepper({
  value,
  onDecrement,
  onIncrement,
  canDecrement,
  canIncrement,
  itemName,
  size = "md",
  className,
}: {
  value: number;
  onDecrement: () => void;
  onIncrement: () => void;
  canDecrement: boolean;
  canIncrement: boolean;
  // Para los nombres accesibles ("Quitar uno de …").
  itemName?: string;
  size?: "sm" | "md";
  className?: string;
}) {
  const circle = size === "md" ? "h-11 w-11" : "h-8 w-8";
  const button = cn(
    "group inline-flex items-center justify-center rounded-full disabled:cursor-not-allowed",
    size === "sm" ? "h-11 w-11" : ""
  );
  const inner = cn(
    "inline-flex items-center justify-center rounded-full bg-pdp-ink text-pdp-surface group-disabled:opacity-30",
    circle
  );
  return (
    <div
      role="group"
      aria-label={itemName ? `Cantidad de ${itemName}` : "Cantidad"}
      className={cn("inline-flex items-center rounded-full bg-pdp-surface", size === "md" ? "gap-2 p-1.5" : "gap-0", className)}
    >
      <button
        type="button"
        aria-label={itemName ? `Quitar uno de ${itemName}` : "Menos"}
        disabled={!canDecrement}
        onClick={onDecrement}
        className={button}
      >
        <span className={inner}>
          <Minus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
        </span>
      </button>
      <span className="min-w-6 text-center text-base font-semibold tabular-nums" aria-live="polite">
        {value}
      </span>
      <button
        type="button"
        aria-label={itemName ? `Agregar uno de ${itemName}` : "Más"}
        disabled={!canIncrement}
        onClick={onIncrement}
        className={button}
      >
        <span className={inner}>
          <Plus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
        </span>
      </button>
    </div>
  );
}
