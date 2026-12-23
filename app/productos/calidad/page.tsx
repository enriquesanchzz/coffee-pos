import type { Metadata } from "next";
import Link from "next/link";
import { requireAdminPage } from "@/lib/admin-page";
import { getCatalogQuality } from "@/lib/catalog-quality";
import { CATALOG_QUALITY_HREF, QUALITY_KINDS, QUALITY_LABELS, MIN_MARGIN_PERCENT, DEFAULT_EXPIRY_ALERT_DAYS } from "@/lib/catalog-quality-shared";
import { formatDateTime } from "@/lib/time";
import { AuthenticatedShell } from "@/components/layout/authenticated-shell";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Calidad del catálogo" };

const SEVERE = new Set(["margen-negativo", "caducado", "agotado-visible"]);

// Calidad del catálogo (lib/catalog-quality.ts): lo que hay que arreglar en
// productos, en un solo lugar. Cada fila abre el producto en Productos.
export default async function CalidadCatalogoPage() {
  const employee = await requireAdminPage(CATALOG_QUALITY_HREF);
  const { issues, productCount, emptySearches } = await getCatalogQuality();
  const groups = QUALITY_KINDS.map((kind) => ({ kind, items: issues.filter((i) => i.kind === kind) })).filter((g) => g.items.length > 0);

  return (
    <AuthenticatedShell isAdmin employeeName={employee.name} crumb="Calidad del catálogo">
      <div className="mx-auto flex max-w-4xl flex-col gap-6 p-4 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-lg font-semibold">Calidad del catálogo</h1>
            <p className="text-sm text-muted-foreground">
              {productCount} productos activos revisados: margen (mínimo {MIN_MARGIN_PERCENT}% sobre el precio sin IVA), costo,
              caducidad (aviso {DEFAULT_EXPIRY_ALERT_DAYS} días antes, o los días de alerta del insumo), y fotos, descripción y
              existencia en la tienda en línea.
            </p>
          </div>
          <Link href="/productos" className={buttonVariants({ variant: "outline", size: "sm" })}>
            ← Productos
          </Link>
        </div>

        {groups.length === 0 ? (
          <p className="rounded-md border border-border bg-muted/40 px-4 py-6 text-center text-sm" data-testid="calidad-sin-pendientes">
            Todo en orden: ningún producto con pendientes.
          </p>
        ) : (
          <nav aria-label="Resumen" className="flex flex-wrap gap-2" data-testid="calidad-resumen">
            {groups.map((g) => (
              <a
                key={g.kind}
                href={`#${g.kind}`}
                className={cn(
                  "inline-flex min-h-11 items-center gap-2 rounded-md border px-3 text-sm hover:bg-muted",
                  SEVERE.has(g.kind) ? "border-destructive/50 text-destructive" : "border-border"
                )}
              >
                {QUALITY_LABELS[g.kind].title}
                <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-semibold tabular-nums text-foreground">{g.items.length}</span>
              </a>
            ))}
          </nav>
        )}

        {groups.map((g) => (
          <section key={g.kind} id={g.kind} className="flex scroll-mt-4 flex-col gap-2" data-testid={`calidad-${g.kind}`}>
            <div>
              <h2 className="text-base font-semibold">
                {QUALITY_LABELS[g.kind].title} <span className="text-muted-foreground">({g.items.length})</span>
              </h2>
              <p className="text-sm text-muted-foreground">{QUALITY_LABELS[g.kind].hint}</p>
            </div>
            <ul className="divide-y divide-border rounded-md border border-border text-sm">
              {g.items.map((i) => (
                <li key={`${i.productId}-${i.variantId ?? ""}`} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 py-2">
                  <Link href={`/productos?producto=${i.productId}`} className="min-h-11 content-center font-medium hover:underline">
                    {i.productName}
                    {i.variantName && <span className="font-normal text-muted-foreground"> · {i.variantName}</span>}
                  </Link>
                  <span className="text-muted-foreground tabular-nums">{i.detail}</span>
                </li>
              ))}
            </ul>
          </section>
        ))}

        <section className="flex flex-col gap-2">
          <div>
            <h2 className="text-base font-semibold">Búsquedas sin resultado en la tienda</h2>
            <p className="text-sm text-muted-foreground">
              Últimos 30 días. Puede ser un producto que falta o un nombre que la gente escribe distinto (agrégalo a la
              descripción).{" "}
              <Link href="/reportes/tienda" className="underline">
                Ver analítica de la tienda
              </Link>
            </p>
          </div>
          {emptySearches.length === 0 ? (
            <p className="text-sm text-muted-foreground">Ninguna.</p>
          ) : (
            <ul className="divide-y divide-border rounded-md border border-border text-sm" data-testid="calidad-busquedas">
              {emptySearches.map((s) => (
                <li key={s.query} className="flex items-center justify-between gap-3 px-3 py-2">
                  <span className="font-medium">“{s.query}”</span>
                  <span className="text-right text-muted-foreground tabular-nums">
                    {s.empty} vez{s.empty === 1 ? "" : "es"} · última {formatDateTime(s.last)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </AuthenticatedShell>
  );
}
