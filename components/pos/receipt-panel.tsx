"use client";

import { useEffect, useState } from "react";
import { saleFolio } from "@/lib/folio";
import Link from "next/link";
import { CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn, formatCurrency } from "@/lib/utils";
import { PAYMENT_METHOD_LABELS } from "@/lib/settings-shared";
import type { SaleOrderType } from "@prisma/client";
import type { SaleReceipt } from "./checkout-form";
import type { SaleLoyaltySummary } from "@/lib/loyalty-points";
import { fetchSaleLoyalty as fetchSaleLoyaltyAction } from "@/actions/pos";
import { withActionErrors } from "@/lib/action-result";
import { LoyaltySummaryBlock } from "@/components/receipts/loyalty-summary-block";

const fetchSaleLoyalty = withActionErrors(fetchSaleLoyaltyAction);

// Confirmación de "Dejar en espera" / "Agregar a la cuenta" — mismo
// patrón de popup que SaleReceipt, para que esa acción también avise algo
// (antes no dejaba ningún mensaje, el cajero no sabía si de verdad se
// guardó). Cubre cualquier tipo de orden (D7, "mistake recovery") — antes
// solo existía para Mesa.
export type TabConfirmation = {
  tableNumber: string;
  orderType: SaleOrderType;
  itemCount: number;
  total: number;
  isNewTab: boolean;
};

function tabConfirmationLabel(tc: TabConfirmation): string {
  if (tc.orderType === "CONSUMO_LOCAL") return `Mesa ${tc.tableNumber}`;
  const kind = tc.orderType === "DOMICILIO" ? "A domicilio" : "Para llevar";
  return tc.tableNumber ? `${kind} — ${tc.tableNumber}` : kind;
}

// Resultado de una venta cobrada o de una cuenta dejada en espera: tercera
// vista de la columna de la cuenta (armar → cobrar → resultado), en el mismo
// lugar del cobro y con su encabezado del color de acento, en vez de un
// popup encima. Esc, Enter o "Nueva venta" la cierran.
export function ReceiptPanel({
  employeeId,
  saleReceipt,
  tabConfirmation,
  onClose,
}: {
  employeeId: string;
  saleReceipt: SaleReceipt | null;
  tabConfirmation: TabConfirmation | null;
  onClose: () => void;
}) {
  const open = saleReceipt !== null || tabConfirmation !== null;

  // Puntos que ganó el cliente con esta venta (si la venta tiene cliente),
  // para decírselo en el momento, además de en el ticket impreso.
  const saleId = saleReceipt?.saleId ?? null;
  const [loyalty, setLoyalty] = useState<SaleLoyaltySummary | null>(null);
  useEffect(() => {
    setLoyalty(null);
    if (!saleId) return;
    let cancelled = false;
    fetchSaleLoyalty({ employeeId, saleId })
      .then((summary) => {
        if (!cancelled) setLoyalty(summary);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [saleId, employeeId]);

  if (!open) return null;
  const title = saleReceipt ? "Venta registrada" : tabConfirmation?.isNewTab ? "Pedido dejado en espera" : "Cuenta actualizada";

  return (
    <section
      aria-labelledby="receipt-title"
      data-receipt
      className="flex h-full flex-col overflow-y-auto border-t border-border bg-primary/[0.07] md:border-l md:border-t-0 dark:bg-primary/[0.12]"
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose();
      }}
    >
      <div className="flex items-center gap-3 bg-primary px-4 py-4 text-primary-foreground">
        <CheckCircle2 className="h-8 w-8 flex-shrink-0" aria-hidden="true" />
        <div className="min-w-0">
          <h2 id="receipt-title" className="text-lg font-semibold" role="status">
            {title}
          </h2>
          {saleReceipt ? (
            <>
              <p className="text-3xl font-bold tabular-nums">{formatCurrency(saleReceipt.total)}</p>
              <p className="text-sm text-primary-foreground/80" data-testid="folio-venta">
                Folio <span className="font-mono font-semibold">{saleFolio(saleReceipt.saleId)}</span>
              </p>
            </>
          ) : tabConfirmation ? (
            <p className="truncate text-base font-semibold">{tabConfirmationLabel(tabConfirmation)}</p>
          ) : null}
          {saleReceipt && saleReceipt.taxIncluded > 0 && (
            <p className="text-sm text-primary-foreground/80">Incluye IVA {formatCurrency(saleReceipt.taxIncluded)}</p>
          )}
        </div>
      </div>

      <div className="flex flex-1 flex-col gap-4 p-4 text-sm">
        {saleReceipt ? (
          <>
            {saleReceipt.change !== null && (
              <div className="rounded-md border border-border bg-background p-4">
                <p className="text-muted-foreground">Efectivo recibido {formatCurrency(saleReceipt.cashReceived ?? 0)}</p>
                <p className="mt-1 text-muted-foreground">Cambio a entregar</p>
                <p className="text-4xl font-bold tabular-nums">{formatCurrency(saleReceipt.change)}</p>
              </div>
            )}
            {saleReceipt.payments.length > 1 && (
              // Pago dividido (D8) — un renglón por método.
              <div className="flex flex-col gap-1 rounded-md border border-border bg-background p-4">
                <p className="text-sm font-semibold">Pagado con</p>
                {saleReceipt.payments.map((p, i) => (
                  <p key={i} className="flex justify-between gap-4">
                    <span>
                      {PAYMENT_METHOD_LABELS[p.method]}
                      {p.tipAmount ? <span className="text-muted-foreground"> · propina {formatCurrency(p.tipAmount)}</span> : null}
                    </span>
                    <span className="font-medium tabular-nums">{formatCurrency(p.amount)}</span>
                  </p>
                ))}
              </div>
            )}
            {saleReceipt.change === null && saleReceipt.payments.length === 1 && (
              <p className="text-base text-muted-foreground">
                Pagado con {saleReceipt.payments[0]?.method === "TARJETA" ? "tarjeta" : "transferencia"}.
              </p>
            )}
            {loyalty && (
              <div className="rounded-md border border-border bg-background p-3">
                <LoyaltySummaryBlock summary={loyalty} compact />
              </div>
            )}
          </>
        ) : tabConfirmation ? (
          <div className="flex flex-col gap-1 rounded-md border border-border bg-background p-4 text-base">
            <p>
              {tabConfirmation.itemCount} producto{tabConfirmation.itemCount === 1 ? "" : "s"} registrado
              {tabConfirmation.itemCount === 1 ? "" : "s"} · <span className="tabular-nums">{formatCurrency(tabConfirmation.total)}</span>
            </p>
            <p className="text-muted-foreground">
              {tabConfirmation.isNewTab
                ? "Queda abierta para seguir agregando o cobrarla después."
                : "Se agregó a lo que ya tenía registrado."}
            </p>
          </div>
        ) : null}
      </div>

      <div className="sticky bottom-0 flex gap-2 border-t border-border bg-background p-4">
        {saleReceipt && (
          <Link
            href={`/pos/ticket/${saleReceipt.saleId}`}
            target="_blank"
            className="flex h-12 flex-1 items-center justify-center rounded-md border border-border text-base font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
          >
            Imprimir ticket
          </Link>
        )}
        <Button size="lg" className={cn("flex-1")} onClick={onClose} autoFocus>
          {saleReceipt ? "Nueva venta" : "Listo"}
        </Button>
      </div>
    </section>
  );
}
