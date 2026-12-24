"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { SaleCorrectionView } from "@/lib/sale-corrections";
import { CORRECTABLE_METHODS, CORRECTION_REASON_MAX, type CorrectableMethod } from "@/lib/sale-corrections-shared";
import { PAYMENT_METHOD_LABELS } from "@/lib/settings-shared";
import { withActionErrors } from "@/lib/action-result";
import {
  correctSaleCustomer as correctSaleCustomerAction,
  correctSalePayments as correctSalePaymentsAction,
  searchCustomersForCorrection as searchCustomersAction,
} from "@/actions/sale-corrections";
import { formatCurrency } from "@/lib/utils";
import { formatDateTime } from "@/lib/time";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Alert } from "@/components/ui/alert";
import { Combobox } from "@/components/ui/combobox";
import { useToast } from "@/components/ui/toast";

const correctSalePayments = withActionErrors(correctSalePaymentsAction);
const correctSaleCustomer = withActionErrors(correctSaleCustomerAction);
const searchCustomers = withActionErrors(searchCustomersAction);

type Found = { id: string; name: string; phone: string | null };

// Corregir una venta cobrada (lib/sale-corrections-shared.ts): forma de pago
// con el turno abierto, y cliente (los puntos pasan al nuevo).
export function SaleCorrections({ saleId, employeeId, view }: { saleId: string; employeeId: string; view: SaleCorrectionView }) {
  const router = useRouter();
  const notify = useToast();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<"pago" | "cliente" | null>(null);
  const [reason, setReason] = useState("");
  const [methods, setMethods] = useState<Record<string, CorrectableMethod>>({});
  const [found, setFound] = useState<Found[]>([]);
  const [customerId, setCustomerId] = useState<string | null>(null);
  const [customerName, setCustomerName] = useState("");
  const [removeCustomer, setRemoveCustomer] = useState(false);

  function start(kind: "pago" | "cliente") {
    setError(null);
    setReason("");
    setMethods({});
    setCustomerId(null);
    setRemoveCustomer(false);
    setOpen(kind);
  }

  function run(task: () => Promise<unknown>, ok: string) {
    setError(null);
    startTransition(async () => {
      try {
        await task();
        notify(ok);
        setOpen(null);
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo guardar.");
      }
    });
  }

  async function search(query: string) {
    if (query.trim().length < 2) return setFound([]);
    try {
      setFound(await searchCustomers({ employeeId, query }));
    } catch {
      setFound([]);
    }
  }

  const changes = Object.entries(methods)
    .filter(([id, method]) => view.payments.find((p) => p.id === id)?.method !== method)
    .map(([paymentId, method]) => ({ paymentId, method }));
  const reasonField = (
    <div className="flex flex-col gap-1">
      <Label htmlFor={`correccion-motivo-${open}`}>Motivo (queda en la bitácora)</Label>
      <Input
        id={`correccion-motivo-${open}`}
        maxLength={CORRECTION_REASON_MAX}
        placeholder={open === "pago" ? "ej. Se marcó efectivo y pagó con tarjeta" : "ej. Se cobró a otro cliente por error"}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        className="h-11"
      />
    </div>
  );

  return (
    <Card>
      <CardContent className="flex flex-col gap-3 pt-4 text-sm">
        <div>
          <h2 className="font-medium">Corregir la venta</h2>
          <p className="text-muted-foreground">
            Para errores al cobrar, sin anular la venta. Para regresar productos usa Devolución o cambio.
          </p>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          <div className="flex flex-col gap-1">
            <Button type="button" variant="outline" disabled={!!view.paymentBlock} onClick={() => start("pago")}>
              Corregir forma de pago
            </Button>
            {view.paymentBlock && <span className="max-w-xs text-xs text-muted-foreground">{view.paymentBlock}</span>}
          </div>
          <div className="flex flex-col gap-1">
            <Button type="button" variant="outline" disabled={!!view.customerBlock} onClick={() => start("cliente")}>
              Corregir cliente
            </Button>
            {view.customerBlock && <span className="max-w-xs text-xs text-muted-foreground">{view.customerBlock}</span>}
          </div>
        </div>

        {view.history.length > 0 && (
          <ul className="flex flex-col gap-1 border-t border-border pt-2" aria-label="Correcciones">
            {view.history.map((h) => (
              <li key={h.id}>
                <span className="font-medium">{h.summary}</span>
                <span className="block text-xs text-muted-foreground">
                  {formatDateTime(h.createdAt)}
                  {h.employeeName ? ` · ${h.employeeName}` : ""} · {h.reason}
                </span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>

      <Dialog open={open === "pago"} onOpenChange={(v) => setOpen(v ? "pago" : null)} title="Corregir forma de pago">
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => correctSalePayments({ employeeId, saleId, changes, reason }), "Forma de pago corregida.");
          }}
        >
          <p className="text-sm text-muted-foreground">
            El monto no cambia, solo cómo se pagó. El corte del turno tomará la forma corregida.
          </p>
          {view.payments.map((p, i) => (
            <div key={p.id} className="flex flex-col gap-1">
              <Label htmlFor={`pago-${p.id}`}>
                Pago {view.payments.length > 1 ? `${i + 1} ` : ""}de {formatCurrency(p.amount)}
                {p.tip > 0 ? ` (incluye ${formatCurrency(p.tip)} de propina)` : ""}
              </Label>
              {p.block ? (
                <p className="text-sm text-muted-foreground">
                  {PAYMENT_METHOD_LABELS[p.method]} · {p.block}
                </p>
              ) : (
                <Select
                  id={`pago-${p.id}`}
                  value={methods[p.id] ?? p.method}
                  onChange={(e) => setMethods((m) => ({ ...m, [p.id]: e.target.value as CorrectableMethod }))}
                >
                  {CORRECTABLE_METHODS.map((m) => (
                    <option key={m} value={m}>
                      {PAYMENT_METHOD_LABELS[m]}
                    </option>
                  ))}
                </Select>
              )}
            </div>
          ))}
          {reasonField}
          {error && <Alert variant="error">{error}</Alert>}
          <Button type="submit" className="h-11" disabled={isPending || changes.length === 0 || reason.trim().length < 3}>
            Guardar corrección
          </Button>
        </form>
      </Dialog>

      <Dialog open={open === "cliente"} onOpenChange={(v) => setOpen(v ? "cliente" : null)} title="Corregir cliente">
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            const target = removeCustomer ? null : customerId;
            const name = customerName;
            run(
              () => correctSaleCustomer({ employeeId, saleId, customerId: target, reason }),
              target ? `La venta ahora es de ${name}.` : "La venta quedó sin cliente."
            );
          }}
        >
          <p className="text-sm text-muted-foreground">
            Cliente actual: <span className="font-medium text-foreground">{view.customer?.name ?? "sin cliente"}</span>. Los puntos de
            esta compra se le quitan y pasan al cliente correcto.
          </p>
          {!removeCustomer && (
            <div className="flex flex-col gap-1">
              <Label htmlFor="correccion-cliente">Cliente correcto</Label>
              <Combobox
                id="correccion-cliente"
                options={found.map((c) => ({ value: c.id, label: c.name, description: c.phone ?? undefined }))}
                value={customerId}
                onChange={(id) => {
                  setCustomerId(id);
                  setCustomerName(found.find((c) => c.id === id)?.name ?? "");
                }}
                onQueryChange={search}
                placeholder="Nombre, teléfono o tarjeta"
                emptyText="Escribe al menos 2 letras o números."
              />
            </div>
          )}
          {view.customer && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={removeCustomer} onChange={(e) => setRemoveCustomer(e.target.checked)} />
              Dejar la venta sin cliente
            </label>
          )}
          {reasonField}
          {error && <Alert variant="error">{error}</Alert>}
          <Button
            type="submit"
            className="h-11"
            disabled={isPending || (!removeCustomer && !customerId) || reason.trim().length < 3}
          >
            Guardar corrección
          </Button>
        </form>
      </Dialog>
    </Card>
  );
}
