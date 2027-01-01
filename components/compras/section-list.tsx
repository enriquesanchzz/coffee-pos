import Link from "next/link";
import { Children } from "react";
import type { ChipTone } from "@/lib/order-board";
import { sectionContentClass } from "@/components/layout/module-classes";
import { Chip } from "@/components/layout/module-screen";
import { buttonVariants } from "@/components/ui/button";

// Lista de una pestaña de Compras (proveedores, transferencias, conteos).
export function SectionList({ label, empty, children }: { label: string; empty: string; children: React.ReactNode }) {
  return (
    <div className={sectionContentClass}>
      {Children.count(children) === 0 ? (
        <p className="rounded-2xl bg-card p-4 text-base">{empty}</p>
      ) : (
        <ul aria-label={label} className="divide-y divide-border overflow-hidden rounded-2xl bg-card">
          {children}
        </ul>
      )}
    </div>
  );
}

export function SectionRow({ href, title, detail, status }: { href: string; title: string; detail: string; status?: { label: string; tone: ChipTone } }) {
  return (
    <li>
      <Link
        href={href}
        className="flex min-h-16 items-center justify-between gap-3 px-4 py-3 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
      >
        <span className="min-w-0">
          <span className="block break-words text-base font-medium leading-6">{title}</span>
          <span className="block break-words text-sm text-muted-foreground">{detail}</span>
        </span>
        {status && <Chip tone={status.tone}>{status.label}</Chip>}
      </Link>
    </li>
  );
}

// Acción de la pestaña, con texto corto en celular.
export function NewLink({ href, label, short }: { href: string; label: string; short: string }) {
  return (
    <Link href={href} aria-label={label} className={buttonVariants({ className: "min-h-11" })}>
      <span className="max-md:hidden">{label}</span>
      <span className="md:hidden">{short}</span>
    </Link>
  );
}
