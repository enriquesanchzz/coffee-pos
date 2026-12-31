"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { ArrowLeftRight, ChevronDown, ListChecks, Lock, LogOut, ReceiptText, Wallet } from "lucide-react";
import { logoutAction } from "@/actions/session";
import { CART_STORAGE_KEY, savedCartPieces } from "@/components/pos/cart-store";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { activeChildHref, isInModule, visibleModules, type NavModule } from "@/lib/navigation";
import { cn, pluralize } from "@/lib/utils";

// Caja abierta, para el punto y el menú de "Caja" (authenticated-shell.tsx).
export type NavShift = { id: string; cashierName: string; openedAtLabel: string; overdue: boolean };

const rowClass =
  "flex min-h-14 w-full items-center gap-3.5 rounded-2xl bg-muted px-4 text-left text-base font-medium hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";

export function EmployeeAvatar({ name }: { name: string }) {
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word.charAt(0).toUpperCase())
    .join("");
  return (
    <span aria-hidden="true" className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full bg-secondary text-base font-semibold text-secondary-foreground">
      {initials}
    </span>
  );
}

// "Caja" dentro del POS. Los pasos de cada opción son los de siempre.
export function CashMenu({
  open,
  onClose,
  shift,
  onMovement,
}: {
  open: boolean;
  onClose: () => void;
  shift: NavShift;
  onMovement: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onClose} title="Caja" placement="nav" className="md:top-28">
      <p className="-mt-4 mb-3.5 text-sm text-muted-foreground">
        Abierta el {shift.openedAtLabel} por {shift.cashierName}
      </p>
      <div className="flex flex-col gap-2">
        <button type="button" onClick={onMovement} className={rowClass}>
          <ArrowLeftRight className="h-5 w-5 flex-shrink-0" aria-hidden="true" />
          Movimiento de caja
        </button>
        <Link href={`/caja/turno/${shift.id}/apertura`} target="_blank" onClick={onClose} className={rowClass}>
          <ReceiptText className="h-5 w-5 flex-shrink-0" aria-hidden="true" />
          Imprimir ticket de apertura
        </Link>
        <Link href="/caja" onClick={onClose} className={rowClass}>
          <Wallet className="h-5 w-5 flex-shrink-0" aria-hidden="true" />
          Hacer corte de caja
        </Link>
      </div>
    </Dialog>
  );
}

// Todo lo que no cabe en la barra: los demás módulos con sus subsecciones,
// los atajos del POS y, en celular, Checklists.
export function MoreMenu({
  open,
  onClose,
  isAdmin,
  passwordSession,
  employeeName,
  onChangeEmployee,
}: {
  open: boolean;
  onClose: () => void;
  isAdmin: boolean;
  passwordSession: boolean;
  employeeName: string;
  onChangeEmployee: () => void;
}) {
  const pathname = usePathname();
  const modules = visibleModules(isAdmin).filter((mod) => mod.adminOnly);
  return (
    <Dialog open={open} onOpenChange={onClose} title="Más" placement="nav" className="md:w-[440px]">
      <div className="flex flex-col gap-4">
        <Link
          href="/checklists"
          onClick={onClose}
          aria-current={pathname?.startsWith("/checklists") ? "page" : undefined}
          className={cn(rowClass, "aria-[current]:bg-warning-muted md:hidden")}
        >
          <ListChecks className="h-5 w-5 flex-shrink-0" aria-hidden="true" />
          Checklists
        </Link>
        {modules.length > 0 && (
          <section aria-labelledby="mas-administracion" className="flex flex-col gap-2">
            <h3 id="mas-administracion" className="flex flex-wrap items-center gap-x-2 text-sm font-semibold text-muted-foreground">
              Administración
              {!passwordSession && (
                <span className="inline-flex items-center gap-1 font-normal">
                  <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                  Pide email y password
                </span>
              )}
            </h3>
            <ul className="grid grid-flow-row-dense grid-cols-1 gap-2 min-[380px]:grid-cols-2">
              {modules.map((mod) => (
                <ModuleItem key={mod.href} mod={mod} onNavigate={onClose} />
              ))}
            </ul>
          </section>
        )}
        {/* Desde md, el empleado está en la barra. */}
        <button type="button" onClick={onChangeEmployee} className={cn(rowClass, "md:hidden")}>
          <LogOut className="h-5 w-5 flex-shrink-0" aria-hidden="true" />
          <span className="min-w-0">
            Cambiar de empleado
            <span className="block truncate text-sm font-normal text-muted-foreground">Atiende {employeeName}</span>
          </span>
        </button>
        {pathname === "/pos" && <PosShortcutLegend />}
      </div>
    </Dialog>
  );
}

function ModuleItem({ mod, onNavigate }: { mod: NavModule; onNavigate: () => void }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const active = isInModule(pathname, mod);
  const [expanded, setExpanded] = useState(active);
  const current = mod.children && activeChildHref(pathname, searchParams, mod.children);
  const listId = `subsecciones-${mod.icon}`;
  const focus = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary";
  return (
    <>
      <li className={cn("flex min-w-0 rounded-2xl", active ? "bg-warning-muted" : "bg-muted")}>
        <Link
          href={mod.href}
          onClick={onNavigate}
          aria-current={active ? "page" : undefined}
          className={cn("flex min-h-12 min-w-0 flex-1 items-center rounded-2xl px-3 py-1.5 text-sm font-medium min-[420px]:text-base leading-tight hover:bg-secondary", focus, mod.children && "pr-0")}
        >
          <span className="min-w-0 hyphens-auto break-words">{mod.label}</span>
        </Link>
        {mod.children && (
          <button
            type="button"
            aria-expanded={expanded}
            aria-controls={listId}
            aria-label={`Secciones de ${mod.label}`}
            onClick={() => setExpanded((v) => !v)}
            className={cn("flex w-11 flex-shrink-0 items-center justify-center rounded-2xl hover:bg-secondary", focus)}
          >
            <ChevronDown className={cn("h-4 w-4 transition-transform motion-reduce:transition-none", expanded && "rotate-180")} aria-hidden="true" />
          </button>
        )}
      </li>
      {mod.children && expanded && (
        <li id={listId} className="col-span-full">
          <ul className="flex flex-wrap gap-1">
            {mod.children.map((child) => (
              <li key={child.href}>
                <Link
                  href={child.href}
                  onClick={onNavigate}
                  aria-current={current === child.href ? "page" : undefined}
                  className={cn(
                    "flex min-h-11 items-center rounded-full border border-border px-3.5 text-sm font-medium hover:bg-muted aria-[current]:border-primary aria-[current]:bg-primary aria-[current]:text-primary-foreground",
                    focus
                  )}
                >
                  {child.label}
                </Link>
              </li>
            ))}
          </ul>
        </li>
      )}
    </>
  );
}

// Tocar al empleado. Con una cuenta empezada se confirma: al salir se borra.
export function EmployeeMenu({ open, onClose, employeeName }: { open: boolean; onClose: () => void; employeeName: string }) {
  const [pieces, setPieces] = useState(0);
  useEffect(() => {
    if (open) setPieces(savedCartPieces());
  }, [open]);
  return (
    <Dialog open={open} onOpenChange={onClose} title={`Atiende ${employeeName}`} placement="nav" className="md:bottom-3 md:top-auto">
      <form
        action={logoutAction}
        className="flex flex-col gap-3"
        onSubmit={() => {
          // La orden en curso no debe quedar visible para el siguiente
          // empleado (cart-store.ts claimCart también lo protege).
          try {
            localStorage.removeItem(CART_STORAGE_KEY);
          } catch {
            // localStorage no disponible: no hay nada guardado.
          }
        }}
      >
        {pieces > 0 && (
          <p role="status" className="text-base">
            Hay una cuenta con {pluralize(pieces, "pieza")}. Si cambias de empleado, se borra.
          </p>
        )}
        <Button type="submit" variant={pieces > 0 ? "destructive" : "default"} className="h-14 rounded-2xl text-base">
          {pieces > 0 ? "Borrar la cuenta y cambiar" : "Cambiar de empleado"}
        </Button>
      </form>
    </Dialog>
  );
}

// Atajos del POS (pos-workspace.tsx). Solo desde lg: en tablet táctil no hay
// teclado que los use.
const POS_SHORTCUTS: [string, string][] = [
  ["/", "Buscar"],
  ["Enter", "Agregar"],
  ["F2", "Cobrar"],
  ["Esc", "Cerrar"],
];

function PosShortcutLegend() {
  return (
    <ul aria-label="Atajos de teclado" data-testid="atajos-pos" className="hidden flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted-foreground lg:flex">
      {POS_SHORTCUTS.map(([key, label]) => (
        <li key={key} className="flex items-center gap-1.5 whitespace-nowrap">
          <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground">{key}</kbd>
          {label}
        </li>
      ))}
    </ul>
  );
}
