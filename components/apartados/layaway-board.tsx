"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useBusinessSettings } from "@/components/layout/business-settings-context";
import { primaryActionClass, secondaryActionClass, textActionClass } from "@/components/layout/module-classes";
import {
  BigAmount,
  Chip,
  EmptyState,
  Fact,
  Facts,
  ListCard,
  PanelLayout,
  ProductPhoto,
  SplitScreen,
  usePanelSelection,
} from "@/components/layout/module-screen";
import { Alert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/components/ui/toast";
import { cancelLayawayAction as cancelRaw } from "@/actions/layaways";
import { withActionErrors } from "@/lib/action-result";
import type { LayawayView } from "@/lib/layaways";
import { dueText } from "@/lib/layaways-shared";
import type { OrderChip } from "@/lib/order-board";
import { layawayReminderHref } from "@/lib/sale-whatsapp";
import { formatDayMonth, formatLongDate, formatShortDateTime } from "@/lib/time";
import { formatCurrency } from "@/lib/utils";
import { LayawayPaymentDialog } from "./layaway-payment-dialog";

const cancelLayaway = withActionErrors(cancelRaw);

const METHOD_LABELS: Record<string, string> = { EFECTIVO: "Efectivo", TARJETA: "Tarjeta", TRANSFERENCIA: "Transferencia", VALE: "Vale" };

function chipOf(l: LayawayView): OrderChip | null {
  if (l.status === "ENTREGADO") return { label: "Entregado", tone: "ok" };
  if (l.status === "CANCELADO") return { label: "Cancelado", tone: "plain" };
  if (l.remaining === 0) return { label: "Liquidado", tone: "ok" };
  if (l.daysLeft === null || !l.dueAt) return null;
  return {
    label: dueText(l.daysLeft) ?? `Vence el ${formatDayMonth(l.dueAt)}`,
    tone: l.daysLeft < 0 ? "alert" : l.daysLeft <= 3 ? "honey" : "plain",
  };
}

export function LayawayBoard({
  header,
  employeeId,
  layaways,
  photos,
  isActiveList,
  hasOpenShift,
  canCancel,
}: {
  header: React.ReactNode;
  employeeId: string;
  // Ya vienen por vencimiento: primero los vencidos (lib/layaways.ts).
  layaways: LayawayView[];
  photos: Record<string, string>;
  isActiveList: boolean;
  hasOpenShift: boolean;
  canCancel: boolean;
}) {
  const { selected, panelOpen, open, close } = usePanelSelection(layaways);
  return (
    <SplitScreen
      header={header}
      panelLabel="Apartado"
      panelOpen={panelOpen}
      onPanelClose={close}
      panel={
        selected && (
          <LayawayPanel
            key={selected.id}
            layaway={selected}
            photos={photos}
            employeeId={employeeId}
            hasOpenShift={hasOpenShift}
            canCancel={canCancel}
            onBack={close}
          />
        )
      }
    >
      {layaways.length === 0 ? (
        isActiveList ? (
          <EmptyState title="Sin apartados activos" text="Para hacer uno, agrega el producto en Vender y toca Apartar.">
            <Link href="/pos" className={buttonVariants({ className: "mt-2 h-14 rounded-2xl px-6 text-base" })}>
              Ir a vender
            </Link>
          </EmptyState>
        ) : (
          <EmptyState title="Todavía no hay apartados cerrados" />
        )
      ) : (
        <ul className="flex flex-col gap-3" data-testid="apartados">
          {layaways.map((l) => {
            const chip = chipOf(l);
            const others = l.items.length - 1;
            return (
              <li key={l.id} data-testid={`apartado-${l.folio}`}>
                <ListCard
                  selected={l.id === selected?.id}
                  onClick={() => open(l.id)}
                  photo={photos[l.items[0]?.productVariantId]}
                  title={l.customer.name}
                  detail={`${l.folio} · ${l.items[0]?.label ?? ""}${others > 0 ? ` y ${others} más` : ""}`}
                  amount={formatCurrency(l.status === "ACTIVO" ? l.remaining : l.total)}
                  amountNote={l.status === "ACTIVO" ? "por pagar" : "total"}
                >
                  {(l.status === "ACTIVO" || chip) && (
                    <span className="flex w-full flex-wrap items-center gap-x-3 gap-y-2">
                      {l.status === "ACTIVO" && (
                        <span aria-hidden="true" className="h-2 min-w-24 flex-1 overflow-hidden rounded-full bg-muted">
                          <span
                            className="block h-full rounded-full bg-nav-active"
                            style={{ width: `${l.total > 0 ? Math.round((l.paid / l.total) * 100) : 0}%` }}
                          />
                        </span>
                      )}
                      {chip && <Chip tone={chip.tone}>{chip.label}</Chip>}
                    </span>
                  )}
                </ListCard>
              </li>
            );
          })}
        </ul>
      )}
    </SplitScreen>
  );
}

function LayawayPanel({
  layaway: l,
  photos,
  employeeId,
  hasOpenShift,
  canCancel,
  onBack,
}: {
  layaway: LayawayView;
  photos: Record<string, string>;
  employeeId: string;
  hasOpenShift: boolean;
  canCancel: boolean;
  onBack: () => void;
}) {
  const router = useRouter();
  const notify = useToast();
  const { publicSiteName } = useBusinessSettings();
  const [payOpen, setPayOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const active = l.status === "ACTIVO";
  const overdue = active && l.daysLeft !== null && l.daysLeft < 0;
  const whatsAppHref = active
    ? layawayReminderHref({
        phone: l.customer.phone,
        name: l.customer.name,
        businessName: publicSiteName,
        folio: l.folio,
        items: l.items.map((i) => ({ name: i.label, quantity: i.quantity })),
        remaining: l.remaining,
        dueAt: l.dueAt,
      })
    : null;
  const deliverHref = `/pos?pedido=${l.id}`;

  function handleCancel() {
    setError(null);
    startTransition(async () => {
      try {
        const r = await cancelLayaway({ employeeId, orderId: l.id, reason });
        notify(
          r.voucherCode
            ? `Apartado cancelado. ${formatCurrency(r.credit)} quedan como saldo a favor en el vale ${r.voucherCode}.`
            : "Apartado cancelado."
        );
        setCancelOpen(false);
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo cancelar.");
      }
    });
  }

  const actions = !active ? null : l.remaining > 0 ? (
    <>
      {!hasOpenShift && (
        <p className="text-base">
          Para recibir abonos,{" "}
          <Link href="/caja" className="underline underline-offset-4">
            abre un turno en Caja
          </Link>
          .
        </p>
      )}
      <Link href={deliverHref} className={buttonVariants({ variant: "outline", className: secondaryActionClass })}>
        Liquidar y entregar
      </Link>
      <Button className={primaryActionClass} onClick={() => setPayOpen(true)} disabled={!hasOpenShift}>
        Abonar
      </Button>
    </>
  ) : (
    <Link href={deliverHref} className={buttonVariants({ className: primaryActionClass })}>
      Entregar
    </Link>
  );

  return (
    <PanelLayout title={l.customer.name} folio={l.folio} onBack={onBack} actions={actions}>
      {overdue && (
        <p className="rounded-2xl bg-destructive/10 px-4 py-3 text-base">
          Venció el {formatDayMonth(l.dueAt!)}. Llámale{canCancel ? " o cancélalo" : ""}.
        </p>
      )}
      {active ? (
        <BigAmount
          testId="resta"
          label={l.remaining > 0 ? "Le queda por pagar" : "Liquidado"}
          value={formatCurrency(l.remaining)}
          note={`Lleva ${formatCurrency(l.paid)} de ${formatCurrency(l.total)}`}
          tone={l.remaining > 0 ? "honey" : "ok"}
        />
      ) : (
        <BigAmount label={l.status === "ENTREGADO" ? "Entregado" : "Cancelado"} value={formatCurrency(l.total)} tone="plain" />
      )}
      {l.status === "CANCELADO" && l.credit > 0 && l.voucherCode && (
        <p className="rounded-2xl bg-warning-muted px-4 py-3 text-base">
          Saldo a favor de {formatCurrency(l.credit)} en el vale <span className="font-mono">{l.voucherCode}</span>.
        </p>
      )}

      <Facts>
        {active && l.dueAt && <Fact label={overdue ? "Venció" : "Vence"}>{formatLongDate(l.dueAt)}</Fact>}
        {l.customer.phone && <Fact label="WhatsApp">{l.customer.phone}</Fact>}
        <Fact label="Apartó">
          {formatShortDateTime(l.createdAt)}
          {l.createdBy && ` · ${l.createdBy}`}
        </Fact>
        {l.cancelReason && <Fact label="Motivo">{l.cancelReason}</Fact>}
      </Facts>

      <ul aria-label="Artículos" className="flex flex-col divide-y divide-border border-y border-border">
        {l.items.map((i, k) => (
          <li key={k} className="flex items-center gap-3 py-2.5 text-base">
            <ProductPhoto url={photos[i.productVariantId]} />
            <span className="min-w-0 flex-1 break-words font-medium">
              {i.quantity} × {i.label}
            </span>
            <span className="tabular-nums">{formatCurrency(i.unitPrice * i.quantity)}</span>
          </li>
        ))}
      </ul>

      <section aria-labelledby="abonos">
        <h3 id="abonos" className="text-base font-semibold">
          Abonos
        </h3>
        <ul className="divide-y divide-border">
          {l.payments.map((p) => (
            <li key={p.id} className="flex justify-between gap-3 py-2 text-base">
              <span className="min-w-0 break-words">
                {METHOD_LABELS[p.method]}
                {p.note && ` · ${p.note}`}
                <span className="block text-sm text-muted-foreground">
                  {formatShortDateTime(p.createdAt)} · {p.employee}
                </span>
              </span>
              <span className="tabular-nums">{formatCurrency(p.amount)}</span>
            </li>
          ))}
        </ul>
      </section>

      {active && (whatsAppHref || canCancel) && (
        <div className="flex flex-wrap gap-x-5">
          {whatsAppHref && (
            <a href={whatsAppHref} target="_blank" rel="noopener noreferrer" className={textActionClass}>
              Escribirle por WhatsApp
            </a>
          )}
          {canCancel && (
            <button type="button" className={textActionClass} onClick={() => setCancelOpen(true)}>
              Cancelar apartado
            </button>
          )}
        </div>
      )}

      <LayawayPaymentDialog layaway={l} employeeId={employeeId} open={payOpen} onOpenChange={setPayOpen} />

      <Dialog open={cancelOpen} onOpenChange={setCancelOpen} title={`Cancelar ${l.folio}`}>
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            handleCancel();
          }}
        >
          <p className="text-base">
            Las piezas vuelven a la venta. Lo abonado ({formatCurrency(l.paid)}) queda como saldo a favor en un vale.
          </p>
          <div className="flex flex-col gap-1">
            <Label htmlFor={`cancelar-${l.id}`}>Motivo</Label>
            <Input
              id={`cancelar-${l.id}`}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="h-12 rounded-2xl text-base"
              maxLength={200}
              required
            />
          </div>
          {error && <Alert variant="error">{error}</Alert>}
          <Button type="submit" variant="destructive" className="h-12 rounded-2xl text-base" disabled={isPending || !reason.trim()}>
            {isPending ? "Cancelando…" : "Cancelar apartado"}
          </Button>
        </form>
      </Dialog>
    </PanelLayout>
  );
}
