import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

// Migas de pan de la tienda ("Tienda › Juguetes › Pelota"). La última es la
// página actual (sin link).
export function StoreCrumbs({ items, className }: { items: { label: string; href?: string }[]; className?: string }) {
  return (
    <nav aria-label="Migas de pan" className={className}>
      {/* Una sola línea: el último (nombre del producto) se corta con "…". */}
      <ol className="flex items-center gap-x-1 text-sm">
        {items.map((item, i) => {
          const last = i === items.length - 1;
          return (
            <li key={`${i}-${item.label}`} className={cn("flex items-center gap-1", last ? "min-w-0" : "flex-shrink-0")}>
              {i > 0 && <ChevronRight className="h-3.5 w-3.5 flex-shrink-0 text-pdp-text-2" strokeWidth={2} aria-hidden="true" />}
              {item.href && !last ? (
                <Link
                  href={item.href}
                  className="inline-flex min-h-11 items-center text-pdp-text-2 underline-offset-2 hover:text-pdp-ink hover:underline"
                >
                  {item.label}
                </Link>
              ) : (
                <span aria-current={last ? "page" : undefined} className={cn("truncate", last ? "font-medium text-pdp-ink" : "text-pdp-text-2")}>
                  {item.label}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
