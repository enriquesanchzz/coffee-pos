"use client";

import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

// Opción de entrega del carrito: radio real con estilo de tarjeta.
export function DeliveryOption({
  name,
  value,
  checked,
  onChange,
  title,
  detail,
  Icon,
}: {
  name: string;
  value: string;
  checked: boolean;
  onChange: (value: string) => void;
  title: string;
  detail: string;
  Icon: LucideIcon;
}) {
  return (
    <label
      className={cn(
        "relative flex min-h-11 cursor-pointer items-start gap-3 rounded-[18px] border-2 p-3 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-pdp-ink",
        checked ? "border-pdp-ink bg-pdp-honey" : "border-pdp-border bg-pdp-surface hover:border-pdp-ink"
      )}
    >
      <input
        type="radio"
        name={name}
        value={value}
        checked={checked}
        onChange={() => onChange(value)}
        // Invisible pero cubriendo toda la tarjeta: el clic cae en el radio.
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
      />
      <Icon className={cn("mt-0.5 h-5 w-5 flex-shrink-0", checked ? "text-pdp-ink" : "text-pdp-caramel-dark")} strokeWidth={2} aria-hidden="true" />
      <span className="flex min-w-0 flex-col">
        <span className="text-sm font-semibold">{title}</span>
        <span className={cn("text-sm", checked ? "text-pdp-ink" : "text-pdp-text-2")}>{detail}</span>
      </span>
    </label>
  );
}
