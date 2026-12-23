import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentEmployee, resolveRoleName } from "@/lib/session";
import { DEFAULT_BRANCH_ID } from "@/lib/constants";
import { prisma } from "@/lib/prisma";
import { hasPermission } from "@/lib/permissions";
import { listLayaways } from "@/lib/layaways";
import { AuthenticatedShell } from "@/components/layout/authenticated-shell";
import { SectionLayout, SectionLinksNav } from "@/components/layout/section-nav";
import { LayawayBoard } from "@/components/apartados/layaway-board";

export const metadata: Metadata = { title: "Apartados" };

const SECTIONS = [
  { key: "activos", label: "Activos" },
  { key: "cerrados", label: "Entregados y cancelados" },
] as const;

// Apartados (lib/layaways.ts): se hacen en el Punto de Venta con "Apartar";
// aquí se abonan, se entregan (cobro en caja) o se cancelan.
export default async function ApartadosPage({ searchParams }: { searchParams: Promise<{ estado?: string }> }) {
  const employee = await getCurrentEmployee();
  if (!employee) redirect("/");
  const isAdmin = resolveRoleName(employee, DEFAULT_BRANCH_ID) === "ADMINISTRADOR";
  const { estado } = await searchParams;
  const current = SECTIONS.find((s) => s.key === estado) ?? SECTIONS[0];
  const [layaways, openShift, canCancel] = await Promise.all([
    listLayaways(current.key),
    prisma.shift.findFirst({ where: { branchId: DEFAULT_BRANCH_ID, status: "ABIERTO" }, select: { id: true } }),
    hasPermission(employee.id, DEFAULT_BRANCH_ID, "VENTA_CANCELAR"),
  ]);
  const overdue = current.key === "activos" ? layaways.filter((l) => l.daysLeft !== null && l.daysLeft < 0).length : 0;
  const sections = SECTIONS.map((s) => ({ href: `/apartados?estado=${s.key}`, label: s.label }));

  return (
    <AuthenticatedShell isAdmin={isAdmin} employeeName={employee.name}>
      <SectionLayout
        title="Apartados"
        description={`Se hacen en el Punto de Venta con "Apartar". Las piezas quedan reservadas hasta que se entregan o se cancela el apartado.${
          overdue > 0 ? ` ${overdue} ${overdue === 1 ? "ya venció" : "ya vencieron"}: llama al cliente o cancélalo.` : ""
        }`}
        nav={<SectionLinksNav label="Estado de los apartados" sections={sections} active={`/apartados?estado=${current.key}`} />}
      >
        <LayawayBoard
          employeeId={employee.id}
          layaways={layaways}
          hasOpenShift={!!openShift}
          canCancel={canCancel}
          emptyText={current.key === "activos" ? "No hay apartados activos." : "Todavía no hay apartados cerrados."}
        />
      </SectionLayout>
    </AuthenticatedShell>
  );
}
