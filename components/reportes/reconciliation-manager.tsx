"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Alert } from "@/components/ui/alert";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { withActionErrors } from "@/lib/action-result";
import { formatCurrency } from "@/lib/utils";
import {
  DAY_STATUS_LABELS,
  feePercent,
  reconciliationDifference,
  RECONCILED_METHOD_LABELS,
  RECONCILED_METHODS,
  type DayRow,
  type DayStatus,
  type ReconciledMethod,
} from "@/lib/reconciliation-shared";
import {
  removeReconciliation as removeReconciliationAction,
  saveReconciliation as saveReconciliationAction,
  setTransferVerified as setTransferVerifiedAction,
} from "@/actions/reconciliation";

const saveReconciliation = withActionErrors(saveReconciliationAction);
const removeReconciliation = withActionErrors(removeReconciliationAction);
const setTransferVerified = withActionErrors(setTransferVerifiedAction);

type Summary = {
  expected: number;
  received: number;
  reconciledExpected: number;
  fees: number;
  difference: number;
  pending: number;
  withDifference: number;
};

type Transfer = {
  id: string;
  saleId: string;
  folio: string;
  createdAt: string;
  amount: number;
  note: string | null;
  customer: string | null;
  verifiedAt: string | null;
  verifiedBy: string | null;
};

const STATUS_VARIANT: Record<DayStatus, "outline" | "success" | "warning" | "destructive"> = {
  pendiente: "outline",
  cuadra: "success",
  diferencia: "destructive",
  cambio: "warning",
};

function dayLabel(key: string) {
  return new Date(`${key}T12:00:00Z`).toLocaleDateString("es-MX", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}

function useRunner() {
  const router = useRouter();
  const notify = useToast();
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  function run(task: () => Promise<string | void>, onDone?: () => void) {
    setError(null);
    startTransition(async () => {
      try {
        const message = await task();
        if (message) notify(message);
        onDone?.();
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo guardar.");
      }
    });
  }
  return { error, isPending, run, setError };
}

export function ReconciliationManager({
  employeeId,
  rows,
  summary,
  transfers,
  unverifiedTransfers,
}: {
  employeeId: string;
  rows: DayRow[];
  summary: Record<ReconciledMethod, Summary>;
  transfers: Transfer[];
  unverifiedTransfers: number;
}) {
  const [method, setMethod] = useState<ReconciledMethod>("TARJETA");
  const visibleRows = rows.filter((r) => r.method === method && (r.expected !== 0 || r.reconciliation));
  const s = summary[method];

  return (
    <div className="flex flex-col gap-4">
      <div role="group" aria-label="Método de pago" className="flex gap-2">
        {RECONCILED_METHODS.map((m) => (
          <Button
            key={m}
            type="button"
            size="sm"
            variant={m === method ? "default" : "outline"}
            aria-pressed={m === method}
            onClick={() => setMethod(m)}
          >
            {RECONCILED_METHOD_LABELS[m]}
          </Button>
        ))}
      </div>

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4" data-testid="conciliacion-resumen">
        <Stat label="Cobrado en el sistema" value={formatCurrency(s.expected)} />
        <Stat label="Recibido" value={formatCurrency(s.received)} />
        <Stat
          label="Comisiones"
          value={formatCurrency(s.fees)}
          hint={s.fees > 0 ? `${feePercent(s.fees, s.reconciledExpected)}% de lo conciliado` : undefined}
        />
        <Stat
          label="Diferencias"
          value={formatCurrency(s.difference)}
          hint={`${s.pending} ${s.pending === 1 ? "día pendiente" : "días pendientes"}${s.withDifference ? ` · ${s.withDifference} por revisar` : ""}`}
          tone={Math.abs(s.difference) >= 0.005 ? "bad" : undefined}
        />
      </dl>

      {visibleRows.length === 0 ? (
        <p className="rounded-md border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
          Sin cobros con {RECONCILED_METHOD_LABELS[method].toLowerCase()} este mes.
        </p>
      ) : (
        <ul className="flex flex-col gap-2" data-testid="conciliacion-dias">
          {visibleRows.map((row) => (
            <DayItem key={`${row.date}|${row.method}`} row={row} employeeId={employeeId} />
          ))}
        </ul>
      )}

      {method === "TRANSFERENCIA" && (
        <TransfersCard employeeId={employeeId} transfers={transfers} unverified={unverifiedTransfers} />
      )}
    </div>
  );
}

function Stat({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: "bad" }) {
  return (
    <div className="rounded-lg border border-border p-3">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={tone === "bad" ? "text-lg font-semibold text-destructive" : "text-lg font-semibold"}>{value}</dd>
      {hint && <dd className="text-xs text-muted-foreground">{hint}</dd>}
    </div>
  );
}

function DayItem({ row, employeeId }: { row: DayRow; employeeId: string }) {
  const { error, isPending, run } = useRunner();
  const [editing, setEditing] = useState(false);
  const rec = row.reconciliation;
  const [received, setReceived] = useState(rec ? String(rec.received) : "");
  const [fee, setFee] = useState(rec ? String(rec.fee) : "");
  const [note, setNote] = useState(rec?.note ?? "");
  const preview = reconciliationDifference({ expected: row.expected, received: Number(received) || 0, fee: Number(fee) || 0 });
  const label = `${RECONCILED_METHOD_LABELS[row.method]} ${dayLabel(row.date)}`;

  return (
    <li className="rounded-lg border border-border p-3" data-testid={`dia-${row.date}-${row.method}`}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
        <span className="w-28 font-medium capitalize">{dayLabel(row.date)}</span>
        <span>
          Esperado <strong>{formatCurrency(row.expected)}</strong>
          <span className="text-muted-foreground">
            {" "}
            · {row.payments} {row.payments === 1 ? "pago" : "pagos"}
            {row.refunded > 0 ? ` · ${formatCurrency(row.refunded)} reembolsado` : ""}
          </span>
        </span>
        {rec && (
          <span>
            Recibido <strong>{formatCurrency(rec.received)}</strong>
            {rec.fee > 0 && <span className="text-muted-foreground"> + {formatCurrency(rec.fee)} comisión</span>}
          </span>
        )}
        {rec && Math.abs(rec.difference) >= 0.005 && (
          <span className="font-medium text-destructive">Diferencia {formatCurrency(rec.difference)}</span>
        )}
        <Badge variant={STATUS_VARIANT[row.status]} className="ml-auto">
          {DAY_STATUS_LABELS[row.status]}
        </Badge>
        {!editing && (
          <Button type="button" size="sm" variant="outline" onClick={() => setEditing(true)} aria-label={`${rec ? "Corregir" : "Conciliar"} ${label}`}>
            {rec ? "Corregir" : "Conciliar"}
          </Button>
        )}
      </div>
      {row.status === "cambio" && rec && (
        <p className="mt-1 text-xs text-warning">
          Al conciliar se esperaban {formatCurrency(rec.expected)}; ahora {formatCurrency(row.expected)} (hubo una anulación o
          devolución después). Revisa y vuelve a guardar.
        </p>
      )}
      {rec && !editing && (rec.note || rec.by) && (
        <p className="mt-1 text-xs text-muted-foreground">
          {rec.note}
          {rec.note && rec.by ? " · " : ""}
          {rec.by ? `Concilió ${rec.by}` : ""}
        </p>
      )}

      {editing && (
        <form
          className="mt-3 flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            run(
              async () => {
                await saveReconciliation({ employeeId, date: row.date, method: row.method, received: Number(received), fee: Number(fee) || 0, note });
                return "Conciliación guardada";
              },
              () => setEditing(false)
            );
          }}
        >
          {error && <Alert variant="error">{error}</Alert>}
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="flex flex-col gap-1">
              <Label htmlFor={`rec-${row.date}-${row.method}`}>
                {row.method === "TARJETA" ? "Depósito de la terminal" : "Llegó al banco"}
              </Label>
              <Input
                id={`rec-${row.date}-${row.method}`}
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                required
                value={received}
                onChange={(e) => setReceived(e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor={`fee-${row.date}-${row.method}`}>Comisión</Label>
              <Input
                id={`fee-${row.date}-${row.method}`}
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                value={fee}
                onChange={(e) => setFee(e.target.value)}
              />
            </div>
            <div className="flex flex-col justify-end text-sm">
              {received !== "" && (
                <span className={Math.abs(preview) >= 0.005 ? "font-medium text-destructive" : "font-medium text-success"} data-testid="diferencia-previa">
                  {Math.abs(preview) >= 0.005 ? `Diferencia ${formatCurrency(preview)}` : "Cuadra"}
                </span>
              )}
            </div>
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor={`note-${row.date}-${row.method}`}>Nota {Math.abs(preview) >= 0.005 ? "(obligatoria si hay diferencia)" : "(opcional)"}</Label>
            <Input
              id={`note-${row.date}-${row.method}`}
              maxLength={500}
              placeholder="Ej. el banco depositó el sábado junto con el viernes"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={isPending || received === ""}>
              Guardar
            </Button>
            <Button type="button" variant="outline" onClick={() => setEditing(false)}>
              Cancelar
            </Button>
            {rec && (
              <Button
                type="button"
                variant="ghost"
                disabled={isPending}
                onClick={() =>
                  run(
                    async () => {
                      await removeReconciliation({ employeeId, date: row.date, method: row.method });
                      return "El día vuelve a pendiente";
                    },
                    () => setEditing(false)
                  )
                }
              >
                Quitar conciliación
              </Button>
            )}
          </div>
        </form>
      )}
    </li>
  );
}

function TransfersCard({ employeeId, transfers, unverified }: { employeeId: string; transfers: Transfer[]; unverified: number }) {
  const { error, isPending, run } = useRunner();
  const [showAll, setShowAll] = useState(false);
  const shown = showAll ? transfers : transfers.filter((t) => !t.verifiedAt);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2">
          Transferencias por confirmar
          <Badge variant={unverified > 0 ? "warning" : "success"} data-testid="transferencias-pendientes">
            {unverified}
          </Badge>
        </CardTitle>
        <p className="text-sm text-muted-foreground">
          Búscala en tu banca en línea y márcala cuando la veas. Una captura de pantalla puede ser falsa; el movimiento en
          el banco no.
        </p>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {error && <Alert variant="error">{error}</Alert>}
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} />
          Mostrar también las ya confirmadas
        </label>
        {shown.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {transfers.length === 0 ? "No hubo transferencias este mes." : "Todas las transferencias del mes están confirmadas."}
          </p>
        ) : (
          <ul className="divide-y divide-border rounded-md border border-border" data-testid="transferencias">
            {shown.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center gap-2 p-3 text-sm">
                <div className="min-w-0 flex-1">
                  <p>
                    <strong>{formatCurrency(t.amount)}</strong> ·{" "}
                    <Link href={`/ventas/${t.saleId}`} className="underline">
                      Venta {t.folio}
                    </Link>
                    {t.customer ? ` · ${t.customer}` : ""}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {t.createdAt}
                    {t.note ? ` · Ref: ${t.note}` : ""}
                    {t.verifiedAt ? ` · Confirmada ${t.verifiedAt}${t.verifiedBy ? ` por ${t.verifiedBy}` : ""}` : ""}
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant={t.verifiedAt ? "ghost" : "outline"}
                  disabled={isPending}
                  aria-label={`${t.verifiedAt ? "Quitar confirmación" : "Confirmar"} transferencia de la venta ${t.folio}`}
                  onClick={() =>
                    run(async () => {
                      await setTransferVerified({ employeeId, paymentId: t.id, verified: !t.verifiedAt });
                      return t.verifiedAt ? "Confirmación quitada" : "Transferencia confirmada";
                    })
                  }
                >
                  {t.verifiedAt ? "Quitar confirmación" : "Confirmada en el banco"}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
