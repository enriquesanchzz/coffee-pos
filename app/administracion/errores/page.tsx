import type { Metadata } from "next";
import Link from "next/link";
import { requireAdminPage } from "@/lib/admin-page";
import { listSystemErrors, type ErrorStatus } from "@/lib/error-log";
import { ERROR_RETENTION_DAYS, ERROR_SOURCES, ERRORS_HREF, isErrorSource } from "@/lib/error-log-shared";
import { AuthenticatedShell } from "@/components/layout/authenticated-shell";
import { ConfiguracionLayout } from "@/components/configuracion/configuracion-layout";
import { SystemErrorList } from "@/components/administracion/system-error-list";

export const metadata: Metadata = { title: "Errores del sistema" };
export const dynamic = "force-dynamic";

const STATUSES: { value: ErrorStatus; label: string }[] = [
  { value: "pendientes", label: "Pendientes" },
  { value: "resueltos", label: "Resueltos" },
  { value: "todos", label: "Todos" },
];

export default async function ErroresPage({ searchParams }: { searchParams: Promise<{ estado?: string; origen?: string }> }) {
  const employee = await requireAdminPage(ERRORS_HREF);
  const params = await searchParams;
  const status: ErrorStatus = STATUSES.some((s) => s.value === params.estado) ? (params.estado as ErrorStatus) : "pendientes";
  const source = isErrorSource(params.origen) ? params.origen : undefined;
  const { items, pending, resolved } = await listSystemErrors({ status, source });

  const href = (next: { estado?: ErrorStatus; origen?: string | null }) => {
    const sp = new URLSearchParams();
    const e = next.estado ?? status;
    if (e !== "pendientes") sp.set("estado", e);
    const o = next.origen === null ? undefined : (next.origen ?? source);
    if (o) sp.set("origen", o);
    const q = sp.toString();
    return q ? `${ERRORS_HREF}?${q}` : ERRORS_HREF;
  };
  const chip = (active: boolean) =>
    `rounded-full border px-2 py-0.5 ${active ? "bg-foreground text-background" : "hover:bg-muted"}`;

  return (
    <AuthenticatedShell isAdmin employeeName={employee.name} contentClassName="overflow-hidden">
      <ConfiguracionLayout>
        <div>
          <h2 className="text-lg font-semibold">Errores del sistema</h2>
          <p className="text-sm text-muted-foreground">
            Fallas del servidor, de las tareas automáticas (WhatsApp, cajón, cumpleaños…) y de las pantallas de los empleados.
            Los errores iguales se juntan y se cuentan. Si uno resuelto vuelve a pasar, regresa a pendientes. Se guardan{" "}
            {ERROR_RETENTION_DAYS} días desde la última vez que pasaron.
          </p>
        </div>

        <nav aria-label="Estado" className="flex flex-wrap gap-1 text-xs">
          {STATUSES.map((s) => (
            <Link key={s.value} href={href({ estado: s.value })} aria-current={status === s.value ? "page" : undefined} className={chip(status === s.value)}>
              {s.label}
              {s.value === "pendientes" ? ` · ${pending}` : s.value === "resueltos" ? ` · ${resolved}` : ""}
            </Link>
          ))}
        </nav>
        <nav aria-label="Origen" className="flex flex-wrap gap-1 text-xs">
          <Link href={href({ origen: null })} aria-current={!source ? "page" : undefined} className={chip(!source)}>
            Cualquier origen
          </Link>
          {Object.entries(ERROR_SOURCES).map(([key, label]) => (
            <Link key={key} href={href({ origen: key })} aria-current={source === key ? "page" : undefined} className={chip(source === key)}>
              {label}
            </Link>
          ))}
        </nav>

        <SystemErrorList items={items} status={status} resolvedTotal={resolved} />
      </ConfiguracionLayout>
    </AuthenticatedShell>
  );
}
