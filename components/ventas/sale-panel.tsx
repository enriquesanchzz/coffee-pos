import Link from "next/link";
import type { PaymentMethod } from "@prisma/client";
import { DEFAULT_BRANCH_ID } from "@/lib/constants";
import { prisma } from "@/lib/prisma";
import { getSaleReceiptDetail } from "@/lib/receipt";
import { getSaleForReturn } from "@/lib/returns";
import { getSaleCorrectionView } from "@/lib/sale-corrections";
import { methodsLabel, orderTypeLabel } from "@/lib/sale-labels";
import { getSaleAdminExtras, saleFolio } from "@/lib/sales";
import { PAYMENT_METHOD_LABELS } from "@/lib/settings-shared";
import { formatDateTime, formatShortDateTime } from "@/lib/time";
import { formatCurrency } from "@/lib/utils";
import { primaryActionClass, secondaryActionClass } from "@/components/layout/module-classes";
import { BigAmount, Fact, Facts } from "@/components/layout/module-screen";
import { PanelSection } from "@/components/layout/panel-section";
import { RoutedPanel } from "@/components/layout/routed-split";
import { buttonVariants } from "@/components/ui/button";
import { SaleCorrections } from "./sale-corrections";
import { VoidSaleButton } from "./void-sale-button";

const REFUND_LABELS: Record<PaymentMethod, string> = {
  EFECTIVO: "en efectivo",
  TARJETA: "a tarjeta",
  TRANSFERENCIA: "por transferencia",
  VALE: "en vale",
};

export async function SalePanel({ saleId, employeeId }: { saleId: string; employeeId: string }) {
  const [sale, extras, voids, returnInfo, corrections] = await Promise.all([
    getSaleReceiptDetail(saleId),
    getSaleAdminExtras(saleId),
    // Productos quitados/reducidos de la cuenta antes de cobrar (ver
    // SaleItemVoid y authorizeTabCorrection en actions/pos.ts).
    prisma.saleItemVoid.findMany({
      where: { saleId },
      orderBy: { createdAt: "asc" },
      include: { employee: { select: { name: true } }, authorizedBy: { select: { name: true } } },
    }),
    getSaleForReturn(prisma, saleId),
    getSaleCorrectionView(saleId),
  ]);
  const returns = returnInfo?.returns ?? [];
  const type = orderTypeLabel(sale);
  const open = sale.status === "ABIERTA";
  const canVoid = extras.shiftOpen && returns.length === 0;
  const method = methodsLabel(sale.payments.map((p) => p.method));

  return (
    <RoutedPanel
      title={sale.customerName ?? type}
      folio={`Folio ${saleFolio(sale.id)}`}
      actions={
        <>
          {sale.status === "COMPLETADA" && (
            <Link href={`/caja/devolucion?venta=${sale.id}`} className={buttonVariants({ variant: "outline", className: secondaryActionClass })}>
              Devolución o cambio
            </Link>
          )}
          <Link href={open ? `/pos/cuenta/${sale.id}` : `/pos/ticket/${sale.id}`} target="_blank" className={buttonVariants({ className: primaryActionClass })}>
            {open ? "Imprimir pre-cuenta" : "Imprimir ticket"}
          </Link>
        </>
      }
    >
      <BigAmount
        tone={sale.status === "CANCELADA" ? "alert" : "honey"}
        label={sale.status === "CANCELADA" ? "Venta cancelada" : open ? "En espera" : "Total cobrado"}
        value={formatCurrency(sale.total)}
        note={[formatShortDateTime(sale.createdAt), method].filter(Boolean).join(" · ")}
      />

      {sale.status === "CANCELADA" && (
        <Facts>
          <Fact label="Cuándo">{extras.cancelledAt ? formatDateTime(extras.cancelledAt) : "—"}</Fact>
          {extras.cancelledByName && <Fact label="Autorizó">{extras.cancelledByName}</Fact>}
          {extras.cancelReason && <Fact label="Motivo">{extras.cancelReason}</Fact>}
        </Facts>
      )}

      <PanelSection title="Productos">
        <ul className="flex flex-col gap-2 text-base">
          {sale.items.map((item) => (
            <li key={item.id} className="flex justify-between gap-4">
              <div className="min-w-0 break-words">
                <p>
                  {item.quantity} × {item.comboName ? `${item.comboName}: ` : ""}
                  {item.productName}
                  {item.variantName && ` (${item.variantName})`}
                </p>
                {(item.modifierNames.length > 0 || item.extraNames.length > 0) && (
                  <p className="text-sm text-muted-foreground">{[...item.modifierNames, ...item.extraNames].join(", ")}</p>
                )}
                {item.notes && <p className="text-sm text-muted-foreground">{item.notes}</p>}
              </div>
              <span className="flex-shrink-0 tabular-nums">{formatCurrency(item.lineTotal)}</span>
            </li>
          ))}
        </ul>
        <dl className="flex flex-col gap-1 border-t border-border pt-3 text-base">
          {sale.discountTotal > 0 && (
            <>
              <Row label="Subtotal" value={formatCurrency(extras.subtotal)} />
              <Row
                label={
                  extras.discountCode
                    ? `Descuento (código ${extras.discountCode})`
                    : extras.manualDiscountReason
                      ? `Descuento manual: ${extras.manualDiscountReason}${extras.manualDiscountAuthorizedBy ? `, autorizó ${extras.manualDiscountAuthorizedBy}` : ""}`
                      : "Descuento"
                }
                value={`− ${formatCurrency(sale.discountTotal)}`}
              />
            </>
          )}
          <Row label="Total" value={formatCurrency(sale.total)} strong />
          {sale.taxAmount > 0 && <Row label="Incluye IVA" value={formatCurrency(sale.taxAmount)} />}
          {sale.tipAmount > 0 && <Row label="Propina" value={formatCurrency(sale.tipAmount)} />}
        </dl>
      </PanelSection>

      {voids.length > 0 && (
        <PanelSection title="Quitado de la cuenta antes de cobrar">
          <ul className="flex flex-col gap-2 text-base">
            {voids.map((v) => (
              <li key={v.id} className="flex justify-between gap-4">
                <div className="min-w-0 break-words">
                  <p>
                    {v.quantity} × {v.description}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {formatDateTime(v.createdAt)} · {v.employee.name}
                    {v.authorizedBy
                      ? v.authorizedById === v.employeeId
                        ? " (gerente o administrador)"
                        : ` · autorizó ${v.authorizedBy.name}`
                      : " · corrección inmediata"}
                  </p>
                </div>
                <span className="flex-shrink-0 tabular-nums">− {formatCurrency(v.amount.toNumber())}</span>
              </li>
            ))}
          </ul>
        </PanelSection>
      )}

      {returns.length > 0 && (
        <PanelSection title="Devoluciones" testId="devoluciones-venta">
          {returns.map((r) => (
            <div key={r.id} className="flex justify-between gap-4 text-base">
              <div className="min-w-0 break-words">
                <p>{r.items.map((i) => `${i.quantity} × ${i.description}${i.restock ? "" : " (merma)"}`).join(", ")}</p>
                <p className="text-sm text-muted-foreground">
                  {formatDateTime(r.createdAt)} · {r.employeeName} · autorizó {r.authorizedByName} · {r.reason}
                  {r.voucherCode && ` · vale ${r.voucherCode}`}
                </p>
              </div>
              <span className="flex-shrink-0 text-right tabular-nums">
                − {formatCurrency(r.refundAmount)}
                <span className="block text-sm text-muted-foreground">{REFUND_LABELS[r.refundMethod]}</span>
              </span>
            </div>
          ))}
        </PanelSection>
      )}

      {extras.payments.length > 0 && (
        <PanelSection title="Pago">
          {extras.payments.map((p, i) => (
            <div key={i} className="flex justify-between gap-4 text-base">
              <span className="min-w-0 break-words">
                {PAYMENT_METHOD_LABELS[p.method]}
                {p.note && <span className="text-muted-foreground"> · {p.note}</span>}
              </span>
              <span className="flex-shrink-0 text-right tabular-nums">
                {formatCurrency(p.amount)}
                {p.tipAmount > 0 && <span className="block text-sm text-muted-foreground">incluye {formatCurrency(p.tipAmount)} de propina</span>}
              </span>
            </div>
          ))}
        </PanelSection>
      )}

      <PanelSection title="Datos">
        <Facts>
          <Fact label="Atendió">{sale.employeeName}</Fact>
          <Fact label="Tipo">{type}</Fact>
          {corrections?.customer && (
            <Fact label="Cliente">
              <Link href={`/clientes/${corrections.customer.id}`} className="underline underline-offset-4">
                {corrections.customer.name}
              </Link>
            </Fact>
          )}
        </Facts>
      </PanelSection>

      <div className="flex flex-col">
        {/* Corregir forma de pago o cliente sin anular (lib/sale-corrections-shared.ts). */}
        {corrections && sale.status === "COMPLETADA" && <SaleCorrections saleId={sale.id} employeeId={employeeId} view={corrections} />}
        {canVoid && sale.status !== "CANCELADA" && (
          <div>
            <VoidSaleButton
              sale={{
                id: sale.id,
                status: sale.status,
                createdAt: sale.createdAt.toISOString(),
                orderType: sale.orderType,
                tableNumber: sale.tableNumber,
                total: sale.total,
                tipAmount: sale.tipAmount,
                employeeName: sale.employeeName,
                paymentMethods: sale.payments.map((p) => p.method),
              }}
              branchId={DEFAULT_BRANCH_ID}
              shiftId={extras.shiftId}
              employeeId={employeeId}
            />
          </div>
        )}
        {!extras.shiftOpen && sale.status === "COMPLETADA" && (
          <p className="text-sm text-muted-foreground">El turno ya se cerró: esta venta no se puede anular. Usa “Devolución o cambio”.</p>
        )}
      </div>
    </RoutedPanel>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={strong ? "flex justify-between gap-4 font-semibold" : "flex justify-between gap-4"}>
      <dt className="min-w-0 break-words">{label}</dt>
      <dd className="flex-shrink-0 tabular-nums">{value}</dd>
    </div>
  );
}
