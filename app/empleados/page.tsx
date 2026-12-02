import type { Metadata } from "next";
import { adminLoginHref } from "@/lib/admin-page";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requirePasswordSession, resolveRoleName } from "@/lib/session";
import { DEFAULT_BRANCH_ID } from "@/lib/constants";
import { getEmployees } from "@/lib/employees";
import { AuthenticatedShell } from "@/components/layout/authenticated-shell";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { SectionLayout, SectionLinksNav } from "@/components/layout/section-nav";
import { Badge } from "@/components/ui/badge";

export const metadata: Metadata = { title: "Empleados" };

// Un tipo de empleado a la vez (columna izquierda), como las secciones de
// Clientes y Administración. Los inactivos van aparte.
const ROLE_SECTIONS = [
  { key: "ADMINISTRADOR", label: "Administradores" },
  { key: "GERENTE", label: "Gerentes" },
  { key: "BARISTA", label: "Baristas" },
  { key: "AUXILIAR", label: "Auxiliares" },
  { key: "INACTIVOS", label: "Inactivos" },
] as const;
type RoleSectionKey = (typeof ROLE_SECTIONS)[number]["key"];

export default async function EmpleadosPage({ searchParams }: { searchParams: Promise<{ rol?: string }> }) {
  const actor = await requirePasswordSession();
  if (!actor) redirect(adminLoginHref("/empleados"));
  if (resolveRoleName(actor, DEFAULT_BRANCH_ID) !== "ADMINISTRADOR") redirect("/pos");

  const all = await getEmployees();
  const { rol } = await searchParams;
  const sectionOf = (e: (typeof all)[number]): RoleSectionKey =>
    !e.isActive ? "INACTIVOS" : ((e.roleName as RoleSectionKey | null) ?? "AUXILIAR");
  const counts = new Map<RoleSectionKey, number>();
  for (const e of all) counts.set(sectionOf(e), (counts.get(sectionOf(e)) ?? 0) + 1);
  const current = ROLE_SECTIONS.find((r) => r.key === rol) ?? ROLE_SECTIONS[0];
  const employees = all.filter((e) => sectionOf(e) === current.key);
  const sections = ROLE_SECTIONS.map((r) => ({
    href: `/empleados?rol=${r.key}`,
    label: `${r.label} (${counts.get(r.key) ?? 0})`,
  }));

  return (
    <AuthenticatedShell isAdmin employeeName={actor.name} contentClassName="overflow-hidden">
      <SectionLayout
        title="Empleados"
        description="Roles y acceso."
        nav={<SectionLinksNav label="Tipos de empleado" sections={sections} active={`/empleados?rol=${current.key}`} />}
      >
      <div className="mx-auto flex max-w-3xl flex-col gap-4 p-4 sm:p-6">
        <PageHeader level={2} title={current.label} action={{ href: "/empleados/nuevo", label: "+ Nuevo empleado" }} />

        <Card>
          <CardContent className="flex flex-col gap-2 pt-4">
            {employees.length === 0 && (
              <p className="py-2 text-sm text-muted-foreground">No hay empleados de este tipo.</p>
            )}
            {employees.map((employee) => (
              // Toda la fila es el link (antes solo "Editar", un objetivo
              // de 24px) — mismo patrón que la lista de Clientes.
              <Link
                key={employee.id}
                href={`/empleados/${employee.id}`}
                className="-mx-2 flex items-center justify-between rounded-md px-2 py-2 text-sm hover:bg-muted"
              >
                <div>
                  <p className="flex items-center gap-2">
                    {employee.name}
                    {!employee.isActive && (
                      <Badge variant="outline" className="text-[10px]">
                        inactivo
                      </Badge>
                    )}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {employee.roleName ?? "sin rol"}
                    {employee.isCashier && " · cajero"}
                    {/* Solo ADMINISTRADOR entra a Administración (QA-021). */}
                    {employee.hasPassword && employee.roleName === "ADMINISTRADOR" && " · acceso Administración"}
                  </p>
                </div>
                <span className="text-sm text-primary" aria-hidden="true">
                  Editar →
                </span>
              </Link>
            ))}
          </CardContent>
        </Card>
      </div>
      </SectionLayout>
    </AuthenticatedShell>
  );
}
