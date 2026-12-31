import { Suspense } from "react";
import { Sidebar } from "./sidebar";
import { getSessionAuthLevel, getSessionEmployeeId } from "@/lib/session";
import { hasPermission } from "@/lib/permissions";
import { DEFAULT_BRANCH_ID } from "@/lib/constants";
import { getOpenShift } from "@/lib/catalog";
import { getBusinessSettings } from "@/lib/settings";
import { formatDateTime } from "@/lib/time";
import { OnlineOrdersProvider } from "./online-orders-context";
import { ShellMain } from "./shell-main";

// Marco de las pantallas internas: barra de módulos (a la izquierda desde md,
// abajo en celular) y el contenido, que se desplaza por su cuenta.
export async function AuthenticatedShell({
  isAdmin,
  employeeName,
  children,
  contentClassName,
  srTitle,
  crumb,
}: {
  isAdmin: boolean;
  employeeName: string;
  children: React.ReactNode;
  contentClassName?: string;
  // h1 solo para lectores de pantalla en pantallas sin título visible
  // (POS, Caja, Reportes) — A11Y-06.
  srTitle?: string;
  // Nombre para la última miga de pan (cliente, empleado, proveedor…).
  crumb?: string | null;
}) {
  // Con PIN (sin password) los módulos de Administración llevan candado.
  const passwordSession = (await getSessionAuthLevel()) === "password";
  // Pedidos en línea: el contador se consulta en toda la app para quien
  // vende (components/layout/online-orders-context.tsx).
  const employeeId = (await getSessionEmployeeId()) ?? "";
  const sells = !!employeeId && (await hasPermission(employeeId, DEFAULT_BRANCH_ID, "VENTA_REALIZAR"));
  const [shift, settings] = await Promise.all([getOpenShift(DEFAULT_BRANCH_ID), getBusinessSettings()]);
  const navShift = shift && {
    id: shift.id,
    cashierName: shift.cashier.name,
    openedAtLabel: formatDateTime(shift.openedAt),
    // Con el reloj del servidor, no el de la tablet.
    overdue: Date.now() - shift.openedAt.getTime() >= settings.shiftWarnHours * 3_600_000,
  };
  return (
    <OnlineOrdersProvider employeeId={employeeId} enabled={sells}>
    <div className="flex h-dvh flex-col-reverse overflow-hidden md:flex-row print:h-auto print:overflow-visible">
      {/* A11Y-07: saltar la barra de módulos con el teclado. */}
      <a
        href="#contenido"
        className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded-md focus:bg-background focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:shadow-md focus:ring-2 focus:ring-primary"
      >
        Saltar al contenido
      </a>
      {/* "Más" lee ?view= (useSearchParams). */}
      <Suspense>
        <Sidebar
          employeeId={employeeId}
          employeeName={employeeName}
          isAdmin={isAdmin}
          passwordSession={passwordSession}
          shift={navShift}
        />
      </Suspense>
      <ShellMain contentClassName={contentClassName} srTitle={srTitle} crumb={crumb}>
        {children}
      </ShellMain>
    </div>
    </OnlineOrdersProvider>
  );
}
