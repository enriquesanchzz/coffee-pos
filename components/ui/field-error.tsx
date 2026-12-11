import { cn } from "@/lib/utils";

// Error de UN campo, justo debajo de él (auditoría MF-2). En 14 px como
// cualquier error; para errores de una acción completa, usar
// <Alert variant="error">. Ligarlo al campo con aria-describedby={id}.
// live=false: sin role=alert, para formularios que ya anuncian un mensaje
// general (lib/form-check.ts) y no deben leer cada error por separado.
export function FieldError({
  id,
  className,
  children,
  live = true,
}: {
  id?: string;
  className?: string;
  children: React.ReactNode;
  live?: boolean;
}) {
  if (!children) return null;
  return (
    <p id={id} role={live ? "alert" : undefined} className={cn("mt-1 text-sm text-destructive", className)}>
      {children}
    </p>
  );
}
