"use client";

import { forwardRef } from "react";

// Monto en grande que se llena con el teclado de la pantalla o el físico.
// inputMode="none": en la tablet no se abre además el del sistema.
export const AmountField = forwardRef<
  HTMLInputElement,
  { id: string; label: string; value: string; disabled?: boolean; onChange: (value: string) => void }
>(function AmountField({ id, label, value, disabled, onChange }, ref) {
  return (
    <div className="flex min-h-20 min-w-0 flex-shrink-0 flex-col justify-center rounded-2xl border-2 border-primary bg-card dark:border-foreground px-4 focus-within:ring-2 focus-within:ring-primary focus-within:ring-offset-2">
      <label htmlFor={id} className="text-base text-muted-foreground">
        {label}
      </label>
      <div className="flex items-baseline text-3xl font-semibold tabular-nums">
        <span aria-hidden="true">$</span>
        <input
          id={id}
          ref={ref}
          inputMode="none"
          autoComplete="off"
          placeholder="0"
          value={value}
          disabled={disabled}
          onChange={(e) => /^\d{0,6}(\.\d{0,2})?$/.test(e.target.value) && onChange(e.target.value)}
          className="w-full min-w-0 bg-transparent outline-none placeholder:text-muted-foreground"
        />
      </div>
    </div>
  );
});
