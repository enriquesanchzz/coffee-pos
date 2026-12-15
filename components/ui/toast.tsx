"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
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
// Un error hay que leerlo y entenderlo: más tiempo (auditoría 15/12/2026).
const DURATION_ERROR_MS = 7000;

function durationOf(t: Toast) {
  if (t.variant === "error") return DURATION_ERROR_MS;
  return t.action ? DURATION_WITH_ACTION_MS : DURATION_MS;
}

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
    // El tiempo en pantalla lo lleva cada aviso (ToastItem), con pausa.
    setToasts((prev) => {
      const same = prev.filter((t) => t.placement === placement);
      const drop = same.length >= 3 ? same[0].id : null;
      return [...prev.filter((t) => t.id !== drop), { id, variant, message, action, placement }];
    });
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

// Dos regiones vivas montadas desde el primer render (los lectores de
// pantalla, VoiceOver sobre todo, no anuncian regiones que nacen junto con
// su texto): "polite" para éxito/info y "assertive" para errores.
function ToastStack({ toasts, className, onDismiss }: { toasts: Toast[]; className: string; onDismiss: (id: number) => void }) {
  const stack = "flex w-full flex-col gap-2";
  return (
    <div className={cn("pointer-events-none fixed z-[100] flex flex-col gap-2 px-4 sm:px-6", className)}>
      <div aria-live="polite" className={cn(stack, "items-[inherit]")}>
        {toasts
          .filter((t) => t.variant !== "error")
          .map((t) => (
            <ToastItem key={t.id} toast={t} onDismiss={onDismiss} />
          ))}
      </div>
      <div aria-live="assertive" className={cn(stack, "items-[inherit]")}>
        {toasts
          .filter((t) => t.variant === "error")
          .map((t) => (
            <ToastItem key={t.id} toast={t} onDismiss={onDismiss} />
          ))}
      </div>
    </div>
  );
}

// Un aviso: se va solo, pero el tiempo se pausa mientras el mouse o el
// foco están encima, y se puede cerrar con la ×.
function ToastItem({ toast: t, onDismiss }: { toast: Toast; onDismiss: (id: number) => void }) {
  const remaining = useRef(durationOf(t));
  const startedAt = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hovered = useRef(false);
  const focused = useRef(false);

  const start = useCallback(() => {
    if (timer.current) return;
    startedAt.current = Date.now();
    timer.current = setTimeout(() => onDismiss(t.id), remaining.current);
  }, [onDismiss, t.id]);
  const pause = useCallback(() => {
    if (!timer.current) return;
    clearTimeout(timer.current);
    timer.current = null;
    remaining.current = Math.max(1000, remaining.current - (Date.now() - startedAt.current));
  }, []);
  const resumeIfIdle = () => {
    if (!hovered.current && !focused.current) start();
  };

  useEffect(() => {
    start();
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [start]);

  return (
    <div
      role={t.variant === "error" ? "alert" : "status"}
      data-toast-placement={t.placement}
      onMouseEnter={() => {
        hovered.current = true;
        pause();
      }}
      onMouseLeave={() => {
        hovered.current = false;
        resumeIfIdle();
      }}
      onFocus={() => {
        focused.current = true;
        pause();
      }}
      onBlur={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
        focused.current = false;
        resumeIfIdle();
      }}
      className={cn(
        "pointer-events-auto flex w-full max-w-sm items-center justify-between gap-3 rounded-md border py-1 pl-3 pr-1 text-sm shadow-lg",
        TOAST_VARIANTS[t.variant]
      )}
    >
      <span className="py-1">{t.message}</span>
      <span className="flex flex-shrink-0 items-center gap-1">
        {t.action && (
          <button
            type="button"
            className="min-h-9 px-1 font-semibold underline underline-offset-2"
            onClick={() => {
              t.action!.onClick();
              onDismiss(t.id);
            }}
          >
            {t.action.label}
          </button>
        )}
        <button
          type="button"
          aria-label="Cerrar aviso"
          className="inline-flex h-9 w-9 items-center justify-center rounded opacity-80 hover:opacity-100"
          onClick={() => onDismiss(t.id)}
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </span>
    </div>
  );
}

export function useToast() {
  const notify = useContext(ToastContext);
  if (!notify) throw new Error("useToast debe usarse dentro de ToastProvider.");
  return notify;
}
