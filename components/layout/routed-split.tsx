"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { PanelLayout, SplitScreen } from "./module-screen";
import { SearchField } from "./search-field";

// Lista y detalle de una página del servidor: lo elegido va en la dirección
// (?venta=…), así que se puede compartir y "Atrás" regresa a la lista.

type PanelNav = { opened: boolean; markPushed: () => void; close: () => void };
const PanelNavContext = createContext<PanelNav | null>(null);

function usePanelNav() {
  const nav = useContext(PanelNavContext);
  if (!nav) throw new Error("Falta RoutedSplit.");
  return nav;
}

export function RoutedSplit({
  header,
  panel,
  panelLabel,
  opened,
  closeHref,
  children,
}: {
  header: React.ReactNode;
  // null: no hay nada que mostrar y la lista ocupa todo.
  panel: React.ReactNode | null;
  panelLabel: string;
  // Se eligió en la dirección; si no, desde md se ve el primero de la lista.
  opened: boolean;
  closeHref: string;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const pushed = useRef(false);
  const nav: PanelNav = {
    opened,
    markPushed: () => {
      pushed.current = true;
    },
    close: () => {
      if (pushed.current) {
        pushed.current = false;
        router.back();
      } else {
        router.replace(closeHref, { scroll: false });
      }
    },
  };
  return (
    <PanelNavContext.Provider value={nav}>
      <SplitScreen header={header} panel={panel} panelLabel={panelLabel} panelOpen={opened} onPanelClose={nav.close}>
        {children}
      </SplitScreen>
    </PanelNavContext.Provider>
  );
}

// Renglón que abre el panel. Con uno ya abierto lo cambia, para que "Atrás"
// regrese a la lista y no al anterior.
export function PanelLink({ href, selected, children }: { href: string; selected: boolean; children: React.ReactNode }) {
  const { opened, markPushed } = usePanelNav();
  return (
    <Link
      href={href}
      replace={opened}
      scroll={false}
      prefetch={false}
      onClick={(e) => {
        if (!opened && !e.metaKey && !e.ctrlKey && !e.shiftKey) markPushed();
      }}
      aria-current={selected ? "true" : undefined}
      className={cn(
        "flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary",
        selected ? "max-md:hover:bg-muted md:bg-warning-muted md:[--muted-foreground:var(--foreground)]" : "hover:bg-muted"
      )}
    >
      {children}
    </Link>
  );
}

export function RoutedPanel({ title, folio, actions, children }: { title: string; folio: string; actions?: React.ReactNode; children: React.ReactNode }) {
  const { close } = usePanelNav();
  return (
    <PanelLayout title={title} folio={folio} onBack={close} actions={actions}>
      {children}
    </PanelLayout>
  );
}

// Buscador cuyo texto vive en la dirección: filtra al dejar de escribir.
export function UrlSearch({
  label,
  placeholder,
  value,
  param = "q",
  // Dirección con los demás filtros, sin la búsqueda ni la página.
  baseHref,
}: {
  label: string;
  placeholder: string;
  value: string;
  param?: string;
  baseHref: string;
}) {
  const router = useRouter();
  const [text, setText] = useState(value);
  // Si la dirección cambia por otro lado ("Quitar filtros", "Atrás"), el
  // texto la sigue; lo que se está escribiendo no se toca.
  const sent = useRef(value);
  useEffect(() => {
    if (value === sent.current) return;
    sent.current = value;
    setText(value);
  }, [value]);
  useEffect(() => {
    const next = text.trim();
    if (next === sent.current) return;
    const timer = setTimeout(() => {
      sent.current = next;
      const [path, query] = baseHref.split("?");
      const params = new URLSearchParams(query);
      if (next) params.set(param, next);
      router.replace(params.size ? `${path}?${params}` : path, { scroll: false });
    }, 350);
    return () => clearTimeout(timer);
  }, [text, baseHref, param, router]);
  return <SearchField label={label} placeholder={placeholder} value={text} onChange={(v) => setText(v.slice(0, 80))} />;
}
