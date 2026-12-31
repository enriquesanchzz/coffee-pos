import { CircleAlert } from "lucide-react";
import { cn } from "@/lib/utils";

// Campos de formulario de la tienda y del registro (rediseño visual de Pata
// de Perro). Misma API que Label/FieldError/Alert de components/ui, con los
// colores de la marca.

export const pdpInput =
  "h-[52px] w-full rounded-pdp-input border border-pdp-border-input bg-pdp-surface px-4 text-base text-pdp-ink placeholder:text-pdp-text-2 focus:border-pdp-ink focus:outline-none aria-[invalid=true]:border-2 aria-[invalid=true]:border-pdp-caramel-dark";

// Campo grande de la cuenta (entrar y contraseñas).
export const pdpBigInput =
  "h-[60px] w-full rounded-[18px] border-2 border-pdp-ink bg-pdp-surface px-[18px] text-xl font-medium text-pdp-ink placeholder:font-normal placeholder:text-pdp-text-2 aria-[invalid=true]:border-pdp-caramel-dark";

export const pdpBigButton =
  "inline-flex min-h-[66px] w-full items-center justify-center rounded-[20px] bg-pdp-ink px-5 text-[21px] font-bold text-pdp-surface disabled:cursor-not-allowed disabled:opacity-40";

export const pdpTextarea =
  "min-h-[104px] w-full rounded-pdp-input border border-pdp-border-input bg-pdp-surface px-4 py-3 text-base text-pdp-ink placeholder:text-pdp-text-2 focus:border-pdp-ink focus:outline-none aria-[invalid=true]:border-2 aria-[invalid=true]:border-pdp-caramel-dark";

export const pdpPrimaryButton =
  "inline-flex items-center justify-center rounded-pdp-btn bg-pdp-ink px-5 text-base font-semibold text-pdp-surface disabled:cursor-not-allowed disabled:opacity-40";

export const pdpSecondaryButton =
  "inline-flex items-center justify-center rounded-pdp-btn border border-pdp-border bg-pdp-surface px-5 text-base font-medium text-pdp-ink hover:border-pdp-ink";

export function PdpLabel({ htmlFor, children, className }: { htmlFor: string; children: React.ReactNode; className?: string }) {
  return (
    <label htmlFor={htmlFor} className={cn("text-sm font-medium text-pdp-ink", className)}>
      {children}
    </label>
  );
}

// Error de un campo: texto en verde bosque (el caramelo oscuro no llega a
// 4.5:1) con el ícono y el borde del campo en caramelo oscuro.
export function PdpFieldError({ id, children, live = true }: { id?: string; children: React.ReactNode; live?: boolean }) {
  if (!children) return null;
  return (
    <p id={id} role={live ? "alert" : undefined} className="mt-1 flex items-start gap-1.5 text-[13px] font-medium text-pdp-ink">
      <CircleAlert className="mt-px h-4 w-4 flex-shrink-0 text-pdp-caramel-dark" strokeWidth={2} aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}

// Aviso de todo el formulario (errores del envío, productos quitados).
export function PdpAlert({ children, tone = "error" }: { children: React.ReactNode; tone?: "error" | "warning" }) {
  return (
    <div
      role="alert"
      className={cn(
        "flex items-start gap-2 rounded-[18px] border-2 bg-pdp-surface p-3 text-sm font-medium text-pdp-ink",
        tone === "error" ? "border-pdp-caramel-dark" : "border-pdp-honey"
      )}
    >
      <CircleAlert className="mt-px h-4 w-4 flex-shrink-0 text-pdp-caramel-dark" strokeWidth={2} aria-hidden="true" />
      <div>{children}</div>
    </div>
  );
}
