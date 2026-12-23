import type { Metadata } from "next";
import { requireAdminPage } from "@/lib/admin-page";
import { getRoles } from "@/lib/employees";
import { AuthenticatedShell } from "@/components/layout/authenticated-shell";
import { EmployeeForm } from "@/components/empleados/employee-form";

export const metadata: Metadata = { title: "Empleado nuevo" };

export default async function NuevoEmpleadoPage() {
  const actor = await requireAdminPage("/empleados/nuevo");

  const roles = await getRoles();

  return (
    <AuthenticatedShell isAdmin employeeName={actor.name}>
      <EmployeeForm roles={roles} />
    </AuthenticatedShell>
  );
}
