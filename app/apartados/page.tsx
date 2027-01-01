import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentEmployee, resolveRoleName } from "@/lib/session";
import { DEFAULT_BRANCH_ID } from "@/lib/constants";
import { prisma } from "@/lib/prisma";
import { hasPermission } from "@/lib/permissions";
import { listLayaways } from "@/lib/layaways";
import { getPhotosByVariant } from "@/lib/pet-stock";
import { AuthenticatedShell } from "@/components/layout/authenticated-shell";
import { ModuleHeader, ModuleTabs } from "@/components/layout/module-screen";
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
  const [photos, activeCount] = await Promise.all([
    getPhotosByVariant(layaways.flatMap((l) => l.items.map((i) => i.productVariantId))),
    current.key === "activos"
      ? layaways.length
      : prisma.onlineOrder.count({ where: { kind: "APARTADO", status: { in: ["NUEVO", "LISTO"] } } }),
  ]);

  return (
    <AuthenticatedShell isAdmin={isAdmin} employeeName={employee.name} contentClassName="overflow-hidden">
      <LayawayBoard
        key={current.key}
        header={
          <ModuleHeader title="Apartados">
            <ModuleTabs
              label="Estado de los apartados"
              active={`/apartados?estado=${current.key}`}
              tabs={SECTIONS.map((s) => ({
                href: `/apartados?estado=${s.key}`,
                label: s.label,
                count: s.key === "activos" ? activeCount : undefined,
              }))}
            />
          </ModuleHeader>
        }
        employeeId={employee.id}
        layaways={layaways}
        photos={photos}
        isActiveList={current.key === "activos"}
        hasOpenShift={!!openShift}
        canCancel={canCancel}
      />
    </AuthenticatedShell>
  );
}
