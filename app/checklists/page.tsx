import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentEmployee, resolveRoleName } from "@/lib/session";
import { DEFAULT_BRANCH_ID } from "@/lib/constants";
import { getTodayChecklists } from "@/lib/checklists";
import { CHECKLISTS_ADMIN_HREF } from "@/lib/checklists-shared";
import { AuthenticatedShell } from "@/components/layout/authenticated-shell";
import { ModuleHeader } from "@/components/layout/module-screen";
import { buttonVariants } from "@/components/ui/button";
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
      <ModuleHeader
        title="Checklists"
        description="Queda quién hizo cada punto y a qué hora."
        action={
          isAdmin && (
            <Link
              href={CHECKLISTS_ADMIN_HREF}
              className={buttonVariants({ variant: "outline", className: "h-12 rounded-2xl bg-card px-5 text-base" })}
            >
              Editar listas
            </Link>
          )
        }
      />
      <div className="px-4 pb-6 md:px-6">
        <ChecklistBoard employeeId={employee.id} lists={lists} />
      </div>
    </AuthenticatedShell>
  );
}
