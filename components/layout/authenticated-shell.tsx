import { Suspense } from "react";
import { Sidebar } from "./sidebar";
import { SessionBar } from "./session-bar";
import { getSessionAuthLevel, getSessionEmployeeId } from "@/lib/session";
import { hasPermission } from "@/lib/permissions";
import { DEFAULT_BRANCH_ID } from "@/lib/constants";
import { OnlineOrdersProvider } from "./online-orders-context";
import { ShellMain } from "./shell-main";

// Reemplaza el `<div className="flex h-screen"><Sidebar />...` repetido
// literal en las 8 páginas raíz — agrega la barra global de sesión abajo
// (antes solo vivía dentro de PosWorkspace) sin que cada página tenga que
// reservarle espacio a mano: al ser un hermano flex de la fila
// Sidebar+contenido (no `position: fixed`), el layout ya le deja su lugar.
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
  // Con PIN (sin password) los módulos de Administración llevan candado:
  // el menú lateral los agrupa colapsados para no llenar la barra.
  const passwordSession = (await getSessionAuthLevel()) === "password";
  // Pedidos en línea: el contador se consulta en toda la app para quien
  // vende (components/layout/online-orders-context.tsx).
  const employeeId = (await getSessionEmployeeId()) ?? "";
  const sells = !!employeeId && (await hasPermission(employeeId, DEFAULT_BRANCH_ID, "VENTA_REALIZAR"));
  return (
    <OnlineOrdersProvider employeeId={employeeId} enabled={sells}>
    <div className="flex h-screen flex-col">
      {/* A11Y-07: saltar el menú lateral con el teclado. */}
      <a
        href="#contenido"
        className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded-md focus:bg-background focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:shadow-md focus:ring-2 focus:ring-primary"
      >
        Saltar al contenido
      </a>
      <div className="flex flex-1 overflow-hidden">
        {/* Sidebar y SessionBar leen ?view= (useSearchParams). */}
        <Suspense>
          <Sidebar isAdmin={isAdmin} passwordSession={passwordSession} />
        </Suspense>
        <ShellMain contentClassName={contentClassName} srTitle={srTitle} crumb={crumb}>
          {children}
        </ShellMain>
      </div>
      <Suspense>
        <SessionBar employeeId={employeeId} employeeName={employeeName} isAdmin={isAdmin} />
      </Suspense>
    </div>
    </OnlineOrdersProvider>
  );
}
