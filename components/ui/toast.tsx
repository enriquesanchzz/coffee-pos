"use client";

import { createContext, useCallback, useContext, useRef, useState } from "react";
import { cn } from "@/lib/utils";

type ToastVariant = "success" | "error" | "info";
type ToastAction = { label: string; onClick: () => void };
// "catalogo": en el POS, sobre la columna del catálogo y no sobre la cuenta
// (H8, auditoría dic 2026: dos "Deshacer" apilados tapaban Cobrar y el
// subtotal). El ancho de la cuenta es el de pos-workspace.tsx.
type ToastPlacement = "default" | "catalogo";
type ToastOptions = { placement?: ToastPlacement };
type Toast = { id: number; variant: ToastVariant; message: string; action?: ToastAction; placement: ToastPlacement };

const DURATION_MS = 3500;
// Con botón de acción (ej. "Deshacer") se deja más tiempo en pantalla —
// hay que darle tiempo a la mano, no solo al ojo.
const DURATION_WITH_ACTION_MS = 6000;

// Fondo sólido (a diferencia de <Alert>, pensado para vivir dentro de una
// tarjeta clara) — este flota sobre cualquier contenido, incluida la barra
// de sesión oscura (SessionBar), donde un fondo translúcido se ve ilegible.
const TOAST_VARIANTS: Record<ToastVariant, string> = {
  success: "border-success bg-success text-success-foreground",
  error: "border-destructive bg-destructive text-destructive-foreground",
  info: "border-neutral-700 bg-neutral-800 text-white",
};

type Notify = (message: string, variant?: ToastVariant, action?: ToastAction, options?: ToastOptions) => void;

const ToastContext = createContext<Notify | null>(null);

// Mensajes de confirmación globales (crear/editar/borrar/cerrar algo, en
// cualquier sección) — antes cada acción exitosa cerraba su diálogo sin
// avisar nada, y el usuario no podía saber si de verdad se guardó. El
// action opcional (ej. "Deshacer") da una salida inmediata a un mis-tap
// en vez de obligar a rehacer todo a mano.
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(0);

  const notify = useCallback<Notify>((message, variant = "success", action, options) => {
    const id = nextId.current++;
    const placement = options?.placement ?? "default";
    // Máximo 3 por lugar: el más viejo se va para no tapar media pantalla.
    setToasts((prev) => {
      const same = prev.filter((t) => t.placement === placement);
      const drop = same.length >= 3 ? same[0].id : null;
      return [...prev.filter((t) => t.id !== drop), { id, variant, message, action, placement }];
    });
    setTimeout(
      () => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      },
      action ? DURATION_WITH_ACTION_MS : DURATION_MS
    );
  }, []);

  const dismiss = useCallback((id: number) => setToasts((prev) => prev.filter((t) => t.id !== id)), []);

  return (
    <ToastContext.Provider value={notify}>
      {children}
      {/* bottom-16 (no bottom-4): toda página autenticada tiene la barra de
          sesión fija de 48px (h-12, AuthenticatedShell/SessionBar) debajo
          del contenido — con bottom-4 el toast quedaba tapado por ella. */}
      <ToastStack
        toasts={toasts.filter((t) => t.placement === "default")}
        className="bottom-16 inset-x-0 items-center sm:items-end"
        onDismiss={dismiss}
      />
      {/* Catálogo del POS: en celular arriba de "Ver cuenta"; desde tablet a
          la izquierda de la columna de la cuenta (360/400/440px). */}
      <ToastStack
        toasts={toasts.filter((t) => t.placement === "catalogo")}
        className="bottom-32 inset-x-0 items-center md:bottom-16 md:right-[360px] md:items-end lg:right-[400px] xl:right-[440px]"
        onDismiss={dismiss}
      />
    </ToastContext.Provider>
  );
}

function ToastStack({ toasts, className, onDismiss }: { toasts: Toast[]; className: string; onDismiss: (id: number) => void }) {
  return (
    <div className={cn("pointer-events-none fixed z-[100] flex flex-col gap-2 px-4 sm:px-6", className)}>
      {toasts.map((t) => (
        <div
          key={t.id}
          role="status"
          data-toast-placement={t.placement}
          className={cn(
            "pointer-events-auto flex w-full max-w-sm items-center justify-between gap-3 rounded-md border px-3 py-2 text-sm shadow-lg",
            TOAST_VARIANTS[t.variant]
          )}
        >
          <span>{t.message}</span>
          {t.action && (
            <button
              type="button"
              className="flex-shrink-0 font-semibold underline underline-offset-2"
              onClick={() => {
                t.action!.onClick();
                onDismiss(t.id);
              }}
            >
              {t.action.label}
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

export function useToast() {
  const notify = useContext(ToastContext);
  if (!notify) throw new Error("useToast debe usarse dentro de ToastProvider.");
  return notify;
}
