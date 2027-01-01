import type { Metadata } from "next";
import Link from "next/link";
import { requireAdminPage } from "@/lib/admin-page";
import { canOpenAdmin, getEmployees, roleLabel } from "@/lib/employees";
import { AuthenticatedShell } from "@/components/layout/authenticated-shell";
import { filterPillClass } from "@/components/layout/module-classes";
import { ModuleHeader } from "@/components/layout/module-screen";
import { PanelLink, RoutedSplit } from "@/components/layout/routed-split";
import { buttonVariants } from "@/components/ui/button";
import { EmployeePanel } from "@/components/empleados/employee-panel";
import { initials } from "@/lib/utils";

export const metadata: Metadata = { title: "Empleados" };

export default async function EmpleadosPage({ searchParams }: { searchParams: Promise<{ ver?: string; empleado?: string }> }) {
  const actor = await requireAdminPage("/empleados");
  const [all, { ver, empleado }] = await Promise.all([getEmployees(), searchParams]);

  const opened = all.find((e) => e.id === empleado) ?? null;
  // Un enlace a alguien inactivo abre su lista.
  const inactive = opened ? !opened.isActive : ver === "inactivos";
  const employees = all.filter((e) => e.isActive !== inactive);
  const shownId = opened?.id ?? employees[0]?.id ?? null;
  const inactiveCount = all.filter((e) => !e.isActive).length;
  const listHref = (showInactive: boolean) => (showInactive ? "/empleados?ver=inactivos" : "/empleados");

  return (
    <AuthenticatedShell isAdmin employeeName={actor.name} contentClassName="overflow-hidden">
      <RoutedSplit
        opened={opened !== null}
        closeHref={listHref(inactive)}
        panelLabel="Empleado"
        panel={shownId && <EmployeePanel key={shownId} employeeId={shownId} actorId={actor.id} />}
        header={
          <ModuleHeader
            title="Empleados"
            action={
              <Link href="/empleados/nuevo" aria-label="+ Nuevo empleado" className={buttonVariants({ className: "min-h-11" })}>
                <span>
                  + Nuevo<span className="max-md:hidden"> empleado</span>
                </span>
              </Link>
            }
          >
            <nav aria-label="Filtrar empleados" className="-mx-4 flex gap-2 overflow-x-auto px-4 py-1 md:-mx-6 md:px-6">
              {[false, true].map((value) => (
                <Link key={String(value)} href={listHref(value)} replace aria-current={value === inactive ? "true" : undefined} className={filterPillClass(value === inactive)}>
                  {value ? `Inactivos · ${inactiveCount}` : `Activos · ${all.length - inactiveCount}`}
                </Link>
              ))}
            </nav>
          </ModuleHeader>
        }
      >
        {employees.length === 0 ? (
          <p className="rounded-2xl bg-card p-4 text-base">{inactive ? "No hay empleados inactivos." : "No hay empleados activos."}</p>
        ) : (
          <ul aria-label="Empleados" className="flex-shrink-0 divide-y divide-border overflow-hidden rounded-2xl bg-card">
            {employees.map((e) => (
              <li key={e.id}>
                <PanelLink
                  href={`/empleados?${new URLSearchParams({ ...(inactive && { ver: "inactivos" }), empleado: e.id })}`}
                  selected={e.id === shownId}
                >
                  <span aria-hidden="true" className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full bg-success-muted text-base font-semibold">
                    {initials(e.name)}
                  </span>
                  <span className="min-w-0">
                    <span className="block break-words text-base font-medium leading-6">{e.name}</span>
                    <span className="block text-sm text-muted-foreground">
                      {[roleLabel(e.roleName), e.isActive && e.isCashier && "Cobra en caja", canOpenAdmin(e) && "Entra a administración"].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                </PanelLink>
              </li>
            ))}
          </ul>
        )}
      </RoutedSplit>
    </AuthenticatedShell>
  );
}
