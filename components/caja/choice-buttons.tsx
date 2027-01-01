"use client";

import { cn } from "@/lib/utils";

// Una opción entre pocas, en botones grandes del mismo ancho.
export function ChoiceButtons<T extends string>({
  label,
  options,
  value,
  onChange,
  disabled,
}: {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  disabled?: boolean;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-shrink-0 gap-2">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          disabled={disabled}
          onClick={() => onChange(option.value)}
          className={cn(
            "min-h-14 min-w-0 flex-auto basis-0 rounded-2xl border px-1.5 text-sm font-semibold sm:max-md:text-base lg:text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2",
            value === option.value ? "border-primary bg-primary text-primary-foreground dark:border-foreground" : "border-border bg-card hover:bg-muted"
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
