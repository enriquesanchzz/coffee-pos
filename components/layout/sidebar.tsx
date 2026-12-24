"use client";

import Link from "next/link";
import { useState } from "react";
import { usePathname } from "next/navigation";
import {
  PackageCheck,
  ListChecks,
  ShoppingBag,
  Receipt,
  ShoppingCart,
  Wallet,
  Package,
  BookOpen,
  Truck,
  BarChart3,
  Users,
  UserCog,
  Settings,
  LayoutDashboard,
  Tag,
  Percent,
  Lock,
  ChevronDown,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { isInModule, NAV_MODULES, type NavIconName } from "@/lib/navigation";
import { useBusinessSettings } from "./business-settings-context";
import { useOnlineOrders } from "./online-orders-context";
import { newOrdersLabel } from "@/lib/online-orders-alert";

// Los 6 módulos definidos en el ADR / roadmap (ver docs/roadmap.md), más
// "Clientes" agregado en Fase 4 (no estaba en el ADR original de 6).
// needsPassword: además del rol, piden entrar con email y password (no
// basta el PIN) — se marca con un candado para que no sorprenda (QA-016).
// adminOnly: solo visibles para el rol ADMINISTRADOR — ver
// lib/session.ts resolveRoleName() y "cambios de administración" en
// docs/CONTINUE.md.
const ICONS: Record<NavIconName, LucideIcon> = {
  pos: ShoppingCart,
  caja: Wallet,
  pedidos: ShoppingBag,
  apartados: PackageCheck,
  checklists: ListChecks,
  administracion: LayoutDashboard,
  ventas: Receipt,
  clientes: Users,
  descuentos: Tag,
  promociones: Percent,
  reportes: BarChart3,
  compras: Truck,
  productos: BookOpen,
  inventario: Package,
  empleados: UserCog,
  configuracion: Settings,
};

// Lista única en lib/navigation.ts (también la usa el selector de zona de
// SessionBar). Las sub-secciones de Compras/Reportes no se repiten aquí:
// viven en la columna izquierda de cada módulo, igual que las categorías
// del POS.
const modules = NAV_MODULES.map((mod) => ({ ...mod, Icon: ICONS[mod.icon], enabled: true }));

export function Sidebar({ isAdmin, passwordSession = true }: { isAdmin: boolean; passwordSession?: boolean }) {
  const { businessName } = useBusinessSettings();
  const pathname = usePathname();
  const { counts: onlineCounts } = useOnlineOrders();
  // Los que no son ADMINISTRADOR no ven Administración. Un administrador
  // que entró con PIN sí, pero con candado (piden email y password): se
  // agrupan colapsados bajo "Administración" para que la barra de la caja
  // muestre solo lo que se usa al vender. Si ya está dentro de uno, el
  // grupo arranca abierto.
  const baseModules = modules.filter((mod) => !mod.adminOnly);
  const adminModules = isAdmin ? modules.filter((mod) => mod.adminOnly) : [];
  const collapsible = adminModules.length > 0 && !passwordSession;
  const [adminOpen, setAdminOpen] = useState(() => adminModules.some((mod) => isInModule(pathname, mod)));
  const showAdminItems = !collapsible || adminOpen;

  function renderLink(mod: (typeof modules)[number]) {
    const Icon = mod.Icon;
    const isActive = isInModule(pathname, mod);
    const newOrders = mod.icon === "pedidos" ? onlineCounts?.nuevos ?? 0 : 0;
    return (
      <Link
        key={mod.label}
        href={mod.href}
        aria-disabled={!mod.enabled}
        aria-current={isActive ? "page" : undefined}
        aria-label={newOrders > 0 ? `${mod.label} (${newOrdersLabel(newOrders)})` : undefined}
        className={cn(
          "flex items-center justify-between rounded-full px-3 py-2 text-sm font-medium transition-colors",
          !mod.enabled && "pointer-events-none text-muted-foreground",
          mod.enabled && isActive && "bg-primary text-primary-foreground",
          mod.enabled && !isActive && "text-foreground hover:bg-muted"
        )}
      >
        <span className="flex items-center gap-2">
          <Icon className="h-4 w-4" />
          {mod.label}
        </span>
        {newOrders > 0 && (
          <span
            className="ml-2 flex-shrink-0 whitespace-nowrap rounded-full bg-destructive px-2 py-0.5 text-xs font-semibold text-destructive-foreground"
            data-testid="pedidos-nuevos-menu"
            title={newOrdersLabel(newOrders)}
            aria-hidden="true"
          >
            {newOrders}
          </span>
        )}
        {mod.needsPassword && !passwordSession && (
          <Lock className="h-3.5 w-3.5 opacity-60" aria-label="Pide email y password" />
        )}
        {!mod.enabled && (
          <Badge variant="outline" className="text-[10px]">
            pronto
          </Badge>
        )}
      </Link>
    );
  }

  return (
    // Por debajo de xl (tablets/celulares) se oculta: ocupa 224px que el POS
    // necesita para el catálogo, y el selector de zona de SessionBar ya
    // permite navegar entre módulos.
    <aside className="hidden h-full w-56 flex-shrink-0 flex-col overflow-y-auto border-r border-border bg-muted/40 p-3 xl:flex">
      <div className="mb-4 px-3 py-1">
        <p className="text-sm font-semibold">{businessName}</p>
        <p className="text-xs text-muted-foreground">POS</p>
      </div>

      <nav aria-label="Módulos" className="flex flex-1 flex-col gap-1">
        {baseModules.map(renderLink)}
        {adminModules.length > 0 &&
          (collapsible ? (
            <button
              type="button"
              aria-expanded={adminOpen}
              aria-controls="modulos-administracion"
              onClick={() => setAdminOpen((open) => !open)}
              className="mt-3 flex items-center justify-between rounded-full px-3 py-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground hover:bg-muted"
            >
              <span className="flex items-center gap-1.5">
                <Lock aria-hidden="true" className="h-3 w-3" />
                Administración ({adminModules.length})
              </span>
              <ChevronDown aria-hidden="true" className={cn("h-3.5 w-3.5 transition-transform", adminOpen && "rotate-180")} />
            </button>
          ) : (
            <p className="mb-1 mt-3 px-3 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              Administración
            </p>
          ))}
        {adminModules.length > 0 && showAdminItems && (
          <div id="modulos-administracion" className="flex flex-col gap-1">
            {adminModules.map(renderLink)}
          </div>
        )}
      </nav>
    </aside>
  );
}
