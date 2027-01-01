"use client";

import { cn } from "@/lib/utils";

// Interruptor de encendido: se guarda al tocarlo.
export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (checked: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="flex h-11 w-14 flex-shrink-0 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-60"
    >
      <span className={cn("flex h-7 w-12 items-center rounded-full p-1 transition-colors motion-reduce:transition-none", checked ? "bg-primary dark:bg-foreground" : "bg-muted-foreground")}>
        <span className={cn("h-5 w-5 rounded-full bg-card transition-transform motion-reduce:transition-none", checked && "translate-x-5")} />
      </span>
    </button>
  );
}
