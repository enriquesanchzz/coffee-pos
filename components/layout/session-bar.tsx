"use client";

import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { activeChildHref, isInModule, visibleModules } from "@/lib/navigation";
import { logoutAction } from "@/actions/session";
import { CART_STORAGE_KEY } from "@/components/pos/cart-store";
import { ConnectionBadge } from "./connection-status";
import { LogOut, ShoppingBag } from "lucide-react";
import Link from "next/link";
import { useOnlineOrders } from "./online-orders-context";
import { WebSignups } from "./web-signups";
import { newOrdersLabel } from "@/lib/online-orders-alert";

// Mismos módulos y sub-secciones que el menú lateral (lib/navigation.ts):
// "zona" = sección de la UI, no sucursal/estación física (ver
// docs/CONTINUE.md "cambios de administración"). Los módulos con
// sub-secciones (Compras, Reportes) se listan como grupo para que en
// celular también se llegue directo a Proveedores, Conteos, etc.
export function SessionBar({
  employeeId,
  employeeName,
  isAdmin,
}: {
  employeeId: string;
  employeeName: string;
  isAdmin: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const modules = visibleModules(isAdmin);
  const { counts: onlineCounts } = useOnlineOrders();
  const newOrders = onlineCounts?.nuevos ?? 0;
  const currentModule = modules.find((mod) => isInModule(pathname, mod));
  const currentValue = currentModule
    ? activeChildHref(pathname, searchParams, currentModule.children ?? []) ?? currentModule.href
    : "";

  return (
    // Franja fija oscura a propósito, independiente del acento/modo elegido
    // en Administración → Apariencia: es un ancla visual constante para
    // identificar quién opera el sistema, no debe cambiar con el tema.
    <footer aria-label="Sesión" className="flex h-12 shrink-0 items-center border-t border-neutral-700 justify-between gap-2 bg-neutral-900 px-3 text-neutral-50 sm:px-4">
      <div className="flex min-w-0 items-center gap-2">
        <p className="min-w-0 truncate text-sm" title={employeeName}>
          <span className="hidden sm:inline">Atendiendo: </span>
          <span className="font-semibold">{employeeName}</span>
        </p>
        <ConnectionBadge />
        {/* Pedidos en línea nuevos: en cualquier pantalla y a cualquier
            ancho (el menú lateral se oculta bajo xl). */}
        {newOrders > 0 && (
          <Link
            href="/pedidos"
            data-testid="pedidos-nuevos-barra"
            className="inline-flex h-8 flex-shrink-0 items-center gap-1.5 rounded-full bg-destructive px-3 text-sm font-semibold text-destructive-foreground hover:bg-destructive/90"
          >
            <ShoppingBag className="h-4 w-4" aria-hidden="true" />
            <span className="sr-only">Pedidos en línea: </span>
            {/* En celular solo el número: con el texto completo se encimaba
                con el selector de zona (390 px). */}
            <span className="sm:hidden">{newOrders}</span>
            <span className="hidden sm:inline">{newOrdersLabel(newOrders)}</span>
          </Link>
        )}
        <WebSignups employeeId={employeeId} />
        {pathname === "/pos" && <PosShortcutLegend />}
      </div>
      <div className="flex flex-shrink-0 items-center gap-2 sm:gap-4">
        <select
          aria-label="Cambiar de zona"
          value={currentValue}
          onChange={(e) => {
            if (e.target.value) router.push(e.target.value);
          }}
          className="h-9 max-w-[11rem] rounded-md border border-neutral-700 bg-neutral-900 px-2 text-sm text-neutral-50 sm:max-w-none"
        >
          {modules.map((mod) =>
            mod.children ? (
              <optgroup key={mod.href} label={mod.label}>
                {mod.children.map((child) => (
                  <option key={child.href} value={child.href}>
                    {child.label}
                  </option>
                ))}
              </optgroup>
            ) : (
              <option key={mod.href} value={mod.href}>
                {mod.label}
              </option>
            )
          )}
        </select>
        <form
          action={logoutAction}
          onSubmit={() => {
            // La orden en curso no debe quedar visible para el siguiente
            // empleado que use este navegador (ver cart-store.ts, ahora en
            // localStorage — claimCart ya lo protege por ownerKey, pero
            // esto lo limpia también de inmediato al salir).
            try {
              localStorage.removeItem(CART_STORAGE_KEY);
            } catch {
              // localStorage no disponible: no hay nada guardado.
            }
          }}
        >
          <button
            type="submit"
            className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-md border border-neutral-600 px-3 text-sm text-neutral-100 transition-colors hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-300"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            <span className="sm:hidden">Salir</span>
            <span className="hidden sm:inline">Cambiar de empleado</span>
          </button>
        </form>
      </div>
    </footer>
  );
}

// Atajos del POS (pos-workspace.tsx). Solo desde lg: en tablet táctil no
// hay teclado que los use y la barra no tiene lugar.
const POS_SHORTCUTS: [string, string][] = [
  ["/", "Buscar"],
  ["Enter", "Agregar"],
  ["F2", "Cobrar"],
  ["Esc", "Cerrar"],
];

function PosShortcutLegend() {
  return (
    <ul aria-label="Atajos de teclado" data-testid="atajos-pos" className="hidden items-center gap-3 text-xs text-neutral-300 lg:flex">
      {POS_SHORTCUTS.map(([key, label]) => (
        <li key={key} className="flex items-center gap-1 whitespace-nowrap">
          <kbd className="rounded border border-neutral-600 bg-neutral-800 px-1.5 py-0.5 font-mono text-xs text-neutral-50">{key}</kbd>
          {label}
        </li>
      ))}
    </ul>
  );
}
