"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { PaymentMethod } from "@prisma/client";
import { Alert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { QuantityStepper } from "@/components/ui/quantity-stepper";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useToast } from "@/components/ui/toast";
import { withActionErrors } from "@/lib/action-result";
import { computeReturnRefund } from "@/lib/return-math";
import type { SaleForReturn } from "@/lib/returns";
import { formatDateTime } from "@/lib/time";
import { formatCurrency } from "@/lib/utils";
import {
  createSaleReturn as createSaleReturnAction,
  findSaleForReturn as findSaleForReturnAction,
} from "@/actions/pos";

const createSaleReturn = withActionErrors(createSaleReturnAction);
const findSaleForReturn = withActionErrors(findSaleForReturnAction);

const REFUND_OPTIONS: { value: PaymentMethod; label: string }[] = [
  { value: "VALE", label: "Vale para cambio" },
  { value: "EFECTIVO", label: "Efectivo" },
  { value: "TARJETA", label: "Tarjeta" },
  { value: "TRANSFERENCIA", label: "Transferencia" },
];

const REFUND_HINTS: Record<PaymentMethod, string> = {
  VALE: "Cambio por otro producto: se le da un vale con este saldo y se cobra en el POS como forma de pago.",
  EFECTIVO: "Sale de la caja de este turno (queda como retiro en el corte).",
  TARJETA: "Haz la devolución en la terminal y confirma cuando salga aprobada.",
  TRANSFERENCIA: "Transfiérele al cliente y anota la referencia en el motivo.",
};

const REFUND_DONE: Record<PaymentMethod, string> = {
  VALE: "en un vale",
  EFECTIVO: "en efectivo",
  TARJETA: "a la tarjeta",
  TRANSFERENCIA: "por transferencia",
};

type Line = { quantity: number; restock: boolean };

type Done = { refundAmount: number; refundMethod: PaymentMethod; voucherCode: string | null };

export function SaleReturnForm({
  initialSale,
  branchId,
  shiftId,
  employeeId,
  returnDays,
}: {
  initialSale: SaleForReturn | null;
  branchId: string;
  shiftId: string;
  employeeId: string;
  returnDays: number;
}) {
  const router = useRouter();
  const notify = useToast();
  const [folio, setFolio] = useState("");
  const [sale, setSale] = useState<SaleForReturn | null>(initialSale);
  const [lines, setLines] = useState<Record<string, Line>>(() => initialLines(initialSale));
  const [refundMethod, setRefundMethod] = useState<PaymentMethod>("VALE");
  const [reason, setReason] = useState("");
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const [isPending, startTransition] = useTransition();

  function loadSale(next: SaleForReturn) {
    setSale(next);
    setLines(initialLines(next));
    setDone(null);
    setError(null);
    setReason("");
    setPin("");
  }

  function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      try {
        loadSale(await findSaleForReturn({ employeeId, folio }));
      } catch (err) {
        setSale(null);
        setError(err instanceof Error ? err.message : "No se encontró la venta.");
      }
    });
  }

  const request = useMemo(
    () => Object.entries(lines).map(([saleItemId, l]) => ({ saleItemId, quantity: l.quantity })),
    [lines]
  );
  const preview = useMemo(() => {
    if (!sale || !request.some((r) => r.quantity > 0)) return null;
    try {
      return computeReturnRefund({
        saleTotal: sale.total,
        saleSubtotal: sale.subtotal,
        alreadyRefunded: sale.alreadyRefunded,
        items: sale.items,
        request,
      });
    } catch {
      return null;
    }
  }, [sale, request]);

  function setLine(id: string, patch: Partial<Line>) {
    setLines((prev) => ({ ...prev, [id]: { ...prev[id], ...patch } }));
  }

  function handleConfirm() {
    if (!sale) return;
    setError(null);
    startTransition(async () => {
      try {
        const result = await createSaleReturn({
          saleId: sale.id,
          branchId,
          shiftId,
          employeeId,
          authorizingPin: pin,
          reason,
          refundMethod,
          items: Object.entries(lines)
            .filter(([, l]) => l.quantity > 0)
            .map(([saleItemId, l]) => ({ saleItemId, quantity: l.quantity, restock: l.restock })),
        });
        setDone(result);
        notify("Devolución registrada.");
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo registrar la devolución.");
      }
    });
  }

  if (done) {
    return (
      <Card data-testid="devolucion-lista">
        <CardHeader>
          <CardTitle>Devolución registrada</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 text-sm">
          <p>
            Se regresan <span className="font-semibold">{formatCurrency(done.refundAmount)}</span>{" "}
            {REFUND_DONE[done.refundMethod]}.
          </p>
          {done.voucherCode && (
            <div className="rounded-md border-2 border-dashed border-primary p-4 text-center print:border-black">
              <p className="text-xs uppercase tracking-wide text-muted-foreground">Vale de saldo a favor</p>
              <p className="font-mono text-2xl font-bold" data-testid="codigo-vale">
                {done.voucherCode}
              </p>
              <p>{formatCurrency(done.refundAmount)}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Dale este código al cliente. En el POS, al cobrar, elige &ldquo;Vale&rdquo; y escríbelo.
              </p>
            </div>
          )}
          <div className="flex flex-wrap gap-2 print:hidden">
            {done.voucherCode && (
              <Button variant="outline" onClick={() => window.print()}>
                Imprimir vale
              </Button>
            )}
            {done.voucherCode && (
              <Link href="/pos" className={buttonVariants({ variant: "default" })}>
                Cobrar el cambio en el POS
              </Link>
            )}
            <Button
              variant="outline"
              onClick={() => {
                setDone(null);
                setSale(null);
                setFolio("");
              }}
            >
              Otra devolución
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  const hasSelection = request.some((r) => r.quantity > 0);

  return (
    <div className="flex flex-col gap-4">
      <form onSubmit={handleSearch} className="flex items-end gap-2">
        <div className="flex flex-1 flex-col gap-1">
          <Label htmlFor="return-folio">Folio del ticket</Label>
          <Input
            id="return-folio"
            value={folio}
            onChange={(e) => setFolio(e.target.value)}
            placeholder="ej. 3F9K2LQA"
            autoComplete="off"
            className="font-mono uppercase"
          />
        </div>
        <Button type="submit" variant="outline" disabled={isPending || folio.trim().length < 8}>
          Buscar
        </Button>
      </form>
      <p className="-mt-2 text-xs text-muted-foreground">
        Cambios dentro de {returnDays} {returnDays === 1 ? "día" : "días"} (Configuración → Sitio público). La ropa de segunda
        mano no tiene cambios.
      </p>

      {error && !sale && <Alert variant="error">{error}</Alert>}

      {sale && (
        <>
          <Card>
            <CardHeader>
              <CardTitle>Venta {sale.folio}</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-3 text-sm">
              <p className="text-muted-foreground">
                {formatDateTime(sale.createdAt)}
                {sale.customerName && ` · ${sale.customerName}`} · cobrado {formatCurrency(sale.total)}
                {sale.alreadyRefunded > 0 && ` · ya se devolvieron ${formatCurrency(sale.alreadyRefunded)}`}
              </p>
              {sale.status !== "COMPLETADA" && (
                <Alert variant="error">{sale.status === "CANCELADA" ? "Esta venta está anulada." : "Esta cuenta sigue abierta."}</Alert>
              )}
              <ul className="flex flex-col divide-y divide-border">
                {sale.items.map((item) => {
                  const available = item.quantity - item.returnedBefore;
                  const line = lines[item.id];
                  const name = `${item.comboName ? `${item.comboName}: ` : ""}${item.productName}${item.variantName ? ` (${item.variantName})` : ""}`;
                  return (
                    <li key={item.id} className="flex flex-col gap-2 py-2" data-testid="renglon-devolucion">
                      <div className="flex justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-medium">{name}</p>
                          <p className="text-xs text-muted-foreground">
                            {item.quantity} × · {formatCurrency(item.lineTotal)}
                            {item.returnedBefore > 0 && ` · ${item.returnedBefore} ya devuelta${item.returnedBefore === 1 ? "" : "s"}`}
                          </p>
                        </div>
                        {item.notReturnable ? (
                          <span className="shrink-0 text-xs text-muted-foreground">
                            {item.notReturnable === "ENVIO" ? "Envío: no se devuelve" : "Segunda mano: sin cambios"}
                          </span>
                        ) : available <= 0 ? (
                          <span className="shrink-0 text-xs text-muted-foreground">Ya devuelto</span>
                        ) : (
                          <QuantityStepper
                            value={line?.quantity ?? 0}
                            min={0}
                            max={available}
                            itemName={name}
                            onDecrement={() => setLine(item.id, { quantity: Math.max(0, (line?.quantity ?? 0) - 1) })}
                            onIncrement={() => setLine(item.id, { quantity: Math.min(available, (line?.quantity ?? 0) + 1) })}
                          />
                        )}
                      </div>
                      {line && line.quantity > 0 && (
                        <label className="flex items-center gap-2 text-xs">
                          <input
                            type="checkbox"
                            checked={line.restock}
                            onChange={(e) => setLine(item.id, { restock: e.target.checked })}
                          />
                          Regresa al inventario (en buen estado). Sin marcar: se da de baja como merma.
                        </label>
                      )}
                    </li>
                  );
                })}
              </ul>
            </CardContent>
          </Card>

          {sale.returns.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Devoluciones anteriores</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-2 text-sm">
                {sale.returns.map((r) => (
                  <div key={r.id}>
                    <p>
                      {formatDateTime(r.createdAt)} · {formatCurrency(r.refundAmount)} {REFUND_DONE[r.refundMethod]}
                      {r.voucherCode && ` (${r.voucherCode})`}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {r.items.map((i) => `${i.quantity} × ${i.description}`).join(", ")} · {r.reason} · autorizó{" "}
                      {r.authorizedByName}
                    </p>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}

          {sale.status === "COMPLETADA" && (
            <Card>
              <CardContent className="flex flex-col gap-4 pt-4">
                <div className="flex justify-between text-base font-semibold">
                  <span>A regresar</span>
                  <span data-testid="monto-devolucion">{formatCurrency(preview?.total ?? 0)}</span>
                </div>
                <p className="-mt-3 text-xs text-muted-foreground">
                  Lo que se pagó por esas piezas, con el descuento de la venta repartido. La propina no se regresa.
                </p>
                <div className="flex flex-col gap-1">
                  <SegmentedControl
                    label="Cómo se regresa"
                    options={REFUND_OPTIONS}
                    value={refundMethod}
                    onChange={setRefundMethod}
                  />
                  <p className="text-xs text-muted-foreground">{REFUND_HINTS[refundMethod]}</p>
                </div>
                <div className="flex flex-col gap-1">
                  <Label htmlFor="return-reason">Motivo</Label>
                  <Input
                    id="return-reason"
                    value={reason}
                    maxLength={200}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="ej. talla equivocada, defecto de fábrica"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <Label htmlFor="return-pin">PIN de quien autoriza</Label>
                  <Input
                    id="return-pin"
                    type="password"
                    inputMode="numeric"
                    autoComplete="off"
                    value={pin}
                    onChange={(e) => setPin(e.target.value)}
                    placeholder="PIN de gerente o administrador"
                  />
                </div>
                {error && <Alert variant="error">{error}</Alert>}
                <Button onClick={handleConfirm} disabled={isPending || !hasSelection || !reason.trim() || !pin}>
                  {isPending ? "Registrando…" : `Registrar devolución de ${formatCurrency(preview?.total ?? 0)}`}
                </Button>
              </CardContent>
            </Card>
          )}
        </>
      )}
    </div>
  );
}

function initialLines(sale: SaleForReturn | null): Record<string, Line> {
  if (!sale) return {};
  // Por omisión: nada seleccionado; lo de reventa regresa al inventario y lo
  // preparado (bebidas, alimentos) se da de baja.
  return Object.fromEntries(sale.items.map((item) => [item.id, { quantity: 0, restock: item.resale }]));
}
