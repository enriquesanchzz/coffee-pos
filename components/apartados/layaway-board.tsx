"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { LayawayView } from "@/lib/layaways";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert } from "@/components/ui/alert";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useToast } from "@/components/ui/toast";
import { withActionErrors } from "@/lib/action-result";
import { formatCurrency } from "@/lib/utils";
import { formatDate, formatDateTime } from "@/lib/time";
import type { LayawayMethod } from "@/lib/layaways-shared";
import {
  addLayawayPaymentAction as addPaymentRaw,
  cancelLayawayAction as cancelRaw,
} from "@/actions/layaways";

const addPayment = withActionErrors(addPaymentRaw);
const cancelLayaway = withActionErrors(cancelRaw);

const METHOD_LABELS: Record<string, string> = { EFECTIVO: "Efectivo", TARJETA: "Tarjeta", TRANSFERENCIA: "Transferencia", VALE: "Vale" };
const METHOD_OPTIONS = [
  { value: "EFECTIVO", label: "Efectivo" },
  { value: "TARJETA", label: "Tarjeta" },
  { value: "TRANSFERENCIA", label: "Transferencia" },
] as const;

export function LayawayBoard({
  employeeId,
  layaways,
  hasOpenShift,
  canCancel,
  emptyText,
}: {
  employeeId: string;
  layaways: LayawayView[];
  hasOpenShift: boolean;
  canCancel: boolean;
  emptyText: string;
}) {
  if (layaways.length === 0) return <p className="text-sm text-muted-foreground">{emptyText}</p>;
  return (
    <ul className="grid gap-3 lg:grid-cols-2" data-testid="apartados">
      {layaways.map((l) => (
        <li key={l.id}>
          <LayawayCard layaway={l} employeeId={employeeId} hasOpenShift={hasOpenShift} canCancel={canCancel} />
        </li>
      ))}
    </ul>
  );
}

function dueBadge(l: LayawayView) {
  if (l.status === "ENTREGADO") return <Badge variant="success">Entregado</Badge>;
  if (l.status === "CANCELADO") return <Badge variant="outline">Cancelado</Badge>;
  if (l.daysLeft === null) return null;
  if (l.daysLeft < 0) return <Badge variant="destructive">Venció hace {-l.daysLeft} {-l.daysLeft === 1 ? "día" : "días"}</Badge>;
  if (l.daysLeft <= 3) return <Badge variant="warning">Vence en {l.daysLeft} {l.daysLeft === 1 ? "día" : "días"}</Badge>;
  return <Badge variant="secondary">Vence el {l.dueAt ? formatDate(l.dueAt) : ""}</Badge>;
}

function LayawayCard({
  layaway: l,
  employeeId,
  hasOpenShift,
  canCancel,
}: {
  layaway: LayawayView;
  employeeId: string;
  hasOpenShift: boolean;
  canCancel: boolean;
}) {
  const router = useRouter();
  const notify = useToast();
  const [payOpen, setPayOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<LayawayMethod>("EFECTIVO");
  const [note, setNote] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const active = l.status === "ACTIVO";

  function run(task: () => Promise<string>) {
    setError(null);
    startTransition(async () => {
      try {
        notify(await task());
        setPayOpen(false);
        setCancelOpen(false);
        setAmount("");
        setReason("");
        setNote("");
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo guardar.");
      }
    });
  }

  return (
    <Card data-testid={`apartado-${l.folio}`}>
      <CardContent className="flex flex-col gap-3 pt-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="flex flex-wrap items-center gap-2 font-semibold">
              {l.folio}
              {dueBadge(l)}
            </p>
            <p className="text-sm">
              {l.customer.name}
              {l.customer.phone && <span className="text-muted-foreground"> · {l.customer.phone}</span>}
            </p>
            <p className="text-xs text-muted-foreground">
              {formatDateTime(l.createdAt)}
              {l.createdBy && ` · lo hizo ${l.createdBy}`}
            </p>
          </div>
          <dl className="grid grid-cols-3 gap-3 text-right text-sm">
            <div>
              <dt className="text-muted-foreground">Total</dt>
              <dd className="font-semibold tabular-nums">{formatCurrency(l.total)}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Abonado</dt>
              <dd className="font-semibold tabular-nums">{formatCurrency(l.paid)}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Resta</dt>
              <dd className="font-semibold tabular-nums" data-testid="resta">
                {formatCurrency(l.remaining)}
              </dd>
            </div>
          </dl>
        </div>

        <ul className="text-sm">
          {l.items.map((i, k) => (
            <li key={k}>
              {i.quantity} × {i.label} <span className="text-muted-foreground">({formatCurrency(i.unitPrice)} c/u)</span>
            </li>
          ))}
        </ul>

        <details className="text-sm">
          <summary className="cursor-pointer text-muted-foreground">
            {l.payments.length} {l.payments.length === 1 ? "abono" : "abonos"}
          </summary>
          <ul className="mt-1 flex flex-col gap-0.5">
            {l.payments.map((p) => (
              <li key={p.id} className="flex justify-between gap-2">
                <span>
                  {formatDateTime(p.createdAt)} · {METHOD_LABELS[p.method]}
                  {p.note && ` (${p.note})`} · {p.employee}
                </span>
                <span className="tabular-nums">{formatCurrency(p.amount)}</span>
              </li>
            ))}
          </ul>
        </details>

        {l.status === "CANCELADO" && (
          <p className="text-sm text-muted-foreground">
            Motivo: {l.cancelReason}.{" "}
            {l.credit > 0 && l.voucherCode && (
              <>
                Saldo a favor de {formatCurrency(l.credit)} en el vale <span className="font-mono">{l.voucherCode}</span>.
              </>
            )}
          </p>
        )}

        {active && (
          <div className="flex flex-wrap gap-2">
            <Button className="h-11" onClick={() => setPayOpen(true)} disabled={!hasOpenShift} title={hasOpenShift ? undefined : "Abre un turno en Caja"}>
              Abonar
            </Button>
            <Link href={`/pos?pedido=${l.id}`} className={buttonVariants({ variant: "outline", className: "h-11" })}>
              {l.remaining > 0 ? "Liquidar y entregar" : "Entregar"}
            </Link>
            {canCancel && (
              <Button variant="ghost" className="h-11" onClick={() => setCancelOpen(true)}>
                Cancelar
              </Button>
            )}
          </div>
        )}
        {active && !hasOpenShift && <p className="text-xs text-muted-foreground">Para recibir abonos, abre un turno en Caja.</p>}
      </CardContent>

      <Dialog open={payOpen} onOpenChange={setPayOpen} title={`Abono a ${l.folio}`}>
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            run(async () => {
              const r = await addPayment({
                employeeId,
                orderId: l.id,
                payment: { method, amount: Number(amount), note: method === "TRANSFERENCIA" ? note : undefined },
              });
              return r.remaining > 0 ? `Abono guardado. Resta ${formatCurrency(r.remaining)}.` : "Abono guardado. Ya está liquidado: entrégalo en caja.";
            });
          }}
        >
          <p className="text-sm">
            Resta <span className="font-semibold">{formatCurrency(l.remaining)}</span>.{" "}
            <button type="button" className="underline" onClick={() => setAmount(l.remaining.toFixed(2))}>
              Liquidar todo
            </button>
          </p>
          <div className="flex flex-col gap-1">
            <Label htmlFor={`abono-${l.id}`}>Monto del abono</Label>
            <Input id={`abono-${l.id}`} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className="h-11" required />
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-sm font-medium">Forma de pago</span>
            <SegmentedControl label="Forma de pago del abono" options={METHOD_OPTIONS} value={method} onChange={setMethod} />
          </div>
          {method === "TRANSFERENCIA" && (
            <div className="flex flex-col gap-1">
              <Label htmlFor={`abono-ref-${l.id}`}>Banco o referencia (opcional)</Label>
              <Input id={`abono-ref-${l.id}`} value={note} onChange={(e) => setNote(e.target.value)} className="h-11" maxLength={120} />
            </div>
          )}
          {error && <Alert variant="error">{error}</Alert>}
          <Button type="submit" className="h-11" disabled={isPending}>
            {isPending ? "Guardando…" : "Guardar abono"}
          </Button>
        </form>
      </Dialog>

      <Dialog open={cancelOpen} onOpenChange={setCancelOpen} title={`Cancelar ${l.folio}`}>
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            run(async () => {
              const r = await cancelLayaway({ employeeId, orderId: l.id, reason });
              return r.voucherCode
                ? `Apartado cancelado. ${formatCurrency(r.credit)} quedan como saldo a favor en el vale ${r.voucherCode}.`
                : "Apartado cancelado.";
            });
          }}
        >
          <p className="text-sm">
            Las piezas vuelven a la venta. Lo abonado ({formatCurrency(l.paid)}) queda como saldo a favor del cliente en un vale que se
            cobra en caja.
          </p>
          <div className="flex flex-col gap-1">
            <Label htmlFor={`cancelar-${l.id}`}>Motivo</Label>
            <Input id={`cancelar-${l.id}`} value={reason} onChange={(e) => setReason(e.target.value)} className="h-11" maxLength={200} required />
          </div>
          {error && <Alert variant="error">{error}</Alert>}
          <Button type="submit" variant="destructive" className="h-11" disabled={isPending}>
            {isPending ? "Cancelando…" : "Cancelar apartado"}
          </Button>
        </form>
      </Dialog>
    </Card>
  );
}
