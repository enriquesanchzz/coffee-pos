"use client";

import { useEffect, useState } from "react";
import { saleFolio } from "@/lib/folio";
import Link from "next/link";
import { Check } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { formatCurrency } from "@/lib/utils";
import { formatLongDate } from "@/lib/time";
import { PAYMENT_METHOD_LABELS } from "@/lib/settings-shared";
import type { PaymentMethod, SaleOrderType } from "@prisma/client";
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

// Confirmación de "Apartar" (layaway-panel.tsx).
export type LayawayReceipt = {
  id: string;
  folio: string;
  customer: { name: string };
  total: number;
  paid: number;
  remaining: number;
  dueAt: string;
  whatsAppHref: string | null;
};

function tabConfirmationLabel(tc: TabConfirmation): string {
  if (tc.orderType === "CONSUMO_LOCAL") return `Mesa ${tc.tableNumber}`;
  const kind = tc.orderType === "DOMICILIO" ? "A domicilio" : "Para llevar";
  return tc.tableNumber ? `${kind} — ${tc.tableNumber}` : kind;
}

// Resultado de una venta cobrada o de una cuenta dejada en espera: ocupa todo
// el POS (catálogo y cuenta; la rejilla de pos-workspace.tsx lo posiciona).
// Esc, Enter o "Nueva venta" lo cierran; escanear un producto también.
export function ReceiptPanel({
  employeeId,
  saleReceipt,
  tabConfirmation,
  layawayReceipt,
  stillInCart,
  onClose,
}: {
  employeeId: string;
  saleReceipt: SaleReceipt | null;
  tabConfirmation: TabConfirmation | null;
  layawayReceipt: LayawayReceipt | null;
  // Lo que quedó en la cuenta después de apartar ("cafetería · $27").
  stillInCart: string | null;
  onClose: () => void;
}) {
  const open = saleReceipt !== null || tabConfirmation !== null || layawayReceipt !== null;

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
  const title = saleReceipt
    ? "Venta registrada"
    : layawayReceipt
      ? "Apartado registrado"
      : tabConfirmation?.isNewTab
        ? "Pedido dejado en espera"
        : "Cuenta actualizada";
  const ticketHref = saleReceipt
    ? `/pos/ticket/${saleReceipt.saleId}`
    : layawayReceipt
      ? `/apartados/ticket/${layawayReceipt.id}`
      : null;
  const whatsAppHref = (saleReceipt ?? layawayReceipt)?.whatsAppHref;

  // Efectivo: lo que hay que hacer ahora es entregar el cambio. En lo demás
  // el dato grande es el total.
  const cashChange = saleReceipt && !saleReceipt.split ? saleReceipt.change : null;
  const bigLabel = cashChange === null ? null : cashChange > 0 ? "Entrega de cambio" : "Pago exacto";
  const paidWith = saleReceipt?.payments.length === 1 ? saleReceipt.payments[0].method : null;
  const secondary = buttonVariants({
    variant: "outline",
    className: "min-h-14 whitespace-normal rounded-2xl border-primary bg-card px-3 text-center text-base font-semibold",
  });

  return (
    <section
      aria-labelledby="receipt-title"
      data-receipt
      className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-background p-4 md:absolute md:inset-0 md:z-10 md:p-8"
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose();
      }}
    >
      <div className="m-auto flex w-full max-w-[35rem] flex-col gap-6">
        <h2 id="receipt-title" className="flex items-center justify-center gap-3 text-3xl font-semibold" role="status">
          <span className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
            <Check className="h-6 w-6" aria-hidden="true" />
          </span>
          {title}
        </h2>
        {saleReceipt ? (
          <>
            <div className="flex flex-col items-center gap-1 rounded-3xl bg-warning-muted p-6 text-center md:p-8">
              <p className="flex w-full items-center justify-between gap-3 border-b border-border pb-4 text-left">
                <span className="text-xl font-medium">Total cobrado</span>
                <span className="text-4xl font-bold tabular-nums" data-testid="total-cobrado">
                  {formatCurrency(saleReceipt.total)}
                </span>
              </p>
              <p className="mt-4 text-xl font-medium">{bigLabel ?? (paidWith ? PAID_PHRASE[paidWith] : "Pago dividido")}</p>
              <p className="max-w-full break-words text-6xl font-bold tabular-nums tracking-tight sm:text-7xl" data-testid="numero-grande">
                {cashChange === null
                  ? formatCurrency(saleReceipt.total)
                  : cashChange > 0
                    ? formatCurrency(cashChange)
                    : "Sin cambio"}
              </p>
              {cashChange !== null && (
                <p className="text-base text-muted-foreground">
                  Pagó con {formatCurrency(saleReceipt.cashReceived ?? 0)} en efectivo
                </p>
              )}
              {saleReceipt.split && saleReceipt.change !== null && (
                <p className="text-lg font-semibold">Entrega de cambio {formatCurrency(saleReceipt.change)}</p>
              )}
              {saleReceipt.pointsUsed > 0 && (
                <p className="text-base font-semibold" data-testid="puntos-usados">
                  Usó {saleReceipt.pointsUsed.toLocaleString("es-MX")} {saleReceipt.pointsUsed === 1 ? "punto" : "puntos"}
                </p>
              )}
              <p className="mt-2 text-base text-muted-foreground">
                <span data-testid="folio-venta">
                  Folio <span className="font-mono font-semibold">{saleFolio(saleReceipt.saleId)}</span>
                </span>
                {saleReceipt.taxIncluded > 0 && <> · Incluye IVA {formatCurrency(saleReceipt.taxIncluded)}</>}
              </p>
            </div>
            {saleReceipt.payments.length > 1 && (
              // Pago dividido (D8) o con vale — un renglón por método.
              <div className="flex flex-col gap-1 rounded-2xl border border-border bg-card p-4 text-base">
                <p className="font-semibold">Pagado con</p>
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
            {loyalty && (
              <div className="rounded-2xl border border-border bg-card p-4">
                <LoyaltySummaryBlock summary={loyalty} compact />
              </div>
            )}
          </>
        ) : layawayReceipt ? (
          <div className="flex flex-col items-center gap-1 rounded-3xl bg-warning-muted p-6 text-center md:p-8">
            <p className="flex w-full items-center justify-between gap-3 border-b border-border pb-4 text-left">
              <span className="text-xl font-medium">Anticipo cobrado</span>
              <span className="text-4xl font-bold tabular-nums" data-testid="anticipo-cobrado">
                {formatCurrency(layawayReceipt.paid)}
              </span>
            </p>
            <p className="mt-4 text-xl font-medium">Saldo pendiente</p>
            <p className="max-w-full break-words text-6xl font-bold tabular-nums tracking-tight sm:text-7xl" data-testid="numero-grande">
              {formatCurrency(layawayReceipt.remaining)}
            </p>
            <p className="mt-2 max-w-full break-words text-base">
              {layawayReceipt.customer.name} · Total del apartado {formatCurrency(layawayReceipt.total)}
            </p>
            <p className="text-base">Recoger a más tardar el {formatLongDate(layawayReceipt.dueAt)}</p>
            <p className="text-base text-muted-foreground" data-testid="folio-apartado">
              Folio <span className="font-mono font-semibold">{layawayReceipt.folio}</span>
            </p>
          </div>
        ) : tabConfirmation ? (
          <div className="flex flex-col items-center gap-1 rounded-3xl bg-warning-muted p-6 text-center text-lg md:p-8">
            <p className="max-w-full break-words text-3xl font-bold">{tabConfirmationLabel(tabConfirmation)}</p>
            <p>
              {tabConfirmation.itemCount} producto{tabConfirmation.itemCount === 1 ? "" : "s"} registrado
              {tabConfirmation.itemCount === 1 ? "" : "s"} · <span className="tabular-nums">{formatCurrency(tabConfirmation.total)}</span>
            </p>
            <p className="text-base text-muted-foreground">
              {tabConfirmation.isNewTab
                ? "Queda abierta para seguir agregando o cobrarla después."
                : "Se agregó a lo que ya tenía registrado."}
            </p>
          </div>
        ) : null}

        <div className="grid gap-3 sm:auto-cols-fr sm:grid-flow-col">
          {ticketHref && (
            <Link href={ticketHref} target="_blank" className={secondary}>
              Imprimir ticket
            </Link>
          )}
          {whatsAppHref && (
            <a href={whatsAppHref} target="_blank" rel="noopener noreferrer" className={secondary}>
              Enviar por WhatsApp
            </a>
          )}
        </div>
        <Button className="min-h-16 w-full rounded-2xl text-xl font-semibold" onClick={onClose} autoFocus>
          {layawayReceipt && stillInCart
            ? `Seguir con ${stillInCart}`
            : saleReceipt || layawayReceipt
              ? "Nueva venta"
              : "Listo"}
        </Button>
      </div>
    </section>
  );
}

const PAID_PHRASE: Record<PaymentMethod, string> = {
  EFECTIVO: "Total cobrado en efectivo",
  TARJETA: "Total cobrado con tarjeta",
  TRANSFERENCIA: "Total cobrado por transferencia",
  VALE: "Total cobrado con vale",
};
