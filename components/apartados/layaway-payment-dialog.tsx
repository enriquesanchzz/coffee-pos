"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AmountField } from "@/components/caja/amount-field";
import { ChoiceButtons } from "@/components/caja/choice-buttons";
import { primaryActionClass } from "@/components/layout/module-classes";
import { CashKeypad } from "@/components/pos/cash-keypad";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/components/ui/toast";
import { addLayawayPaymentAction as addPaymentRaw } from "@/actions/layaways";
import { withActionErrors } from "@/lib/action-result";
import { pressCashKey } from "@/lib/cash-keypad";
import type { LayawayView } from "@/lib/layaways";
import { abonoError, remainingBalance, type LayawayMethod } from "@/lib/layaways-shared";
import { formatCurrency } from "@/lib/utils";

const addPayment = withActionErrors(addPaymentRaw);

const METHOD_OPTIONS = [
  { value: "EFECTIVO", label: "Efectivo" },
  { value: "TARJETA", label: "Tarjeta" },
  { value: "TRANSFERENCIA", label: "Transferencia" },
] as const;

export function LayawayPaymentDialog({
  layaway: l,
  employeeId,
  open,
  onOpenChange,
}: {
  layaway: LayawayView;
  employeeId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const notify = useToast();
  const [method, setMethod] = useState<LayawayMethod>("EFECTIVO");
  const [amount, setAmount] = useState("");
  // Un monto de "Mitad" o "Todo" se reemplaza con la siguiente tecla.
  const [preset, setPreset] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    if (!open) return;
    setMethod("EFECTIVO");
    setAmount("");
    setPreset(false);
    setNote("");
    setError(null);
  }, [open]);

  const value = Number(amount) || 0;
  const invalid = abonoError({ amount: value, total: l.total, paid: l.paid, first: false });
  const blocked = value <= 0 ? "Escribe el abono" : invalid ? `Le faltan ${formatCurrency(l.remaining)}` : null;

  function type(next: string) {
    setAmount(next);
    setPreset(false);
  }

  function press(key: string) {
    type(pressCashKey(amount, key, preset));
  }

  function choose(next: number) {
    setAmount(next.toFixed(2));
    setPreset(true);
  }

  function handleConfirm() {
    if (blocked || isPending) return;
    setError(null);
    startTransition(async () => {
      try {
        const r = await addPayment({
          employeeId,
          orderId: l.id,
          payment: { method, amount: value, note: method === "TRANSFERENCIA" ? note : undefined },
        });
        notify(r.remaining > 0 ? `Abono guardado. Resta ${formatCurrency(r.remaining)}.` : "Abono guardado. Ya está liquidado: entrégalo en caja.");
        onOpenChange(false);
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo guardar el abono.");
      }
    });
  }

  const quickClass = "h-14 min-w-0 flex-1 rounded-2xl bg-card px-2 text-base font-semibold tabular-nums";
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Abonar" subtitle={`${l.customer.name} · ${l.folio}`} placement="page">
      <div className="grid flex-1 grid-rows-[auto_1fr] gap-3 md:grid-cols-2 md:grid-rows-1 md:gap-5">
        <div className="flex min-w-0 flex-col gap-3">
          <ChoiceButtons label="Forma de pago del abono" options={METHOD_OPTIONS} value={method} onChange={setMethod} disabled={isPending} />
          <AmountField id="abono" label="Abono" value={amount} onChange={type} disabled={isPending} />
          <div className="flex gap-2">
            <Button type="button" variant="outline" className={quickClass} disabled={isPending} onClick={() => choose(Math.ceil(l.remaining * 50) / 100)}>
              Mitad
            </Button>
            <Button type="button" variant="outline" className={quickClass} disabled={isPending} onClick={() => choose(l.remaining)}>
              Todo · {formatCurrency(l.remaining)}
            </Button>
          </div>
          {method === "TRANSFERENCIA" && (
            <div className="flex flex-col gap-1">
              <Label htmlFor="abono-referencia">Banco o referencia (opcional)</Label>
              <Input
                id="abono-referencia"
                value={note}
                disabled={isPending}
                onChange={(e) => setNote(e.target.value)}
                className="h-12 rounded-2xl bg-card px-4 text-base"
                maxLength={120}
              />
            </div>
          )}
          <div className="flex min-h-16 flex-shrink-0 items-center justify-between gap-3 rounded-2xl bg-warning-muted px-4 py-2 md:min-h-28 md:flex-col md:items-start md:justify-center md:gap-0">
            <span className="text-base font-medium">Le queda por pagar</span>
            <span role="status" data-testid="queda" className="text-3xl font-bold tabular-nums tracking-tight md:text-4xl">
              {formatCurrency(invalid ? l.remaining : remainingBalance(l.total, l.paid + value))}
            </span>
          </div>
        </div>
        <div className="flex min-w-0 flex-col gap-3">
          <CashKeypad
            disabled={isPending}
            onKey={press}
            extra={{ label: ".", ariaLabel: "Punto decimal", onPress: () => press(".") }}
            className="flex-1 auto-rows-fr"
          />
          {error && <Alert variant="error">{error}</Alert>}
          <Button onClick={handleConfirm} disabled={isPending || blocked !== null} className={primaryActionClass}>
            {isPending ? "Guardando…" : (blocked ?? `Abonar ${formatCurrency(value)}`)}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
