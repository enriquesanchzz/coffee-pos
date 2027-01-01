"use client";

import * as React from "react";
import { ChevronLeft, X } from "lucide-react";
import { cn } from "@/lib/utils";

// Modal simple y controlado, sin Radix. Cubre lo que el POS necesita hoy
// (checkout, apertura de turno). El día que se necesite algo más complejo
// (anidar diálogos, portales) migrar a @radix-ui/react-dialog — ya
// contemplado en el ADR de stack.
//
// Accesibilidad básica: Esc cierra, botón "Cerrar" visible, el foco entra
// al diálogo al abrir, Tab/Shift+Tab no se salen de él, y al cerrar el foco
// regresa al elemento que lo abrió.
//
// placement="drawer" ancla el panel a la derecha, a la izquierda de la
// columna del carrito del POS (320px en tablet, 360px en escritorio), para
// que la cuenta siga visible mientras se personaliza un producto. En
// celular ocupa todo el ancho.
//
// placement="nav": menú junto a la barra de módulos (sidebar.tsx, 92px);
// en celular, sobre sus botones. Desde md la barra sigue a la vista y se
// puede tocar para cambiar de menú.
//
// placement="page": pantalla completa con "Volver" (conteo del corte,
// movimiento de caja, abono); desde md, al lado de la barra de módulos.
const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function Dialog({
  open,
  onOpenChange,
  title,
  children,
  className,
  placement = "center",
  subtitle,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: string;
  children: React.ReactNode;
  className?: string;
  placement?: "center" | "drawer" | "nav" | "page";
  // Debajo del título; solo en placement="page".
  subtitle?: string;
}) {
  const panelRef = React.useRef<HTMLDivElement>(null);
  const titleId = React.useId();
  const onOpenChangeRef = React.useRef(onOpenChange);
  onOpenChangeRef.current = onOpenChange;

  React.useEffect(() => {
    if (!open) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const panel = panelRef.current;
    // Primer campo del diálogo (no el botón de cerrar), si existe.
    const focusables = panel ? Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)) : [];
    const firstField = focusables.find((el) => !el.dataset.dialogClose) ?? focusables[0];
    (firstField ?? panel)?.focus();

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.stopPropagation();
        onOpenChangeRef.current(false);
        return;
      }
      if (e.key !== "Tab" || !panelRef.current) return;
      const items = Array.from(panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE));
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      previouslyFocused?.focus?.();
    };
  }, [open]);

  if (!open) return null;

  const header = (
    <div className="mb-4 flex items-start justify-between gap-4">
      {title ? (
        <h2 id={titleId} className="text-lg font-semibold">
          {title}
        </h2>
      ) : (
        <span />
      )}
      <button
        type="button"
        data-dialog-close="true"
        onClick={() => onOpenChange(false)}
        className="-mr-2 -mt-1 flex h-11 w-11 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
        aria-label="Cerrar"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );

  if (placement === "drawer") {
    return (
      <div className="fixed inset-0 z-50 bg-black/20" onClick={() => onOpenChange(false)}>
        <div
          ref={panelRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby={title ? titleId : undefined}
          tabIndex={-1}
          className={cn(
            "fixed bottom-0 right-0 top-0 flex w-full max-w-[420px] flex-col overflow-y-auto border-l border-border bg-background p-6 shadow-lg outline-none md:right-[360px] lg:right-[400px] xl:right-[440px]",
            className
          )}
          onClick={(e) => e.stopPropagation()}
        >
          {header}
          {children}
        </div>
      </div>
    );
  }

  if (placement === "page") {
    return (
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        tabIndex={-1}
        className={cn(
          "fixed inset-0 z-50 flex flex-col gap-3 overflow-y-auto bg-background px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-3 outline-none md:left-[92px] md:gap-4 md:px-6 md:pt-4",
          className
        )}
      >
        <div className="flex flex-shrink-0 items-center gap-3">
          <button
            type="button"
            data-dialog-close="true"
            onClick={() => onOpenChange(false)}
            aria-label="Volver"
            className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-full border border-border bg-card hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <ChevronLeft className="h-5 w-5" aria-hidden="true" />
          </button>
          <div className="min-w-0">
            <h2 id={titleId} className="text-2xl font-semibold leading-7">
              {title}
            </h2>
            {subtitle && <p className="truncate text-base text-muted-foreground">{subtitle}</p>}
          </div>
        </div>
        {children}
      </div>
    );
  }

  if (placement === "nav") {
    return (
      <div className="fixed inset-0 z-50 bg-black/20 md:left-[92px]" onClick={() => onOpenChange(false)}>
        <div
          ref={panelRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby={title ? titleId : undefined}
          tabIndex={-1}
          className={cn(
            "fixed inset-x-3 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] max-h-[calc(100dvh-7rem)] overflow-y-auto rounded-3xl border border-border bg-card p-5 shadow-lg outline-none md:inset-x-auto md:bottom-auto md:left-[104px] md:top-3 md:max-h-[calc(100dvh-1.5rem)] md:w-[360px]",
            className
          )}
          onClick={(e) => e.stopPropagation()}
        >
          {header}
          {children}
        </div>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={() => onOpenChange(false)}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        tabIndex={-1}
        className={cn(
          "max-h-[calc(100vh-2rem)] w-full max-w-md overflow-y-auto rounded-lg border border-border bg-background p-6 shadow-lg outline-none",
          className
        )}
        onClick={(e) => e.stopPropagation()}
      >
        {header}
        {children}
      </div>
    </div>
  );
}
