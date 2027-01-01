"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { ArrowLeftRight, ListChecks, LogOut, ReceiptText, SlidersHorizontal, Wallet } from "lucide-react";
import { logoutAction } from "@/actions/session";
import { CART_STORAGE_KEY, savedCartPieces } from "@/components/pos/cart-store";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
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

// Lo que no cabe en la barra de celular al vender. Desde md no hace falta:
// Checklists y el empleado están en la barra y "Más" entra directo a
// administración.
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
  return (
    <Dialog open={open} onOpenChange={onClose} title="Más" placement="nav">
      <div className="flex flex-col gap-2">
        <Link
          href="/checklists"
          onClick={onClose}
          aria-current={pathname?.startsWith("/checklists") ? "page" : undefined}
          className={cn(rowClass, "aria-[current]:bg-warning-muted")}
        >
          <ListChecks className="h-5 w-5 flex-shrink-0" aria-hidden="true" />
          Checklists
        </Link>
        {isAdmin && (
          <Link href="/administracion" onClick={onClose} className={rowClass}>
            <SlidersHorizontal className="h-5 w-5 flex-shrink-0" aria-hidden="true" />
            <span className="min-w-0">
              Administración
              {!passwordSession && <span className="block text-sm font-normal text-muted-foreground">Pide email y contraseña</span>}
            </span>
          </Link>
        )}
        <button type="button" onClick={onChangeEmployee} className={rowClass}>
          <LogOut className="h-5 w-5 flex-shrink-0" aria-hidden="true" />
          <span className="min-w-0">
            Cambiar de empleado
            <span className="block truncate text-sm font-normal text-muted-foreground">Atiende {employeeName}</span>
          </span>
        </button>
      </div>
    </Dialog>
  );
}

// Tocar al empleado. Con una cuenta empezada se confirma: al salir se borra.
export function EmployeeMenu({ open, onClose, employeeName }: { open: boolean; onClose: () => void; employeeName: string }) {
  const pathname = usePathname();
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
      {pathname === "/pos" && <PosShortcutLegend />}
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
    <ul aria-label="Atajos de teclado" data-testid="atajos-pos" className="mt-4 hidden flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted-foreground lg:flex">
      {POS_SHORTCUTS.map(([key, label]) => (
        <li key={key} className="flex items-center gap-1.5 whitespace-nowrap">
          <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground">{key}</kbd>
          {label}
        </li>
      ))}
    </ul>
  );
}
