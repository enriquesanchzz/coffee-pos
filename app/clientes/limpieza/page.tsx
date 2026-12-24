import type { Metadata } from "next";
import Link from "next/link";
import { requireAdminPage } from "@/lib/admin-page";
import { getDuplicatePairs } from "@/lib/customer-cleanup";
import { getCustomerTagCounts } from "@/lib/customers";
import { CUSTOMER_CLEANUP_HREF } from "@/lib/customer-cleanup-shared";
import { AuthenticatedShell } from "@/components/layout/authenticated-shell";
import { PageHeader } from "@/components/layout/page-header";
import { ClientesLayout } from "@/components/clientes/clientes-layout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DuplicateList } from "@/components/clientes/duplicate-list";
import { CustomerImport } from "@/components/clientes/customer-import";

export const metadata: Metadata = { title: "Limpieza de clientes" };
export const dynamic = "force-dynamic";

export default async function LimpiezaClientesPage() {
  const employee = await requireAdminPage(CUSTOMER_CLEANUP_HREF);
  const [{ pairs, total }, tags] = await Promise.all([getDuplicatePairs(), getCustomerTagCounts()]);

  return (
    <AuthenticatedShell isAdmin employeeName={employee.name} contentClassName="overflow-hidden">
      <ClientesLayout>
        <div className="mx-auto flex max-w-3xl flex-col gap-4 p-4 sm:p-6">
          <PageHeader level={2} title="Limpieza de clientes" />
          <p className="-mt-2 text-sm text-muted-foreground">
            Junta los clientes registrados dos veces, importa una lista y revisa las etiquetas.
          </p>

          <Card>
            <CardHeader>
              <CardTitle>Posibles duplicados {total > 0 ? `(${total})` : ""}</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="mb-3 text-xs text-muted-foreground">
                Elige cuál se queda (sugerimos el de más compras). Al fusionar, todo el historial pasa a ese y el otro deja de aparecer.
              </p>
              <DuplicateList pairs={pairs} total={total} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Importar clientes</CardTitle>
            </CardHeader>
            <CardContent>
              <CustomerImport />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Etiquetas</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-2 text-sm">
              {tags.length === 0 ? (
                <p className="text-muted-foreground">Ningún cliente tiene etiquetas. Se agregan en la ficha de cada cliente o al importar.</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {tags.map(({ tag, count }) => (
                    <Link
                      key={tag}
                      href={`/clientes?${new URLSearchParams({ etiqueta: tag })}`}
                      className="rounded-full border px-3 py-1 text-xs hover:bg-muted"
                    >
                      {tag} · {count}
                    </Link>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </ClientesLayout>
    </AuthenticatedShell>
  );
}
