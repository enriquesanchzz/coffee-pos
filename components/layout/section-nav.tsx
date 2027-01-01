"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { cn } from "@/lib/utils";
import { filterPillClass } from "./module-classes";
import { activeChildHref, flatSections, type NavChild } from "@/lib/navigation";

const tabFocus = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary";

// Fila que se desliza: la pestaña activa siempre queda a la vista.
function useActiveInView(active: string | null) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const row = ref.current;
    const item = row?.querySelector<HTMLElement>("[aria-current]");
    if (row && item) row.scrollLeft = item.offsetLeft - (row.clientWidth - item.offsetWidth) / 2;
  }, [active]);
  return ref;
}

// Secciones de un módulo como pestañas. La activa se calcula con la URL
// actual; si junta varias pantallas (Mensajes), salen abajo como botones.
export function SectionLinksNav({
  label,
  sections,
  active,
  counts = {},
}: {
  label: string;
  sections: NavChild[];
  // Pendientes por dirección; una pestaña que junta varias los suma.
  counts?: Record<string, number>;
  // Si no se da, se deduce de la URL (prefijo más largo).
  active?: string;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const current = active ?? activeChildHref(pathname, searchParams, flatSections(sections));
  const group = sections.find((s) => s.children?.some((c) => c.href === current));
  const countText = (s: NavChild) => {
    const count = s.children ? s.children.reduce((sum, c) => sum + (counts[c.href] ?? 0), 0) : (counts[s.href] ?? 0);
    return count > 0 ? <span className="whitespace-pre tabular-nums"> · {count}</span> : null;
  };
  const rowRef = useActiveInView(current);
  const groupRef = useActiveInView(current);
  return (
    <>
      <nav ref={rowRef} aria-label={label} className="relative flex flex-shrink-0 gap-6 overflow-x-auto border-b border-border px-4 md:px-6">
        {sections.map((s) => {
          const selected = s === group || s.href === current;
          return (
            <Link
              key={s.href}
              href={s.href}
              aria-current={selected ? "page" : undefined}
              className={cn(
                "flex min-h-11 flex-shrink-0 items-center whitespace-nowrap border-b-2 px-0.5 text-base font-medium",
                tabFocus,
                selected ? "border-primary font-semibold text-foreground dark:border-foreground" : "border-transparent text-muted-foreground hover:text-foreground"
              )}
            >
              {s.label}
              {countText(s)}
            </Link>
          );
        })}
      </nav>
      {group?.children && (
        <nav ref={groupRef} aria-label={group.label} className="relative flex flex-shrink-0 gap-2 overflow-x-auto px-4 pb-1 pt-3 md:px-6">
          {group.children.map((s) => (
            <Link key={s.href} href={s.href} aria-current={current === s.href ? "page" : undefined} className={cn(filterPillClass(current === s.href), tabFocus)}>
              {s.label}
              {countText(s)}
            </Link>
          ))}
        </nav>
      )}
    </>
  );
}

// Título, acción principal y pestañas de un módulo; `children` va debajo
// (buscador y filtros).
export function SectionHeader({ title, action, nav, children }: { title: string; action?: React.ReactNode; nav: React.ReactNode; children?: React.ReactNode }) {
  return (
    <header className="flex flex-shrink-0 flex-col">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 pb-1 pt-4 md:px-6">
        <h1 className="text-2xl font-semibold leading-8">{title}</h1>
        {action}
      </div>
      {nav}
      {children && <div className="flex flex-col gap-2 px-4 pb-2 pt-3 md:px-6">{children}</div>}
    </header>
  );
}

// Módulo con pestañas y el contenido con su propio desplazamiento, a toda la
// altura (requiere AuthenticatedShell con contentClassName "overflow-hidden").
export function SectionLayout({
  title,
  action,
  nav,
  header,
  children,
}: {
  title: string;
  action?: React.ReactNode;
  nav: React.ReactNode;
  // Buscador y filtros: se quedan arriba al desplazar el contenido.
  header?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="flex h-full flex-col">
      <SectionHeader title={title} action={action} nav={nav}>
        {header}
      </SectionHeader>
      {/* Con el teclado también se recorre cuando adentro no hay botones. */}
      <div tabIndex={0} className="min-h-0 min-w-0 flex-1 overflow-y-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary">
        {children}
      </div>
    </div>
  );
}
