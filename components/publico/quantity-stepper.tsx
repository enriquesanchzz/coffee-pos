"use client";

import { Minus, Plus } from "lucide-react";

// Cantidad en el carrito: − y + de 44 px. En 1, − quita el producto.
export function QuantityStepper({
  value,
  itemName,
  canIncrement,
  onDecrement,
  onIncrement,
}: {
  value: number;
  itemName: string;
  canIncrement: boolean;
  onDecrement: () => void;
  onIncrement: () => void;
}) {
  const button =
    "inline-flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full bg-pdp-bg text-pdp-ink active:scale-95 disabled:cursor-not-allowed disabled:opacity-40";
  return (
    <div role="group" aria-label={`Cantidad de ${itemName}`} className="inline-flex items-center">
      <button
        type="button"
        aria-label={value > 1 ? `Quitar uno de ${itemName}` : `Quitar ${itemName}`}
        onClick={onDecrement}
        className={button}
      >
        <Minus className="h-5 w-5" strokeWidth={2} aria-hidden="true" />
      </button>
      <span className="min-w-8 text-center text-lg font-semibold tabular-nums" aria-live="polite">
        {value}
      </span>
      <button type="button" aria-label={`Agregar uno de ${itemName}`} disabled={!canIncrement} onClick={onIncrement} className={button}>
        <Plus className="h-5 w-5" strokeWidth={2} aria-hidden="true" />
      </button>
    </div>
  );
}
