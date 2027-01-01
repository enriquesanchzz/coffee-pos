"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeftRight, Inbox, ReceiptText, Undo2 } from "lucide-react";
import { useBusinessSettings } from "@/components/layout/business-settings-context";
import { primaryActionClass, textActionClass } from "@/components/layout/module-classes";
import { Button } from "@/components/ui/button";
import { isLongShift, openForText } from "@/lib/cash-count";
import type { ShiftDetail, ShiftSaleRow } from "@/lib/shift";
import { formatDayMonth, formatShortDateTime, hoursSince } from "@/lib/time";
import { formatCurrency, pluralize } from "@/lib/utils";
import { CashMovementDialog } from "./cash-movement-dialog";
import { CloseShiftDialog } from "./close-shift-dialog";
import { CancelSaleDialog } from "./cancel-sale-dialog";
import { OpenDrawerDialog } from "./open-drawer-dialog";

const orderTypeLabels: Record<string, string> = {
  CONSUMO_LOCAL: "Mesa",
  PARA_LLEVAR: "Para llevar",
  DOMICILIO: "A domicilio",
};

const paymentMethodLabels: Record<string, string> = {
  EFECTIVO: "Efectivo",
  TARJETA: "Tarjeta",
  TRANSFERENCIA: "Transferencia",
  VALE: "Vale",
};

const actionClass =
  "flex min-h-14 w-full items-center gap-3.5 rounded-2xl bg-card px-4 text-left text-base font-medium hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary md:bg-muted";

// Caja con el turno abierto. El corte es ciego: aquí no se muestra el
// efectivo esperado ni nada que lo sume (close-shift-dialog.tsx).
export function ShiftSummary({
  shift,
  employee,
  hasCashDrawer = false,
}: {
  shift: ShiftDetail;
  employee: { id: string; name: string };
  // Hay un cajón configurado (Configuración → Caja y turnos).
  hasCashDrawer?: boolean;
}) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [movementOpen, setMovementOpen] = useState(false);
  const [closeOpen, setCloseOpen] = useState(false);
  const [saleToCancel, setSaleToCancel] = useState<ShiftSaleRow | null>(null);
  // Turno largo (Configuración → Caja: shiftWarnHours, 24 h por omisión).
  // Se calcula ya en el navegador para no depender de la hora del render.
  const { shiftWarnHours } = useBusinessSettings();
  const [hoursOpen, setHoursOpen] = useState(0);
  useEffect(() => {
    setHoursOpen(hoursSince(shift.openedAt));
  }, [shift.openedAt]);

  return (
    // En celular las dos columnas se vuelven una (`contents`) con las
    // acciones antes de las ventas y el corte fijo abajo.
    <div className="flex h-full flex-col gap-3 overflow-y-auto px-4 pt-4 md:flex-row md:gap-0 md:overflow-hidden md:p-0">
      <div className="contents md:flex md:min-w-0 md:flex-1 md:flex-col md:gap-4 md:overflow-y-auto md:px-6 md:py-4">
        <header>
          <h1 className="text-2xl font-semibold leading-8">Caja</h1>
          <p className="text-base text-muted-foreground">
            Turno {shift.type.toLowerCase()} de {shift.cashierName}, desde el {formatDayMonth(shift.openedAt)}
          </p>
        </header>

        {isLongShift(hoursOpen, shiftWarnHours) && (
          <p role="status" data-testid="aviso-turno-largo-caja" className="rounded-2xl bg-warning-muted px-4 py-3 text-base">
            <span className="font-semibold">La caja lleva {openForText(hoursOpen)} abierta.</span> Haz el corte y abre un turno nuevo.
          </p>
        )}

        <div className="grid flex-shrink-0 grid-cols-[3fr_2fr] gap-3 md:grid-cols-1 lg:grid-cols-[3fr_2fr]">
          <div className="flex min-w-0 flex-col rounded-2xl bg-warning-muted px-4 py-3">
            <span className="text-base font-medium">Vendido</span>
            <span data-testid="vendido" className="break-words text-3xl font-bold tabular-nums tracking-tight lg:text-5xl">
              {formatCurrency(shift.salesTotal)}
            </span>
            <span className="text-sm">{pluralize(shift.salesCount, "venta")}</span>
          </div>
          <div className="flex min-w-0 flex-col justify-between gap-2 rounded-2xl bg-card px-4 py-3">
            <span className="text-base font-medium">Fondo inicial</span>
            <span className="break-words text-xl font-semibold tabular-nums sm:text-2xl lg:text-3xl">{formatCurrency(shift.openingCash)}</span>
          </div>
        </div>

        <section aria-labelledby="ventas-turno" className="order-2 rounded-2xl bg-card px-4 py-3 md:order-none">
          <h2 id="ventas-turno" className="text-base font-semibold">
            Ventas del turno
          </h2>
          {shift.sales.length === 0 ? (
            <p className="py-2 text-base text-muted-foreground">Sin ventas todavía.</p>
          ) : (
            <ul className="mt-1 divide-y divide-border">
              {shift.sales.map((sale) => (
                <li key={sale.id} className="flex items-center justify-between gap-3 py-2">
                  <div className="min-w-0">
                    <p className="break-words text-base font-medium">
                      {sale.status === "ABIERTA"
                        ? `Cuenta abierta · Mesa ${sale.tableNumber ?? "—"}`
                        : `${orderTypeLabels[sale.orderType] ?? sale.orderType}${
                            sale.tableNumber ? ` ${sale.tableNumber}` : ""
                          } · ${sale.paymentMethods.map((m) => paymentMethodLabels[m] ?? m).join(", ")}`}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {formatShortDateTime(sale.createdAt)} · {sale.employeeName}
                    </p>
                  </div>
                  <div className="flex flex-shrink-0 items-center gap-3">
                    <span className="text-base font-semibold tabular-nums">{formatCurrency(sale.total + sale.tipAmount)}</span>
                    <button type="button" className={textActionClass} onClick={() => setSaleToCancel(sale)}>
                      {sale.status === "ABIERTA" ? "Cancelar" : "Anular"}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <div className="contents md:flex md:w-[300px] md:flex-shrink-0 md:flex-col md:border-l md:border-border md:bg-card lg:w-[360px]">
        <div className="contents md:flex md:min-h-0 md:flex-1 md:flex-col md:gap-5 md:overflow-y-auto md:p-5">
          <div className="order-1 flex flex-col gap-2 md:order-none">
            <button type="button" className={actionClass} onClick={() => setMovementOpen(true)}>
              <ArrowLeftRight className="h-5 w-5 flex-shrink-0" aria-hidden="true" />
              Movimiento de caja
            </button>
            <Link href="/caja/devolucion" className={actionClass}>
              <Undo2 className="h-5 w-5 flex-shrink-0" aria-hidden="true" />
              Devolución o cambio
            </Link>
            <Link href={`/caja/turno/${shift.id}/apertura`} target="_blank" className={actionClass}>
              <ReceiptText className="h-5 w-5 flex-shrink-0" aria-hidden="true" />
              Ticket de apertura
            </Link>
            {hasCashDrawer && (
              <button type="button" className={actionClass} onClick={() => setDrawerOpen(true)}>
                <Inbox className="h-5 w-5 flex-shrink-0" aria-hidden="true" />
                Abrir cajón
              </button>
            )}
          </div>

          <section aria-labelledby="movimientos-turno" className="order-3 max-md:rounded-2xl max-md:bg-card max-md:px-4 max-md:py-3 md:order-none">
            <h2 id="movimientos-turno" className="text-base font-semibold">
              Movimientos
            </h2>
            {shift.cashMovements.length === 0 ? (
              <p className="py-1 text-base text-muted-foreground">Sin retiros ni ingresos.</p>
            ) : (
              <ul className="divide-y divide-border">
                {shift.cashMovements.map((movement) => (
                  <li key={movement.id} className="flex justify-between gap-3 py-2 text-base">
                    <div className="min-w-0">
                      <p className="break-words">
                        {movement.type === "RETIRO" ? "Retiro" : "Ingreso"} · {movement.reason}
                      </p>
                      <p className="text-sm text-muted-foreground">
                        {formatShortDateTime(movement.createdAt)} · {movement.employeeName}
                      </p>
                    </div>
                    <span className="flex-shrink-0 font-semibold tabular-nums">
                      {movement.type === "RETIRO" ? "−" : "+"}
                      {formatCurrency(movement.amount)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
        <div className="sticky bottom-0 order-4 -mx-4 mt-auto bg-background px-4 py-3 md:static md:order-none md:mx-0 md:border-t md:border-border md:bg-card md:p-5">
          <Button className={primaryActionClass} onClick={() => setCloseOpen(true)}>
            Hacer corte de caja
          </Button>
        </div>
      </div>

      <CashMovementDialog open={movementOpen} onOpenChange={setMovementOpen} shiftId={shift.id} employeeId={employee.id} />
      {hasCashDrawer ? <OpenDrawerDialog open={drawerOpen} onOpenChange={setDrawerOpen} employeeId={employee.id} /> : null}
      <CancelSaleDialog
        sale={saleToCancel}
        onOpenChange={(open) => {
          if (!open) setSaleToCancel(null);
        }}
        branchId={shift.branchId}
        shiftId={shift.id}
        employeeId={employee.id}
      />
      <CloseShiftDialog open={closeOpen} onOpenChange={setCloseOpen} shiftId={shift.id} cashierId={employee.id} openedAt={shift.openedAt} />
    </div>
  );
}
