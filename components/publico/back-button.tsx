"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { ChevronLeft } from "lucide-react";
import { cn } from "@/lib/utils";

// Páginas de la tienda vistas en esta pestaña sin recargar. history.length
// no sirve: cuenta lo de antes (WhatsApp, Google, about:blank) y "atrás"
// sacaría al cliente del sitio.
let storeVisits = 0;

// Lo llama el encabezado (StoreNav), presente en todas las páginas públicas.
export function useTrackStoreVisits() {
  const pathname = usePathname();
  useEffect(() => {
    storeVisits += 1;
  }, [pathname]);
}

// Botón "‹ Volver" de la tienda: regresa con el historial (conserva búsqueda
// y filtros) si el cliente vino de otra página de la tienda; si la abrió
// directa (link, QR, pantalla de inicio), va a `fallbackHref`.
export function BackButton({
  label,
  fallbackHref,
  className,
  iconOnly = false,
}: {
  label: string;
  fallbackHref: string;
  className?: string;
  // Solo la flecha, redonda (sobre la foto del producto en celular).
  iconOnly?: boolean;
}) {
  const router = useRouter();
  return (
    <button
      type="button"
      onClick={() => {
        if (storeVisits > 1) router.back();
        else router.push(fallbackHref);
      }}
      aria-label={iconOnly ? label : undefined}
      className={cn(
        iconOnly
          ? "inline-flex h-12 w-12 items-center justify-center rounded-full bg-pdp-surface text-pdp-ink"
          : "inline-flex h-11 items-center gap-1 self-start rounded-full border border-pdp-border bg-pdp-surface pl-2.5 pr-4 text-sm font-semibold text-pdp-ink hover:border-pdp-ink",
        className
      )}
    >
      <ChevronLeft className={iconOnly ? "h-6 w-6" : "h-5 w-5"} strokeWidth={2} aria-hidden="true" />
      {!iconOnly && label}
    </button>
  );
}
