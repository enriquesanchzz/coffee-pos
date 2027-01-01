"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { buildCrumbs } from "@/lib/breadcrumbs";
import { isSectionPage } from "@/lib/navigation";
import { cn } from "@/lib/utils";

// Contenido de AuthenticatedShell. En pantallas internas (2+ niveles) que no
// son una pestaña ni una sección de Ajustes pone arriba las migas, fijas, y el contenido se desplaza debajo.
export function ShellMain({
  contentClassName,
  srTitle,
  crumb,
  children,
}: {
  contentClassName?: string;
  srTitle?: string;
  // Nombre para la última miga (ej. el del cliente).
  crumb?: string | null;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const crumbs = isSectionPage(pathname) ? null : buildCrumbs(pathname, crumb);
  const title = srTitle && <h1 className="sr-only">{srTitle}</h1>;

  if (!crumbs) {
    return (
      <main id="contenido" tabIndex={-1} className={cn("min-h-0 min-w-0 flex-1 focus:outline-none", contentClassName ?? "overflow-y-auto")}>
        {title}
        {children}
      </main>
    );
  }

  return (
    <main id="contenido" tabIndex={-1} className="flex min-h-0 min-w-0 flex-1 flex-col focus:outline-none">
      <nav aria-label="Migas de pan" className="flex-shrink-0 border-b border-border bg-background px-4 py-2 sm:px-6">
        <ol className="flex flex-wrap items-center gap-x-1 gap-y-0.5 text-sm">
          {crumbs.map((c, i) => (
            <li key={`${i}-${c.label}`} className="flex min-w-0 items-center gap-1">
              {i > 0 && <ChevronRight className="h-3.5 w-3.5 flex-shrink-0 text-muted-foreground" aria-hidden="true" />}
              {c.href ? (
                <Link
                  href={c.href}
                  className="inline-flex min-h-11 items-center rounded px-1 text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                >
                  {c.label}
                </Link>
              ) : (
                <span aria-current={i === crumbs.length - 1 ? "page" : undefined} className={cn("truncate px-1", i === crumbs.length - 1 ? "font-medium text-foreground" : "text-muted-foreground")}>
                  {c.label}
                </span>
              )}
            </li>
          ))}
        </ol>
      </nav>
      <div className={cn("min-h-0 flex-1", contentClassName ?? "overflow-y-auto")}>
        {title}
        {children}
      </div>
    </main>
  );
}
