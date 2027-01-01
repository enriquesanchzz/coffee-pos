import type { Metadata } from "next";
import { requireAdminPage } from "@/lib/admin-page";
import { getRoles, getEmployeeDetail } from "@/lib/employees";
import { AuthenticatedShell } from "@/components/layout/authenticated-shell";
import { EmployeeForm } from "@/components/empleados/employee-form";
import { orNotFound } from "@/lib/not-found";

export const metadata: Metadata = { title: "Editar empleado" };

export default async function EditarEmpleadoPage({
  params,
}: {
  params: Promise<{ employeeId: string }>;
}) {
  const actor = await requireAdminPage("/empleados");

  const { employeeId } = await params;
  const [roles, employee] = await Promise.all([getRoles(), orNotFound(getEmployeeDetail(employeeId))]);

  return (
    <AuthenticatedShell isAdmin employeeName={actor.name} crumb={employee.name}>
      <EmployeeForm roles={roles} employee={employee} currentEmployeeId={actor.id} />
    </AuthenticatedShell>
  );
}
