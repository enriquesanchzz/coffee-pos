import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentEmployee, resolveRoleName } from "@/lib/session";
import { DEFAULT_BRANCH_ID } from "@/lib/constants";
import { getTodayChecklists } from "@/lib/checklists";
import { CHECKLISTS_ADMIN_HREF } from "@/lib/checklists-shared";
import { AuthenticatedShell } from "@/components/layout/authenticated-shell";
import { ChecklistBoard } from "@/components/checklists/checklist-board";

export const metadata: Metadata = { title: "Checklists" };
export const dynamic = "force-dynamic";

// Checklists del negocio (lib/checklists.ts): cualquier empleado marca los
// puntos; se reinician solos cada día o cada semana.
export default async function ChecklistsPage() {
  const employee = await getCurrentEmployee();
  if (!employee) redirect("/");
  const isAdmin = resolveRoleName(employee, DEFAULT_BRANCH_ID) === "ADMINISTRADOR";
  const lists = await getTodayChecklists();

  return (
    <AuthenticatedShell isAdmin={isAdmin} employeeName={employee.name}>
      <div className="mx-auto flex w-full max-w-4xl flex-col gap-4 p-4 sm:p-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold">Checklists</h1>
            <p className="text-sm text-muted-foreground">
              Marca cada punto al hacerlo. Queda quién lo hizo y a qué hora; las listas se reinician solas cada día o cada
              semana.
            </p>
          </div>
          {isAdmin && (
            <Link href={CHECKLISTS_ADMIN_HREF} className="inline-flex min-h-11 items-center text-sm underline underline-offset-2">
              Editar listas e historial
            </Link>
          )}
        </div>
        <ChecklistBoard employeeId={employee.id} lists={lists} />
      </div>
    </AuthenticatedShell>
  );
}
