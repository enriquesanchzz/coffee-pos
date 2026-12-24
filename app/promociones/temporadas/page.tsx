import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireAdminPage } from "@/lib/admin-page";
import { hasPermission } from "@/lib/permissions";
import { DEFAULT_BRANCH_ID } from "@/lib/constants";
import { listSeasons } from "@/lib/seasons";
import { SEASONS_HREF } from "@/lib/seasons-shared";
import { AuthenticatedShell } from "@/components/layout/authenticated-shell";
import { buttonVariants } from "@/components/ui/button";
import { SeasonsBoard } from "@/components/promociones/seasons-board";

export const metadata: Metadata = { title: "Temporadas" };

// Calendario de temporadas (lib/seasons-shared.ts): fechas que se repiten
// cada año, con aviso anticipado y lo vendido el año pasado.
export default async function TemporadasPage() {
  const employee = await requireAdminPage(SEASONS_HREF);
  if (!(await hasPermission(employee.id, DEFAULT_BRANCH_ID, "PROMOCION_GESTIONAR"))) redirect("/administracion");
  const seasons = await listSeasons({ withDetail: true });

  return (
    <AuthenticatedShell isAdmin employeeName={employee.name} crumb="Temporadas">
      <div className="mx-auto flex max-w-4xl flex-col gap-4 p-4 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-lg font-semibold">Temporadas</h1>
            <p className="text-sm text-muted-foreground">
              Las fechas fuertes del año. Unos días antes aparecen en el Resumen de Administración con lo que se vendió el año pasado
              y lo que hay hoy, para surtir y preparar promociones a tiempo.
            </p>
          </div>
          <Link href="/promociones" className={buttonVariants({ variant: "outline", size: "sm" })}>
            ← Promociones
          </Link>
        </div>
        <SeasonsBoard seasons={seasons} employeeId={employee.id} />
      </div>
    </AuthenticatedShell>
  );
}
