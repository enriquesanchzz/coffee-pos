import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireAdminPage } from "@/lib/admin-page";
import { hasPermission } from "@/lib/permissions";
import { DEFAULT_BRANCH_ID } from "@/lib/constants";
import { listSeasons } from "@/lib/seasons";
import { SEASONS_HREF } from "@/lib/seasons-shared";
import { AuthenticatedShell } from "@/components/layout/authenticated-shell";
import { sectionContentClass } from "@/components/layout/module-classes";
import { DescuentosLayout } from "@/components/promociones/descuentos-layout";
import { SeasonsBoard } from "@/components/promociones/seasons-board";

export const metadata: Metadata = { title: "Temporadas" };

// Calendario de temporadas (lib/seasons-shared.ts): fechas que se repiten
// cada año, con aviso anticipado y lo vendido el año pasado.
export default async function TemporadasPage() {
  const employee = await requireAdminPage(SEASONS_HREF);
  if (!(await hasPermission(employee.id, DEFAULT_BRANCH_ID, "PROMOCION_GESTIONAR"))) redirect("/administracion");
  const seasons = await listSeasons({ withDetail: true });

  return (
    <AuthenticatedShell isAdmin employeeName={employee.name} contentClassName="overflow-hidden">
      <DescuentosLayout>
      <div className={sectionContentClass}>
        <div className="px-1">
          <h2 className="sr-only">Temporadas</h2>
          <p className="text-sm text-muted-foreground">
              Las fechas fuertes del año. Unos días antes aparecen en el Resumen de Administración con lo que se vendió el año pasado
              y lo que hay hoy, para surtir y preparar promociones a tiempo.
          </p>
        </div>
        <SeasonsBoard seasons={seasons} employeeId={employee.id} />
      </div>
      </DescuentosLayout>
    </AuthenticatedShell>
  );
}
