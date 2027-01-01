import Link from "next/link";
import { canOpenAdmin, getEmployeeDetail, roleLabel } from "@/lib/employees";
import { primaryActionClass, textActionClass } from "@/components/layout/module-classes";
import { PanelSection } from "@/components/layout/panel-section";
import { RoutedPanel } from "@/components/layout/routed-split";
import { buttonVariants } from "@/components/ui/button";
import { EmployeeAccessActions } from "./employee-access-actions";
import { EmployeeBadgeActions } from "./employee-badge-actions";

export async function EmployeePanel({ employeeId, actorId }: { employeeId: string; actorId: string }) {
  const employee = await getEmployeeDetail(employeeId);
  const isSelf = employee.id === actorId;
  const opensAdmin = canOpenAdmin(employee);

  return (
    <RoutedPanel
      title={employee.name}
      folio={employee.isActive ? roleLabel(employee.roleName) : `${roleLabel(employee.roleName)} · Inactivo`}
      actions={
        <Link href={`/empleados/${employee.id}`} className={buttonVariants({ className: primaryActionClass })}>
          Editar empleado
        </Link>
      }
    >
      <PanelSection title="Puede">
        <Rows
          rows={[
            ["Cobrar y abrir caja", yesNo(employee.isActive && employee.isCashier)],
            ["Entrar con PIN", yesNo(employee.isActive && employee.hasPin)],
            ["Entrar a administración", yesNo(opensAdmin)],
          ]}
        />
      </PanelSection>

      <PanelSection title="Tarjeta de empleado">
        <Rows rows={[["Para identificarse en caja sin PIN", employee.hasBadge ? "Con tarjeta" : "Sin tarjeta"]]} />
        <p className="text-sm text-muted-foreground">Autorizar descuentos y anulaciones sigue pidiendo PIN.</p>
        <EmployeeBadgeActions employeeId={employee.id} employeeName={employee.name} hasBadge={employee.hasBadge} />
      </PanelSection>

      {(opensAdmin || employee.hasMfa || employee.openAdminSessions > 0) && (
        <PanelSection title="Acceso a administración">
          <Rows
            rows={[
              ["Verificación en dos pasos", employee.hasMfa ? "Activa" : "Sin activar"],
              ["Sesiones abiertas", String(employee.openAdminSessions)],
            ]}
          />
          {isSelf ? (
            <Link href="/administracion/mi-cuenta" className={`${textActionClass} self-start`}>
              Ver en Mi cuenta
            </Link>
          ) : (
            <EmployeeAccessActions
              actorId={actorId}
              employeeId={employee.id}
              employeeName={employee.name}
              hasMfa={employee.hasMfa}
              openSessions={employee.openAdminSessions}
            />
          )}
        </PanelSection>
      )}
    </RoutedPanel>
  );
}

const yesNo = (value: boolean) => (value ? "Sí" : "No");

function Rows({ rows }: { rows: [string, string][] }) {
  return (
    <dl className="-mt-3 divide-y divide-border text-base">
      {rows.map(([label, value]) => (
        <div key={label} className="flex justify-between gap-3 py-2.5">
          <dt className="min-w-0">{label}</dt>
          <dd className="flex-shrink-0 font-medium">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
