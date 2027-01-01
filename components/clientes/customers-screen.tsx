import Link from "next/link";
import type { Employee } from "@prisma/client";
import { getCustomers, getCustomerTagCounts } from "@/lib/customers";
import { pluralize } from "@/lib/utils";
import { AuthenticatedShell } from "@/components/layout/authenticated-shell";
import { filterPillClass } from "@/components/layout/module-classes";
import { PanelLink, RoutedSplit, UrlSearch } from "@/components/layout/routed-split";
import { buttonVariants } from "@/components/ui/button";
import { ClientesHeader } from "./clientes-layout";
import { CustomerPanel } from "./customer-panel";

export type CustomersSearchParams = { q?: string; page?: string; etiqueta?: string };

function initials(name: string) {
  const words = name.trim().split(/\s+/);
  return `${words[0]?.charAt(0) ?? ""}${words[1]?.charAt(0) ?? ""}`.toUpperCase();
}

// Clientes con la ficha del elegido al lado. La usan /clientes (?cliente=…) y
// /clientes/[id], que es la dirección a la que llevan los demás módulos.
export async function CustomersScreen({
  employee,
  canEdit,
  params,
  customerId,
}: {
  employee: Pick<Employee, "id" | "name">;
  // Sin permiso de configurar clientes solo se ve la lista.
  canEdit: boolean;
  params: CustomersSearchParams;
  // El que pide la dirección; sin él se muestra el primero de la lista.
  customerId: string | null;
}) {
  const query = params.q?.trim() ?? "";
  const tag = params.etiqueta?.trim().toLowerCase() ?? "";
  const [{ items: customers, total, page, pageCount }, tagCounts] = await Promise.all([
    getCustomers({ query, tag, page: Number(params.page) || 1 }),
    getCustomerTagCounts(),
  ]);

  const href = ({ q = query, etiqueta = tag, p = 1, cliente = "" }: { q?: string; etiqueta?: string; p?: number; cliente?: string } = {}) => {
    const next = new URLSearchParams();
    if (q) next.set("q", q);
    if (etiqueta) next.set("etiqueta", etiqueta);
    if (p > 1) next.set("page", String(p));
    if (cliente) next.set("cliente", cliente);
    return next.size ? `/clientes?${next}` : "/clientes";
  };
  const shownId = canEdit ? (customerId ?? customers[0]?.id ?? null) : null;

  return (
    <AuthenticatedShell isAdmin employeeName={employee.name} contentClassName="overflow-hidden">
      <RoutedSplit
        opened={customerId !== null}
        closeHref={href({ p: page })}
        panelLabel="Ficha del cliente"
        panel={shownId && <CustomerPanel key={shownId} customerId={shownId} employeeId={employee.id} />}
        header={
          <ClientesHeader
            action={
              <Link href="/clientes/nuevo" aria-label="+ Nuevo cliente" className={buttonVariants({ className: "min-h-11" })}>
                <span>
            + Nuevo<span className="max-md:hidden"> cliente</span>
          </span>
              </Link>
            }
          >
            <UrlSearch label="Buscar clientes" placeholder="Nombre o teléfono" value={query} baseHref={href({ q: "" })} />
            {tagCounts.length > 0 && (
              <nav aria-label="Filtrar por etiqueta" className="-mx-4 flex gap-2 overflow-x-auto px-4 py-1 md:-mx-6 md:px-6">
                <Link href={href({ etiqueta: "" })} replace aria-current={tag ? undefined : "true"} className={filterPillClass(!tag)}>
                  Todos
                </Link>
                {tagCounts.slice(0, 15).map(({ tag: t, count }) => (
                  <Link key={t} href={href({ etiqueta: t })} replace aria-current={t === tag ? "true" : undefined} className={filterPillClass(t === tag)}>
                    {t} · {count}
                  </Link>
                ))}
              </nav>
            )}
          </ClientesHeader>
        }
      >
        <p role="status" className="px-1 pb-2 text-sm text-muted-foreground">
          {query ? `${total} resultado${total === 1 ? "" : "s"} para “${query}”` : pluralize(total, "cliente")}
          {tag ? ` con la etiqueta “${tag}”` : ""}
        </p>
        {customers.length === 0 ? (
          <div className="flex flex-col items-start gap-3 rounded-2xl bg-card p-4 text-base">
            <p>{query || tag ? "Ningún cliente coincide." : "Todavía no hay clientes."}</p>
            <Link href={query || tag ? "/clientes" : "/clientes/nuevo"} className={buttonVariants({ variant: "outline", className: "min-h-11" })}>
              {query || tag ? "Ver todos" : "Registra el primero"}
            </Link>
          </div>
        ) : (
          <ul aria-label="Clientes" className="flex-shrink-0 divide-y divide-border overflow-hidden rounded-2xl bg-card">
            {customers.map((customer) => (
              <li key={customer.id}>
                <CustomerRow href={canEdit ? href({ p: page, cliente: customer.id }) : null} selected={customer.id === shownId}>
                  <span aria-hidden="true" className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full bg-success-muted text-base font-semibold">
                    {initials(customer.name)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block break-words text-base font-semibold leading-6">{customer.name}</span>
                    <span className="block break-words text-sm text-muted-foreground">
                      {[customer.phone ?? customer.email ?? "Sin contacto", customer.tierLine, customer.isWholesale && "Mayorista", ...customer.tags].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                  <span className="flex-shrink-0 text-base font-semibold tabular-nums">{customer.points} pts</span>
                </CustomerRow>
              </li>
            ))}
          </ul>
        )}
        {pageCount > 1 && (
          <nav aria-label="Paginación de clientes" className="flex flex-wrap items-center justify-between gap-2 pt-4 text-base">
            {page > 1 ? (
              <Link href={href({ p: page - 1 })} className={buttonVariants({ variant: "outline", className: "min-h-11" })}>
                Anteriores
              </Link>
            ) : (
              <span />
            )}
            <span className="text-muted-foreground">
              Página {page} de {pageCount}
            </span>
            {page < pageCount ? (
              <Link href={href({ p: page + 1 })} className={buttonVariants({ variant: "outline", className: "min-h-11" })}>
                Siguientes
              </Link>
            ) : (
              <span />
            )}
          </nav>
        )}
      </RoutedSplit>
    </AuthenticatedShell>
  );
}

function CustomerRow({ href, selected, children }: { href: string | null; selected: boolean; children: React.ReactNode }) {
  if (!href) return <div className="flex min-h-16 items-center gap-3 px-4 py-3">{children}</div>;
  return (
    <PanelLink href={href} selected={selected}>
      {children}
    </PanelLink>
  );
}
