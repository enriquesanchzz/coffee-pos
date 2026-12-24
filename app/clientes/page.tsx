import type { Metadata } from "next";
import Link from "next/link";
import { requireAdminPage } from "@/lib/admin-page";
import { getCustomers, getCustomerTagCounts } from "@/lib/customers";
import { AuthenticatedShell } from "@/components/layout/authenticated-shell";
import { PageHeader } from "@/components/layout/page-header";
import { ClientesLayout } from "@/components/clientes/clientes-layout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button, buttonVariants } from "@/components/ui/button";

export const metadata: Metadata = { title: "Clientes" };

export default async function ClientesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; page?: string; etiqueta?: string }>;
}) {
  const employee = await requireAdminPage("/clientes");

  const params = await searchParams;
  const query = params.q?.trim() ?? "";
  const tag = params.etiqueta?.trim().toLowerCase() ?? "";
  const [{ items: customers, total, page, pageCount }, tagCounts] = await Promise.all([
    getCustomers({ query, tag, page: Number(params.page) || 1 }),
    getCustomerTagCounts(),
  ]);
  const pageHref = (p: number) =>
    `/clientes?${new URLSearchParams({ ...(query ? { q: query } : {}), ...(tag ? { etiqueta: tag } : {}), page: String(p) })}`;
  const tagHref = (t: string) => `/clientes?${new URLSearchParams({ ...(query ? { q: query } : {}), ...(t ? { etiqueta: t } : {}) })}`;

  return (
    <AuthenticatedShell isAdmin employeeName={employee.name} contentClassName="overflow-hidden">
      <ClientesLayout>
      <div className="mx-auto flex max-w-3xl flex-col gap-4 p-4 sm:p-6">
        <PageHeader level={2} title="Clientes" action={{ href: "/clientes/nuevo", label: "+ Nuevo cliente" }} />

        <form action="/clientes" role="search" className="flex gap-2">
          <Input
            name="q"
            defaultValue={query}
            placeholder="Buscar…"
            aria-label="Buscar clientes"
          />
          {tag ? <input type="hidden" name="etiqueta" value={tag} /> : null}
          <Button type="submit" variant="outline">
            Buscar
          </Button>
        </form>
        <p className="-mt-2 text-xs text-muted-foreground">
          Por nombre, teléfono, email o código de tarjeta.
        </p>
        {tagCounts.length > 0 && (
          <nav aria-label="Filtrar por etiqueta" className="-mt-1 flex flex-wrap gap-1 text-xs">
            <Link href={tagHref("")} className={`rounded-full border px-2 py-0.5 ${tag ? "hover:bg-muted" : "bg-foreground text-background"}`}>
              Todas
            </Link>
            {tagCounts.slice(0, 15).map(({ tag: t, count }) => (
              <Link
                key={t}
                href={tagHref(t)}
                aria-current={t === tag ? "true" : undefined}
                className={`rounded-full border px-2 py-0.5 ${t === tag ? "bg-foreground text-background" : "hover:bg-muted"}`}
              >
                {t} · {count}
              </Link>
            ))}
          </nav>
        )}

        <Card>
          <CardHeader>
            <CardTitle>
              {query ? `${total} resultado${total === 1 ? "" : "s"} para “${query}”` : `${total} cliente${total === 1 ? "" : "s"}`}
              {tag ? ` con la etiqueta “${tag}”` : ""}
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            {customers.length === 0 &&
              (query ? (
                <p className="text-sm text-muted-foreground">
                  Ningún cliente coincide.{" "}
                  <Link href="/clientes" className={buttonVariants({ variant: "outline", size: "sm", className: "ml-2 h-9" })}>
                    Ver todos
                  </Link>
                </p>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Todavía no hay clientes.{" "}
                  <Link href="/clientes/nuevo" className={buttonVariants({ variant: "outline", size: "sm", className: "ml-2 h-9" })}>
                    Registra el primero
                  </Link>
                </p>
              ))}
            {customers.map((customer) => (
              <Link
                key={customer.id}
                href={`/clientes/${customer.id}`}
                className="-mx-2 flex items-center justify-between rounded-md px-2 py-2 text-sm hover:bg-muted"
              >
                <div>
                  <p>
                    {customer.name}
                    {customer.isWholesale ? (
                      <span className="ml-1 rounded-full border px-1.5 py-0.5 text-[10px] font-medium">Mayorista</span>
                    ) : null}
                    {customer.tags.map((t) => (
                      <span key={t} className="ml-1 rounded-full bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                        {t}
                      </span>
                    ))}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {customer.phone ?? customer.email ?? "sin contacto"}
                  </p>
                </div>
                <p className="text-xs text-muted-foreground">
                  {customer.loyaltyLine}
                </p>
              </Link>
            ))}
          </CardContent>
        </Card>

        {pageCount > 1 && (
          <nav aria-label="Paginación de clientes" className="flex items-center justify-between text-sm">
            {page > 1 ? (
              <Link href={pageHref(page - 1)} className={buttonVariants({ variant: "outline" })}>
                ← Anteriores
              </Link>
            ) : (
              <span />
            )}
            <span className="text-muted-foreground">
              Página {page} de {pageCount}
            </span>
            {page < pageCount ? (
              <Link href={pageHref(page + 1)} className={buttonVariants({ variant: "outline" })}>
                Siguientes →
              </Link>
            ) : (
              <span />
            )}
          </nav>
        )}
      </div>
      </ClientesLayout>
    </AuthenticatedShell>
  );
}
