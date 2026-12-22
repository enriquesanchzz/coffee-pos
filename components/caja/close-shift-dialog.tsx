"use client";

import type { PaymentMethod } from "@prisma/client";
import { useBusinessSettings } from "@/components/layout/business-settings-context";
import { Alert } from "@/components/ui/alert";
import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatCurrency } from "@/lib/utils";
import { closeShift as closeShiftAction, previewShiftClose as previewShiftCloseAction } from "@/actions/shift";
import { withActionErrors } from "@/lib/action-result";
import { useToast } from "@/components/ui/toast";
import { countedCashTotal, DENOMINATIONS, isLongShift } from "@/lib/cash-count";
import { hoursSince } from "@/lib/time";

// Ver lib/action-result.ts: convierte {__actionError} de vuelta en Error.
const closeShift = withActionErrors(closeShiftAction);

const REFUND_LABELS: Record<PaymentMethod, string> = {
  EFECTIVO: "Reembolsado en efectivo",
  TARJETA: "Reembolsado a tarjeta",
  TRANSFERENCIA: "Reembolsado por transferencia",
  VALE: "En vales para cambio",
};
const previewShiftClose = withActionErrors(previewShiftCloseAction);

type Preview = {
  openingCash: number;
  salesTotal: number;
  tipsTotal: number;
  tipsByMethod: Record<PaymentMethod, number>;
  cashSalesTotal: number;
  paymentsByMethod: Record<PaymentMethod, number>;
  retirosTotal: number;
  ingresosTotal: number;
  refundsByMethod: Record<PaymentMethod, number>;
  refundsTotal: number;
  returnsCount: number;
  expectedCash: number;
};

export function CloseShiftDialog({
  open,
  onOpenChange,
  shiftId,
  cashierId,
  openedAt,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  shiftId: string;
  cashierId: string;
  // Para el aviso de turno largo (Configuración → Caja: shiftWarnHours).
  openedAt?: string | Date;
}) {
  const { cashDifferenceTolerance, shiftWarnHours } = useBusinessSettings();
  // Conteo opcional por billetes y monedas: llena "Efectivo contado".
  const [byPieces, setByPieces] = useState(false);
  const [pieces, setPieces] = useState<Record<string, string>>({});
  const [hoursOpen, setHoursOpen] = useState(0);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [closingCash, setClosingCash] = useState("0");
  const [differenceReason, setDifferenceReason] = useState("");
  const [confirmingPin, setConfirmingPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  // Una vez cerrado el turno, se queda este diálogo abierto con el enlace
  // para imprimir el corte — antes se cerraba solo y esa oportunidad se
  // perdía (no había otra forma de llegar al comprobante).
  const [closed, setClosed] = useState(false);
  // Corte ciego: primero se cuenta y se registra el efectivo, y solo después
  // se pide y se muestra lo esperado. Antes el esperado salía en pantalla
  // desde el principio y el conteo se podía "ajustar" para que cuadrara.
  // El conteo registrado ya no se edita: un error de conteo se explica en
  // el motivo de la diferencia.
  const [countLocked, setCountLocked] = useState(false);
  const notify = useToast();
  const router = useRouter();
  // Ya cerrado, al salir del diálogo Caja pasa a "Abrir turno".
  function handleOpenChange(next: boolean) {
    onOpenChange(next);
    if (!next && closed) router.refresh();
  }

  useEffect(() => {
    if (!open) return;
    setPreview(null);
    setClosingCash("");
    setDifferenceReason("");
    setConfirmingPin("");
    setError(null);
    setClosed(false);
    setCountLocked(false);
    setByPieces(false);
    setPieces({});
    setHoursOpen(openedAt ? hoursSince(openedAt) : 0);
  }, [open, shiftId, openedAt]);

  function setPiece(value: number, count: string) {
    const next = { ...pieces, [String(value)]: count };
    setPieces(next);
    const total = countedCashTotal(next);
    setClosingCash(total > 0 ? total.toFixed(2) : "");
  }
  const longShift = isLongShift(hoursOpen, shiftWarnHours);

  function handleLockCount() {
    const value = Number(closingCash);
    if (closingCash.trim() === "" || !Number.isFinite(value) || value < 0) {
      setError("Captura el efectivo contado.");
      return;
    }
    setError(null);
    setCountLocked(true);
    previewShiftClose(shiftId)
      .then(setPreview)
      .catch((err) => setError(err instanceof Error ? err.message : "No se pudo calcular el corte."));
  }

  // La diferencia solo se evalúa una vez capturado el conteo — antes salía
  // "Diferencia de -$581.70" en cuanto se abría el diálogo.
  const hasCount = closingCash.trim() !== "";
  const difference = preview && hasCount ? (Number(closingCash) || 0) - preview.expectedCash : 0;
  // Diferencia permitida sin motivo: Configuración → Caja y turnos.
  const hasDifference = hasCount && Math.abs(difference) > cashDifferenceTolerance + 0.005;

  function handleConfirm() {
    setError(null);
    startTransition(async () => {
      try {
        await closeShift({
          shiftId,
          cashierId,
          closingCash: Number(closingCash),
          differenceReason: hasDifference ? differenceReason : undefined,
          confirmingPin,
        });
        setClosed(true);
        notify("Turno cerrado.");
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo cerrar el turno.");
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange} title="Cerrar turno">
      {closed ? (
        <div className="flex flex-col gap-4">
          <p className="text-sm">Turno cerrado correctamente.</p>
          <div className="flex gap-2">
            <Link
              href={`/caja/turno/${shiftId}/cierre`}
              target="_blank"
              className="flex flex-1 items-center justify-center rounded-md border border-border text-sm font-medium hover:bg-muted"
            >
              Imprimir corte de caja
            </Link>
            <Button className="flex-1" onClick={() => handleOpenChange(false)} autoFocus>
              Cerrar
            </Button>
          </div>
        </div>
      ) : !countLocked ? (
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            handleLockCount();
          }}
        >
          {longShift && (
            <Alert variant="warning" data-testid="aviso-corte-turno-largo">
              Este turno lleva {hoursOpen >= 48 ? `${Math.floor(hoursOpen / 24)} días` : `${hoursOpen} horas`} abierto.
              Haz el corte hoy y abre uno nuevo: así cada día queda en su propio corte.
            </Alert>
          )}
          <p className="text-sm text-muted-foreground">
            Cuenta el efectivo de la caja (incluye el fondo inicial y las propinas en efectivo) y captúralo. El
            efectivo esperado se muestra después de registrar el conteo, y el conteo ya no se puede cambiar.
          </p>
          <div className="flex flex-col gap-1">
            <div className="flex items-end justify-between gap-2">
              <Label htmlFor="closingCash">Efectivo contado</Label>
              <button
                type="button"
                aria-expanded={byPieces}
                aria-controls="conteo-billetes"
                onClick={() => {
                  setByPieces((on) => !on);
                  setPieces({});
                  setClosingCash("");
                }}
                className="min-h-9 text-sm font-medium text-primary underline-offset-2 hover:underline"
              >
                {byPieces ? "Capturar el total" : "Contar por billetes y monedas"}
              </button>
            </div>
            <Input
              id="closingCash"
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              placeholder="0.00"
              autoFocus={!byPieces}
              readOnly={byPieces}
              aria-describedby={byPieces ? "conteo-billetes-nota" : undefined}
              value={closingCash}
              onChange={(e) => setClosingCash(e.target.value)}
            />
            {byPieces && (
              <p id="conteo-billetes-nota" className="text-xs text-muted-foreground">
                Suma de los billetes y monedas de abajo.
              </p>
            )}
          </div>
          {byPieces && (
            <div id="conteo-billetes" className="grid grid-cols-2 gap-x-6" data-testid="conteo-billetes">
              {(["billete", "moneda"] as const).map((kind) => (
                <fieldset key={kind} className="flex flex-col gap-1.5">
                  <legend className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    {kind === "billete" ? "Billetes" : "Monedas"}
                  </legend>
                  {DENOMINATIONS.filter((d) => d.kind === kind).map((d) => {
                    const id = `piezas-${String(d.value).replace(".", "_")}`;
                    const amount = d.value >= 1 ? `$${d.value.toLocaleString("es-MX")}` : `$${d.value.toFixed(2)}`;
                    return (
                      <div key={d.value} className="flex items-center justify-between gap-2">
                        <Label htmlFor={id} className="text-sm tabular-nums">
                          <span className="sr-only">{kind === "billete" ? "Billetes" : "Monedas"} de </span>
                          {amount}
                        </Label>
                        <Input
                          id={id}
                          type="number"
                          inputMode="numeric"
                          min="0"
                          step="1"
                          placeholder="0"
                          className="h-10 w-20 text-right"
                          value={pieces[String(d.value)] ?? ""}
                          onChange={(e) => setPiece(d.value, e.target.value)}
                        />
                      </div>
                    );
                  })}
                </fieldset>
              ))}
            </div>
          )}
          {error && <Alert variant="error">{error}</Alert>}
          <Button type="submit" disabled={!hasCount}>
            Registrar conteo
          </Button>
        </form>
      ) : !preview ? (
        error ? (
          <Alert variant="error">{error}</Alert>
        ) : (
          <p className="text-sm text-muted-foreground">Calculando efectivo esperado…</p>
        )
      ) : (
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1 text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Fondo inicial</span>
              <span>{formatCurrency(preview.openingCash)}</span>
            </div>
            <div className="flex justify-between font-medium">
              <span>Total de ventas</span>
              <span>{formatCurrency(preview.salesTotal)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Propinas</span>
              <span>{formatCurrency(preview.tipsTotal)}</span>
            </div>
            {preview.tipsTotal > 0 && (
              <>
                <div className="flex justify-between pl-3 text-xs">
                  <span className="text-muted-foreground">en efectivo (ya están en caja)</span>
                  <span>{formatCurrency(preview.tipsByMethod.EFECTIVO)}</span>
                </div>
                <div className="flex justify-between pl-3 text-xs">
                  <span className="text-muted-foreground">con tarjeta/transferencia (no están en caja)</span>
                  <span>{formatCurrency(preview.tipsByMethod.TARJETA + preview.tipsByMethod.TRANSFERENCIA)}</span>
                </div>
              </>
            )}
            <p className="mt-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Cobrado por tipo (incluye propinas)</p>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Efectivo</span>
              <span>{formatCurrency(preview.paymentsByMethod.EFECTIVO)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Tarjeta</span>
              <span>{formatCurrency(preview.paymentsByMethod.TARJETA)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Transferencia</span>
              <span>{formatCurrency(preview.paymentsByMethod.TRANSFERENCIA)}</span>
            </div>
            {preview.paymentsByMethod.VALE > 0 && (
              <div className="flex justify-between">
                <span className="text-muted-foreground">Vales de saldo a favor</span>
                <span>{formatCurrency(preview.paymentsByMethod.VALE)}</span>
              </div>
            )}
            {preview.returnsCount > 0 && (
              <>
                <p className="mt-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Devoluciones ({preview.returnsCount})
                </p>
                {(["EFECTIVO", "TARJETA", "TRANSFERENCIA", "VALE"] as const)
                  .filter((m) => preview.refundsByMethod[m] > 0)
                  .map((m) => (
                    <div key={m} className="flex justify-between">
                      <span className="text-muted-foreground">{REFUND_LABELS[m]}</span>
                      <span>-{formatCurrency(preview.refundsByMethod[m])}</span>
                    </div>
                  ))}
              </>
            )}
            <p className="mt-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Efectivo en caja</p>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Retiros</span>
              <span>
                {preview.retirosTotal > 0 ? "-" : ""}
                {formatCurrency(preview.retirosTotal)}
              </span>
            </div>
            {preview.refundsByMethod.EFECTIVO > 0 && (
              <div className="flex justify-between">
                <span className="text-muted-foreground">Devoluciones en efectivo</span>
                <span>-{formatCurrency(preview.refundsByMethod.EFECTIVO)}</span>
              </div>
            )}
            <div className="flex justify-between">
              <span className="text-muted-foreground">Ingresos</span>
              <span>{formatCurrency(preview.ingresosTotal)}</span>
            </div>
            <div className="flex justify-between border-t border-border pt-1 font-medium">
              <span>Efectivo esperado</span>
              <span>{formatCurrency(preview.expectedCash)}</span>
            </div>
          </div>

          <div className="flex justify-between text-sm font-medium">
            <span>Efectivo contado</span>
            <span>{formatCurrency(Number(closingCash))}</span>
          </div>

          {hasDifference && (
            <div className="flex flex-col gap-1">
              <p role="alert" className="text-sm text-destructive">
                Diferencia de {formatCurrency(difference)} — captura el motivo.
              </p>
              <Label htmlFor="differenceReason">Motivo de la diferencia</Label>
              <Input
                id="differenceReason"
                value={differenceReason}
                onChange={(e) => setDifferenceReason(e.target.value)}
              />
            </div>
          )}

          <div className="flex flex-col gap-1">
            <Label htmlFor="confirmingPin">PIN de quien autoriza el cierre</Label>
            <Input
              id="confirmingPin"
              type="password"
              inputMode="numeric"
              autoComplete="off"
              placeholder="PIN de un empleado distinto"
              value={confirmingPin}
              onChange={(e) => setConfirmingPin(e.target.value)}
            />
          </div>

          {error && <Alert variant="error">{error}</Alert>}

          <Button onClick={handleConfirm} disabled={isPending || !hasCount}>
            {isPending ? "Cerrando…" : "Confirmar cierre"}
          </Button>
        </div>
      )}
    </Dialog>
  );
}
