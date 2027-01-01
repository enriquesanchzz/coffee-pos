"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { PaymentMethod } from "@prisma/client";
import { CircleCheck } from "lucide-react";
import { useBusinessSettings } from "@/components/layout/business-settings-context";
import { primaryActionClass, secondaryActionClass, textActionClass } from "@/components/layout/module-classes";
import { BigAmount } from "@/components/layout/module-screen";
import { CashKeypad } from "@/components/pos/cash-keypad";
import { Alert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/components/ui/toast";
import { cn, formatCurrency } from "@/lib/utils";
import { closeShift as closeShiftAction, previewShiftClose as previewShiftCloseAction } from "@/actions/shift";
import { withActionErrors } from "@/lib/action-result";
import { countedCashTotal, DENOMINATIONS, isLongShift, openForText, type Denomination } from "@/lib/cash-count";
import { pressCashKey } from "@/lib/cash-keypad";
import { hoursSince } from "@/lib/time";
import { AmountField } from "./amount-field";

// Ver lib/action-result.ts: convierte {__actionError} de vuelta en Error.
const closeShift = withActionErrors(closeShiftAction);
const previewShiftClose = withActionErrors(previewShiftCloseAction);

const METHOD_LABELS: Record<PaymentMethod, string> = {
  EFECTIVO: "Efectivo",
  TARJETA: "Tarjeta",
  TRANSFERENCIA: "Transferencia",
  VALE: "Vales de saldo a favor",
};
const REFUND_LABELS: Record<PaymentMethod, string> = {
  EFECTIVO: "Devuelto en efectivo",
  TARJETA: "Devuelto a tarjeta",
  TRANSFERENCIA: "Devuelto por transferencia",
  VALE: "Devuelto en vales",
};
const METHODS: PaymentMethod[] = ["EFECTIVO", "TARJETA", "TRANSFERENCIA", "VALE"];

type Preview = Awaited<ReturnType<typeof previewShiftClose>>;

const pieceId = (d: Denomination) => `piezas-${String(d.value).replace(".", "_")}`;
const pieceLabel = (d: Denomination) => (d.value >= 1 ? `$${d.value.toLocaleString("es-MX")}` : `${Math.round(d.value * 100)}¢`);

// Corte ciego: primero se cuenta y se registra el efectivo, y solo después
// se pide y se muestra lo que debe haber. El conteo registrado ya no se
// edita: un error de conteo se explica en el motivo de la diferencia.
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
  const [byPieces, setByPieces] = useState(true);
  const [pieces, setPieces] = useState<Record<string, string>>({});
  // La denominación que llena el teclado de la pantalla.
  const [active, setActive] = useState(0);
  const [hoursOpen, setHoursOpen] = useState(0);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [closingCash, setClosingCash] = useState("");
  const [differenceReason, setDifferenceReason] = useState("");
  const [confirmingPin, setConfirmingPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  // Cerrado el turno, aquí mismo se imprime el corte.
  const [closed, setClosed] = useState(false);
  const [countLocked, setCountLocked] = useState(false);
  const inputsRef = useRef<(HTMLInputElement | null)[]>([]);
  const notify = useToast();
  const router = useRouter();

  // Ya cerrado, al salir Caja pasa a "Abrir turno".
  function handleOpenChange(next: boolean) {
    if (isPending) return;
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
    setByPieces(true);
    setPieces({});
    setActive(0);
    setHoursOpen(openedAt ? hoursSince(openedAt) : 0);
  }, [open, shiftId, openedAt]);

  function setPiece(value: number, count: string) {
    if (!/^\d{0,4}$/.test(count)) return;
    const next = { ...pieces, [String(value)]: count };
    setPieces(next);
    // Un 0 escrito cuenta como contado: la caja puede estar vacía.
    setClosingCash(Object.values(next).some((v) => v !== "") ? countedCashTotal(next).toFixed(2) : "");
  }

  function goTo(index: number) {
    const next = index % DENOMINATIONS.length;
    setActive(next);
    inputsRef.current[next]?.focus();
  }

  function pressKey(key: string) {
    if (!byPieces) return setClosingCash((current) => pressCashKey(current, key));
    const { value } = DENOMINATIONS[active];
    setPiece(value, pressCashKey(pieces[String(value)] ?? "", key));
  }

  const counted = Number(closingCash) || 0;
  const hasCount = closingCash.trim() !== "" && closingCash !== ".";

  function loadPreview() {
    setError(null);
    previewShiftClose(shiftId)
      .then(setPreview)
      .catch((err) => setError(err instanceof Error ? err.message : "No se pudo calcular el corte."));
  }

  function handleLockCount() {
    if (!hasCount) return;
    setCountLocked(true);
    loadPreview();
  }

  const difference = preview ? Math.round((counted - preview.expectedCash) * 100) / 100 : 0;
  // Diferencia permitida sin motivo: Configuración → Caja y turnos.
  const needsReason = Math.abs(difference) > cashDifferenceTolerance + 0.005;
  const blocked = needsReason && !differenceReason.trim() ? "Escribe el motivo" : !confirmingPin.trim() ? "Falta el PIN" : null;

  function handleConfirm() {
    if (blocked || isPending) return;
    setError(null);
    startTransition(async () => {
      try {
        await closeShift({
          shiftId,
          cashierId,
          closingCash: counted,
          differenceReason: needsReason ? differenceReason : undefined,
          confirmingPin,
        });
        setClosed(true);
        notify("Caja cerrada.");
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo cerrar la caja.");
      }
    });
  }

  const title = closed ? "Caja cerrada" : countLocked ? "Corte de caja" : "Cuenta el efectivo";

  return (
    <Dialog open={open} onOpenChange={handleOpenChange} title={title} placement="page">
      {closed ? (
        <div className="m-auto flex w-full max-w-lg flex-col gap-3">
          <CircleCheck className="mx-auto h-16 w-16 text-success" aria-hidden="true" />
          <BigAmount label="Contaste" value={formatCurrency(counted)} tone="ok" />
          <Link
            href={`/caja/turno/${shiftId}/cierre`}
            target="_blank"
            className={buttonVariants({ variant: "outline", className: secondaryActionClass })}
          >
            Imprimir corte de caja
          </Link>
          <Button className={primaryActionClass} onClick={() => handleOpenChange(false)}>
            Abrir turno nuevo
          </Button>
        </div>
      ) : !countLocked ? (
        <form
          className="flex flex-1 flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            handleLockCount();
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-x-4">
            <p className="text-base text-muted-foreground">
              {isLongShift(hoursOpen, shiftWarnHours) && (
                <span data-testid="aviso-corte-turno-largo" className="font-medium text-foreground">
                  Lleva {openForText(hoursOpen)} abierta.{" "}
                </span>
              )}
              Incluye el fondo inicial y las propinas en efectivo.
            </p>
            <button
              type="button"
              onClick={() => {
                setByPieces((on) => !on);
                setPieces({});
                setActive(0);
                setClosingCash("");
              }}
              className={textActionClass}
            >
              {byPieces ? "Escribir el total" : "Contar billetes y monedas"}
            </button>
          </div>
          <div className="grid flex-1 grid-rows-[auto_1fr] gap-3 md:grid-cols-2 md:grid-rows-1 md:gap-5">
            {byPieces ? (
              <div data-testid="conteo-billetes" className="grid auto-rows-min grid-cols-3 gap-2 md:grid-cols-2">
                {DENOMINATIONS.map((d, index) => (
                  <label
                    key={d.value}
                    htmlFor={pieceId(d)}
                    className={cn(
                      "flex min-h-11 min-w-0 cursor-text items-center gap-1 rounded-xl border-2 bg-card px-2 md:min-h-16 md:rounded-2xl md:px-3",
                      active === index ? "border-primary dark:border-foreground" : "border-transparent"
                    )}
                  >
                    <span className="text-base font-semibold tabular-nums">{pieceLabel(d)}</span>
                    <span aria-hidden="true" className="hidden text-sm text-muted-foreground lg:inline">
                      {d.kind}
                    </span>
                    <input
                      id={pieceId(d)}
                      aria-label={`${d.kind === "billete" ? "Billetes" : "Monedas"} de ${pieceLabel(d)}`}
                      ref={(el) => {
                        inputsRef.current[index] = el;
                      }}
                      inputMode="none"
                      autoComplete="off"
                      placeholder="0"
                      value={pieces[String(d.value)] ?? ""}
                      onFocus={() => setActive(index)}
                      onChange={(e) => setPiece(d.value, e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key !== "Enter") return;
                        e.preventDefault();
                        goTo(index + 1);
                      }}
                      className="w-0 min-w-0 flex-1 bg-transparent text-right text-lg font-semibold tabular-nums outline-none placeholder:text-muted-foreground"
                    />
                  </label>
                ))}
              </div>
            ) : (
              <AmountField id="closingCash" label="Efectivo contado" value={closingCash} onChange={setClosingCash} />
            )}
            <div className="flex min-w-0 flex-col gap-3">
              <div className="flex min-h-16 flex-shrink-0 items-center justify-between gap-3 rounded-2xl bg-warning-muted px-4">
                <span className="text-base font-medium">Contado</span>
                <span role="status" data-testid="contado" className="min-w-0 truncate text-3xl font-bold tabular-nums tracking-tight">
                  {formatCurrency(counted)}
                </span>
              </div>
              <CashKeypad
                onKey={pressKey}
                extra={
                  byPieces
                    ? { label: "Siguiente", onPress: () => goTo(active + 1) }
                    : { label: ".", ariaLabel: "Punto decimal", onPress: () => pressKey(".") }
                }
                className="flex-1 auto-rows-fr"
              />
              <Button type="submit" disabled={!hasCount} className={primaryActionClass}>
                Registrar conteo
              </Button>
              <p className="text-center text-sm text-muted-foreground">Después ya no se puede cambiar.</p>
            </div>
          </div>
        </form>
      ) : !preview ? (
        error ? (
          <div className="flex flex-col items-start gap-3">
            <Alert variant="error">{error}</Alert>
            <Button variant="outline" className="h-12 rounded-2xl" onClick={loadPreview}>
              Reintentar
            </Button>
          </div>
        ) : (
          <p role="status" className="text-base text-muted-foreground">
            Calculando…
          </p>
        )
      ) : (
        <div className="flex flex-1 flex-col gap-4 md:grid md:grid-cols-2 md:gap-5">
          <form
            className="flex min-w-0 flex-col gap-4 md:order-2"
            onSubmit={(e) => {
              e.preventDefault();
              handleConfirm();
            }}
          >
            <BigAmount
              testId="resultado-corte"
              label={difference === 0 ? "Cuadra" : difference < 0 ? "Falta" : "Sobra"}
              value={difference === 0 ? "Exacto" : formatCurrency(Math.abs(difference))}
              note={difference !== 0 && !needsReason ? "Dentro de lo permitido." : undefined}
              tone={difference === 0 ? "ok" : needsReason ? "alert" : "honey"}
            />
            {needsReason && (
              <div className="flex flex-col gap-1">
                <Label htmlFor="differenceReason" className="text-base">
                  ¿Qué pasó?
                </Label>
                <Input
                  id="differenceReason"
                  placeholder="Motivo de la diferencia"
                  value={differenceReason}
                  onChange={(e) => setDifferenceReason(e.target.value)}
                  className="h-14 rounded-2xl bg-card px-4 text-base"
                />
              </div>
            )}
            <div className="flex flex-col gap-1">
              <Label htmlFor="confirmingPin" className="text-base">
                PIN de otro empleado
              </Label>
              <Input
                id="confirmingPin"
                type="password"
                inputMode="numeric"
                autoComplete="off"
                placeholder="Quien confirma el corte"
                value={confirmingPin}
                onChange={(e) => setConfirmingPin(e.target.value)}
                className="h-14 rounded-2xl bg-card px-4 text-base"
              />
            </div>
            {error && <Alert variant="error">{error}</Alert>}
            <Button type="submit" disabled={isPending || blocked !== null} className={cn(primaryActionClass, "md:mt-auto")}>
              {isPending ? "Cerrando…" : (blocked ?? "Cerrar caja")}
            </Button>
          </form>
          <div className="flex min-w-0 flex-col gap-4">
            <Lines title="Efectivo">
              <Line label="Fondo inicial" amount={preview.openingCash} />
              <Line label="Ventas en efectivo" amount={preview.cashSalesTotal} />
              {preview.retirosTotal > 0 && <Line label="Retiros" amount={-preview.retirosTotal} />}
              {preview.ingresosTotal > 0 && <Line label="Ingresos" amount={preview.ingresosTotal} />}
              {preview.retirosTotal === 0 && preview.ingresosTotal === 0 && <Line label="Retiros e ingresos" amount={0} />}
              {preview.refundsByMethod.EFECTIVO > 0 && <Line label="Devoluciones en efectivo" amount={-preview.refundsByMethod.EFECTIVO} />}
              <Line label="Debe haber" amount={preview.expectedCash} strong />
              <Line label="Contaste" amount={counted} strong />
            </Lines>
            <Lines title="Cobrado en el turno" note="Con propinas incluidas.">
              {METHODS.filter((m) => m !== "VALE" || preview.paymentsByMethod.VALE > 0).map((m) => (
                <Line key={m} label={METHOD_LABELS[m]} amount={preview.paymentsByMethod[m]} />
              ))}
              {METHODS.filter((m) => preview.refundsByMethod[m] > 0).map((m) => (
                <Line key={`dev-${m}`} label={REFUND_LABELS[m]} amount={-preview.refundsByMethod[m]} />
              ))}
              <Line label="Total de ventas" amount={preview.salesTotal} strong />
            </Lines>
            <Lines title="Propinas">
              {METHODS.filter((m) => m !== "VALE" && preview.tipsByMethod[m] > 0).map((m) => (
                <Line key={m} label={m === "EFECTIVO" ? "Efectivo, ya están en caja" : METHOD_LABELS[m]} amount={preview.tipsByMethod[m]} />
              ))}
              <Line label="Total" amount={preview.tipsTotal} strong />
            </Lines>
          </div>
        </div>
      )}
    </Dialog>
  );
}

function Lines({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="rounded-2xl bg-card px-4 py-3">
      <h3 className="text-base font-semibold">{title}</h3>
      {note && <p className="text-sm text-muted-foreground">{note}</p>}
      <dl className="mt-1 divide-y divide-border">{children}</dl>
    </section>
  );
}

function Line({ label, amount, strong }: { label: string; amount: number; strong?: boolean }) {
  return (
    <div className={cn("flex justify-between gap-3 py-2 text-base", strong && "font-semibold")}>
      <dt>{label}</dt>
      <dd className="tabular-nums">{formatCurrency(amount)}</dd>
    </div>
  );
}
