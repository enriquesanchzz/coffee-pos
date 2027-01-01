"use client";

import { Delete } from "lucide-react";
import { CASH_KEYS } from "@/lib/cash-keypad";
import { cn } from "@/lib/utils";

const keyClass =
  "flex min-h-14 items-center justify-center rounded-2xl text-2xl font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-40";
const digitClass = cn(keyClass, "border border-border bg-card hover:bg-muted");
const editClass = cn(keyClass, "bg-secondary text-secondary-foreground hover:bg-secondary/80");

// Teclado numérico del cobro, los apartados y la caja. Qué hace cada tecla con lo
// capturado: lib/cash-keypad.ts.
export function CashKeypad({
  disabled,
  onKey,
  onClear,
  extra,
  className,
}: {
  disabled?: boolean;
  onKey: (key: string) => void;
  // La tecla de abajo a la izquierda: "Borrar", o la que se dé en `extra`.
  onClear?: () => void;
  extra?: { label: string; ariaLabel?: string; onPress: () => void };
  className?: string;
}) {
  const digit = (key: string) => (
    <button key={key} type="button" disabled={disabled} onClick={() => onKey(key)} className={digitClass}>
      {key}
    </button>
  );
  return (
    <div role="group" aria-label="Teclado numérico" className={cn("grid grid-cols-3 gap-2 lg:gap-2.5", className)}>
      {CASH_KEYS.slice(0, 9).map(digit)}
      <button
        type="button"
        disabled={disabled}
        onClick={extra?.onPress ?? onClear}
        aria-label={extra?.ariaLabel}
        className={cn(editClass, extra?.label === "." ? undefined : "text-lg max-sm:text-base")}
      >
        {extra?.label ?? "Borrar"}
      </button>
      {digit("0")}
      <button
        type="button"
        disabled={disabled}
        onClick={() => onKey("Backspace")}
        aria-label="Quitar la última cifra"
        className={editClass}
      >
        <Delete className="h-7 w-7" aria-hidden="true" />
      </button>
    </div>
  );
}
