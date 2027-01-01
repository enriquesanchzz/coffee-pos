"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ChevronLeft, Package } from "lucide-react";
import type { ChipTone } from "@/lib/order-board";
import { cn } from "@/lib/utils";
import { useBusinessSettings } from "./business-settings-context";
import { roundButtonClass } from "./module-classes";

// Pantallas de la operación diaria (Caja, Pedidos, Apartados, Checklists):
// contenido a la izquierda y panel blanco a la derecha con la acción
// principal abajo. En celular el panel es otra pantalla, con "Volver".

export type ModuleTab = { href: string; label: string; count?: number };

// Filtros en una fila que se desliza si no cabe.
export function ModuleTabs({ label, tabs, active }: { label: string; tabs: ModuleTab[]; active: string }) {
  return (
    <nav aria-label={label} className="-mx-4 flex gap-2 overflow-x-auto px-4 py-1 md:-mx-6 md:px-6">
      {tabs.map((tab) => (
        <Link
          key={tab.href}
          href={tab.href}
          aria-current={tab.href === active ? "page" : undefined}
          className={cn(
            "flex min-h-11 flex-shrink-0 items-center whitespace-nowrap rounded-full border px-4 text-base font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2",
            tab.href === active ? "border-primary bg-primary text-primary-foreground dark:border-foreground" : "border-border bg-card hover:bg-muted"
          )}
        >
          {tab.label}
          {tab.count ? <span className="whitespace-pre tabular-nums"> · {tab.count}</span> : null}
        </Link>
      ))}
    </nav>
  );
}

export function ModuleHeader({
  title,
  description,
  action,
  children,
}: {
  title: string;
  description?: React.ReactNode;
  action?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <header className="flex flex-shrink-0 flex-col gap-2 px-4 pb-3 pt-4 md:px-6">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold leading-8">{title}</h1>
          {description && <p className="text-base text-muted-foreground">{description}</p>}
        </div>
        {action}
      </div>
      {children}
    </header>
  );
}

// Qué renglón está abierto, por id: la lista se puede actualizar sola sin
// cambiarlo. Si sale de la lista (se entregó, se canceló), se abre el primero
// y en celular se regresa a la lista.
export function usePanelSelection<T extends { id: string }>(items: T[]) {
  const [selectedId, setSelectedId] = useState<string | null>(items[0]?.id ?? null);
  const [opened, setOpened] = useState(false);
  const found = items.find((i) => i.id === selectedId);
  const selected = found ?? items[0] ?? null;
  const fallbackId = found ? null : (items[0]?.id ?? null);
  useEffect(() => {
    if (found) return;
    setSelectedId(fallbackId);
    setOpened(false);
  }, [found, fallbackId]);
  return {
    selected,
    panelOpen: opened && !!found,
    open: (id: string) => {
      setSelectedId(id);
      setOpened(true);
    },
    close: () => setOpened(false),
  };
}

export function SplitScreen({
  header,
  children,
  panel,
  panelLabel,
  panelOpen,
  onPanelClose,
}: {
  header: React.ReactNode;
  children: React.ReactNode;
  // null: no hay nada elegido y el contenido ocupa todo.
  panel: React.ReactNode | null;
  panelLabel: string;
  // Solo cuenta en celular: desde md el panel siempre está a la vista.
  panelOpen: boolean;
  onPanelClose: () => void;
}) {
  const closeRef = useRef(onPanelClose);
  closeRef.current = onPanelClose;
  const panelRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!panelOpen || !window.matchMedia("(max-width: 767px)").matches) return;
    const opener = document.activeElement as HTMLElement | null;
    panelRef.current?.focus();
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !document.querySelector('[role="dialog"]')) closeRef.current();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      opener?.focus?.();
    };
  }, [panelOpen]);

  return (
    <div className="flex h-full min-h-0">
      <div className={cn("flex min-w-0 flex-1 flex-col", panel && panelOpen && "max-md:invisible")}>
        {header}
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 pb-6 pt-1 md:px-6">{children}</div>
      </div>
      {panel && (
        <aside
          ref={panelRef}
          tabIndex={-1}
          aria-label={panelLabel}
          className={cn(
            "flex-col bg-card outline-none md:flex md:w-[320px] md:flex-shrink-0 md:border-l md:border-border lg:w-[400px]",
            panelOpen ? "max-md:fixed max-md:inset-0 max-md:z-40 max-md:flex max-md:h-dvh" : "max-md:hidden"
          )}
        >
          {panel}
        </aside>
      )}
    </div>
  );
}

// Encabezado, contenido que se desplaza y acciones fijas abajo.
export function PanelLayout({
  title,
  folio,
  onBack,
  actions,
  children,
}: {
  title: string;
  folio: string;
  onBack: () => void;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <>
      <div className="flex flex-shrink-0 items-center gap-3 px-4 pb-3 pt-4 max-md:bg-background md:items-baseline md:justify-between lg:px-5">
        <button type="button" onClick={onBack} aria-label="Volver" className={cn(roundButtonClass, "md:hidden")}>
          <ChevronLeft className="h-5 w-5" aria-hidden="true" />
        </button>
        <div className="min-w-0 md:contents">
          <h2 className="min-w-0 break-words text-xl font-semibold leading-7">{title}</h2>
          <p className="flex-shrink-0 text-sm text-muted-foreground">{folio}</p>
        </div>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 pb-4 pt-1 max-md:pt-4 lg:px-5">{children}</div>
      {actions && (
        <div className="flex flex-shrink-0 flex-col gap-2 border-t border-border px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-3 lg:px-5">
          {actions}
        </div>
      )}
    </>
  );
}

// La cifra que importa, en grande.
export function BigAmount({
  label,
  value,
  note,
  tone = "honey",
  testId,
}: {
  label: string;
  value: string;
  note?: React.ReactNode;
  tone?: "honey" | "ok" | "alert" | "plain";
  testId?: string;
}) {
  return (
    <div
      className={cn(
        "flex min-w-0 flex-shrink-0 flex-col justify-center rounded-2xl px-4 py-3",
        { honey: "bg-warning-muted", ok: "bg-success-muted", alert: "bg-destructive/10", plain: "border border-border bg-card" }[tone]
      )}
    >
      <span className="text-base font-medium">{label}</span>
      <span data-testid={testId} className="break-words text-3xl font-bold tabular-nums tracking-tight lg:text-4xl">
        {value}
      </span>
      {note && <span className="text-sm">{note}</span>}
    </div>
  );
}

export function Facts({ children }: { children: React.ReactNode }) {
  return <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-base">{children}</dl>;
}

export function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words font-medium">{children}</dd>
    </>
  );
}

export function ProductPhoto({ url, className }: { url: string | null | undefined; className?: string }) {
  return (
    <span className={cn("flex h-12 w-12 flex-shrink-0 items-center justify-center overflow-hidden rounded-xl bg-muted text-muted-foreground", className)}>
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element -- URL externa libre, sin dominio fijo que optimizar.
        <img src={url} alt="" loading="lazy" className="h-full w-full object-contain p-1" />
      ) : (
        <Package className="h-5 w-5" aria-hidden="true" />
      )}
    </span>
  );
}

export function EmptyState({ title, text, children }: { title: string; text?: string; children?: React.ReactNode }) {
  const { publicLogoUrl } = useBusinessSettings();
  return (
    <div className="m-auto flex max-w-sm flex-col items-center gap-2 py-10 text-center">
      {publicLogoUrl && (
        // eslint-disable-next-line @next/next/no-img-element -- URL libre de Configuración.
        <img src={publicLogoUrl} alt="" className="mb-2 h-20 w-20 object-contain" />
      )}
      <p className="text-xl font-semibold">{title}</p>
      {text && <p className="text-base text-muted-foreground">{text}</p>}
      {children}
    </div>
  );
}

const chipTones: Record<ChipTone, string> = {
  honey: "bg-warning-muted",
  ok: "bg-success-muted",
  alert: "bg-destructive/10",
  plain: "bg-muted",
};

export function Chip({ tone, children }: { tone: ChipTone; children: React.ReactNode }) {
  return <span className={cn("rounded-full px-3 py-1 text-sm font-medium text-foreground", chipTones[tone])}>{children}</span>;
}

// Renglón de una lista: abre el panel de la derecha.
export function ListCard({
  selected,
  onClick,
  photo,
  title,
  detail,
  amount,
  amountNote,
  children,
}: {
  selected: boolean;
  onClick: () => void;
  photo: string | null | undefined;
  title: string;
  detail: string;
  amount: string;
  amountNote: string;
  children?: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={selected ? "true" : undefined}
      className={cn(
        "flex w-full flex-col gap-3 rounded-2xl border-2 bg-card p-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2",
        selected ? "border-transparent md:border-primary dark:md:border-foreground" : "border-transparent hover:bg-muted"
      )}
    >
      <span className="flex w-full items-center gap-3">
        <ProductPhoto url={photo} className="h-14 w-14" />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="break-words text-base font-semibold leading-6">{title}</span>
          <span className="break-words text-sm text-muted-foreground">{detail}</span>
        </span>
        <span className="flex flex-shrink-0 flex-col items-end">
          <span className="text-lg font-semibold tabular-nums">{amount}</span>
          <span className="text-sm text-muted-foreground">{amountNote}</span>
        </span>
      </span>
      {children}
    </button>
  );
}
