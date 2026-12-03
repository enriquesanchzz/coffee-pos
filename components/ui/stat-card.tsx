import * as React from "react";
import { cn } from "@/lib/utils";

// Tarjeta de indicador (KPI) en el color de acento de Apariencia: destaca
// los números clave sobre el resto de la página, que es casi todo blanco.
// El texto usa primary-foreground (contraste calculado en lib/theme.ts).
export function StatCard({
  label,
  value,
  hint,
  className,
  children,
}: {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  className?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className={cn("flex flex-col gap-0.5 rounded-lg bg-primary p-4 text-primary-foreground shadow-sm", className)}>
      <p className="text-xs font-medium opacity-85">{label}</p>
      <div className="break-words text-xl font-bold tabular-nums sm:text-2xl">{value}</div>
      {hint && <p className="text-xs opacity-85">{hint}</p>}
      {children}
    </div>
  );
}
