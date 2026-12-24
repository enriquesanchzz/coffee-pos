"use client";

import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { useBusinessSettings } from "@/components/layout/business-settings-context";
import { isLongShift } from "@/lib/cash-count";
import type { ShiftDetail, ShiftSaleRow } from "@/lib/shift";
import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatCurrency } from "@/lib/utils";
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
import { formatDateTime, hoursSince } from "@/lib/time";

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
  const longShift = isLongShift(hoursOpen, shiftWarnHours);

  return (
    <div className="mx-auto flex h-full max-w-2xl flex-col gap-4 overflow-y-auto p-6">
      <div>
        <p className="text-sm text-muted-foreground">
          Cajero: <span className="font-medium text-foreground">{shift.cashierName}</span>
        </p>
        <p className="text-xs text-muted-foreground">
          Turno {shift.type.toLowerCase()} — abierto{" "}
          {formatDateTime(shift.openedAt)}
        </p>
      </div>

      {/* Arriba: la lista de ventas puede ser larga y el botón de cerrar
          queda hasta abajo. */}
      {longShift && (
        <Alert variant="warning" data-testid="aviso-turno-largo-caja">
          El turno lleva {hoursOpen >= 48 ? `${Math.floor(hoursOpen / 24)} días` : `${hoursOpen} horas`} abierto. Haz el
          corte (abajo, &ldquo;Cerrar turno&rdquo;) y abre uno nuevo: así cada día queda en su propio corte.
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Resumen del turno</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-1 text-sm">
          <div className="flex justify-between">
            <span className="text-muted-foreground">Fondo inicial</span>
            <span>{formatCurrency(shift.openingCash)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">Ventas ({shift.salesCount})</span>
            <span>{formatCurrency(shift.salesTotal)}</span>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Ventas del turno</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          {shift.sales.length === 0 ? (
            <p className="text-sm text-muted-foreground">Sin ventas todavía.</p>
          ) : (
            shift.sales.map((sale) => (
              <div key={sale.id} className="flex items-center justify-between gap-3 text-sm">
                <div className="min-w-0">
                  <p>
                    {sale.status === "ABIERTA"
                      ? `Cuenta abierta · Mesa ${sale.tableNumber ?? "—"}`
                      : `${orderTypeLabels[sale.orderType] ?? sale.orderType}${
                          sale.tableNumber ? ` ${sale.tableNumber}` : ""
                        } · ${sale.paymentMethods.map((m) => paymentMethodLabels[m] ?? m).join(", ")}`}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {sale.employeeName} — {formatDateTime(sale.createdAt)}
                  </p>
                </div>
                <div className="flex flex-shrink-0 items-center gap-3">
                  <span>{formatCurrency(sale.total + sale.tipAmount)}</span>
                  <Button size="sm" variant="outline" onClick={() => setSaleToCancel(sale)}>
                    {sale.status === "ABIERTA" ? "Cancelar" : "Anular"}
                  </Button>
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Movimientos de efectivo</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          {shift.cashMovements.length === 0 ? (
            <p className="text-sm text-muted-foreground">Sin retiros ni ingresos todavía.</p>
          ) : (
            shift.cashMovements.map((movement) => (
              <div key={movement.id} className="flex justify-between text-sm">
                <div>
                  <p>
                    {movement.type === "RETIRO" ? "Retiro" : "Ingreso"} — {movement.reason}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {movement.employeeName} —{" "}
                    {formatDateTime(movement.createdAt)}
                  </p>
                </div>
                <span>
                  {movement.type === "RETIRO" ? "-" : "+"}
                  {formatCurrency(movement.amount)}
                </span>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <div className="flex flex-wrap gap-2">
        <Link href="/caja/devolucion" className={buttonVariants({ variant: "outline", className: "flex-1" })}>
          Devolución o cambio
        </Link>
        <Button variant="outline" className="flex-1" onClick={() => setMovementOpen(true)}>
          Registrar retiro/ingreso
        </Button>
        {hasCashDrawer ? (
          <Button variant="outline" className="flex-1" onClick={() => setDrawerOpen(true)}>
            Abrir cajón
          </Button>
        ) : null}
        <Button variant="destructive" className="flex-1" onClick={() => setCloseOpen(true)}>
          Cerrar turno
        </Button>
      </div>

      <CashMovementDialog
        open={movementOpen}
        onOpenChange={setMovementOpen}
        shiftId={shift.id}
        employeeId={employee.id}
      />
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
      <CloseShiftDialog
        open={closeOpen}
        onOpenChange={setCloseOpen}
        shiftId={shift.id}
        cashierId={employee.id}
        openedAt={shift.openedAt}
      />
    </div>
  );
}
