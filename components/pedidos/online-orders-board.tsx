"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { OnlineOrderView } from "@/lib/online-store";
import { alertTextClass, primaryActionClass, secondaryActionClass, textActionClass } from "@/components/layout/module-classes";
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
import { Button, buttonVariants } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert } from "@/components/ui/alert";
import { SegmentedButton } from "@/components/ui/segmented-control";
import { useToast } from "@/components/ui/toast";
import { withActionErrors } from "@/lib/action-result";
import { isOrderFailed, isOrderLate, isOrderOpen, orderChips, sortOpenOrders } from "@/lib/order-board";
import { cn, formatCurrency, pluralize, publicOrigin, toWhatsAppNumber } from "@/lib/utils";
import { formatShortDateTime, formatTime } from "@/lib/time";
import { WHATSAPP_STATUS_LABELS, WHATSAPP_TEMPLATES } from "@/lib/whatsapp-templates";
import {
  cancelOnlineOrder as cancelOnlineOrderAction,
  markOnlineOrderDeliveryFailed as markOnlineOrderDeliveryFailedAction,
  markOnlineOrderReady as markOnlineOrderReadyAction,
  refundOnlineOrder as refundOnlineOrderAction,
  rescheduleOnlineOrderDelivery as rescheduleOnlineOrderDeliveryAction,
} from "@/actions/online-orders";
import { FAIL_REASONS, FAIL_REASON_MAX, formatDeliveryDate, formatTimeSlot } from "@/lib/delivery-schedule-shared";
import { zoneLabel } from "@/lib/delivery-zones-shared";

const markOnlineOrderReady = withActionErrors(markOnlineOrderReadyAction);
const cancelOnlineOrder = withActionErrors(cancelOnlineOrderAction);
const refundOnlineOrder = withActionErrors(refundOnlineOrderAction);
const markOnlineOrderDeliveryFailed = withActionErrors(markOnlineOrderDeliveryFailedAction);
const rescheduleOnlineOrderDelivery = withActionErrors(rescheduleOnlineOrderDeliveryAction);

export const ORDER_STATUS: Record<OnlineOrderView["status"], { label: string; variant: "default" | "success" | "outline" | "destructive" | "warning" }> = {
  POR_PAGAR: { label: "Esperando pago", variant: "outline" },
  NUEVO: { label: "Nuevo", variant: "warning" },
  LISTO: { label: "Listo", variant: "success" },
  ENTREGADO: { label: "Entregado", variant: "outline" },
  CANCELADO: { label: "Cancelado", variant: "destructive" },
};

// Lista a la izquierda y el pedido abierto a la derecha. Los pedidos nuevos
// aparecen solos: OnlineOrdersProvider (shell) refresca esta página cuando
// cambia el contador; el abierto se recuerda por id para no perderlo.
export function OnlineOrdersBoard({
  header,
  employeeId,
  orders: unsorted,
  isOpenList,
  locations = {},
  photos = {},
  emptyTitle,
  emptyText,
  storeName,
  storeAddress,
  isAdmin,
  today,
}: {
  header: React.ReactNode;
  employeeId: string;
  orders: OnlineOrderView[];
  // "Por atender": se ordena por lo que urge.
  isOpenList: boolean;
  // Ubicación en almacén por variante (lib/pet-stock.ts), para surtir.
  locations?: Record<string, string>;
  photos?: Record<string, string>;
  emptyTitle: string;
  emptyText?: string;
  storeName: string;
  storeAddress: string | null;
  isAdmin: boolean;
  // Hoy en la zona del negocio ("YYYY-MM-DD"), para fechas de entrega.
  today: string;
}) {
  const orders = useMemo(() => (isOpenList ? sortOpenOrders(unsorted, today) : unsorted), [unsorted, isOpenList, today]);
  const { selected, panelOpen, open, close } = usePanelSelection(orders);

  return (
    <SplitScreen
      header={header}
      panelLabel="Pedido"
      panelOpen={panelOpen}
      onPanelClose={close}
      panel={
        selected && (
          <OrderPanel
            key={selected.id}
            order={selected}
            locations={locations}
            photos={photos}
            employeeId={employeeId}
            storeName={storeName}
            storeAddress={storeAddress}
            isAdmin={isAdmin}
            today={today}
            onBack={close}
          />
        )
      }
    >
      {orders.length === 0 ? (
        <EmptyState title={emptyTitle} text={emptyText} />
      ) : (
        <ul className="flex flex-col gap-3" data-testid="pedidos">
          {orders.map((order) => {
            const pieces = order.items.reduce((n, i) => n + i.quantity, 0);
            const place = order.fulfillment === "RECOGER" ? "Recoge en tienda" : (order.deliveryZoneName ?? "Envío");
            const refund = refundLabelOf(order);
            return (
              <li key={order.id}>
                <ListCard
                  selected={order.id === selected?.id}
                  onClick={() => open(order.id)}
                  photo={photos[order.items[0]?.productVariantId]}
                  title={order.name}
                  detail={`${order.folio} · ${pluralize(pieces, "pieza")} · ${place}`}
                  amount={formatCurrency(order.total)}
                  amountNote={refund ?? (isOrderOpen(order) ? (order.due > 0 ? "Por cobrar" : "Pagado") : "")}
                >
                  <span className="flex flex-wrap gap-2">
                    {orderChips(order, today).map((chip) => (
                      <Chip key={chip.label} tone={chip.tone}>
                        {chip.label}
                      </Chip>
                    ))}
                  </span>
                </ListCard>
              </li>
            );
          })}
        </ul>
      )}
    </SplitScreen>
  );
}

// Lo que se le dice al cliente del dinero: ya pagó, o cuánto lleva.
function toPayText(order: OnlineOrderView) {
  return order.due > 0 ? `Total a pagar al recibir: ${formatCurrency(order.due)}` : "Ya está pagado";
}

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

const REFUND_LABELS = { PAGADO: "Falta reembolsar", REEMBOLSANDO: "Reembolso en camino", REEMBOLSADO: "Reembolsado" } as const;

function refundMessage(folio: string, refund: { status: string; error: string | null }): { text: string; error?: boolean } {
  if (refund.error) return { text: `${folio}: ${refund.error}`, error: true };
  return { text: refund.status === "REEMBOLSADO" ? `${folio}: reembolso hecho.` : `${folio}: Clip está procesando el reembolso.` };
}

function whatsAppMessage(order: OnlineOrderView, storeName: string, storeAddress: string | null, orderUrl: string, today?: string) {
  const first = order.name.split(" ")[0];
  if (order.deliveryFailedAt) {
    return `¡Hola, ${first}! Intentamos entregarte tu pedido ${order.folio} de ${storeName} y no pudimos${
      order.deliveryFailReason ? ` (${order.deliveryFailReason.replace(/\.$/, "").toLowerCase()})` : ""
    }. ¿Qué día te queda bien para llevártelo? ${orderUrl}`;
  }
  if (order.status === "LISTO" && order.fulfillment === "ENVIO" && order.deliveryDate && today && order.deliveryDate > today) {
    return `¡Hola, ${first}! Tu pedido ${order.folio} de ${storeName} ya está listo y te lo ${order.deliveryPoint ? "entregamos" : "llevamos"} el ${formatDeliveryDate(order.deliveryDate, today)}${order.deliveryTime ? `, de ${formatTimeSlot(order.deliveryTime)}` : ""}${order.deliveryPoint ? `, en ${order.deliveryPoint}` : ""}. ${toPayText(order)}. ${orderUrl}`;
  }
  if (order.status === "LISTO") {
    return order.fulfillment === "RECOGER"
      ? `¡Hola, ${first}! Tu pedido ${order.folio} de ${storeName} ya está listo. Pasa por él${storeAddress ? ` a ${storeAddress}` : ""}${order.due > 0 ? `; el total es ${formatCurrency(order.due)}` : "; ya está pagado"}. ${orderUrl}`
      : `¡Hola, ${first}! Tu pedido ${order.folio} de ${storeName} va en camino. ${toPayText(order)}. ${orderUrl}`;
  }
  return `¡Hola, ${first}! Recibimos tu pedido ${order.folio} en ${storeName}. Te avisamos cuando esté listo. ${orderUrl}`;
}

function refundLabelOf({ status, payment }: OnlineOrderView) {
  if (status !== "CANCELADO" || !payment || payment.status === "PENDIENTE" || payment.status === "VENCIDO") return null;
  return REFUND_LABELS[payment.status];
}

function OrderPanel({
  order,
  locations,
  photos,
  employeeId,
  storeName,
  storeAddress,
  isAdmin,
  today,
  onBack,
}: {
  order: OnlineOrderView;
  locations: Record<string, string>;
  photos: Record<string, string>;
  employeeId: string;
  storeName: string;
  storeAddress: string | null;
  isAdmin: boolean;
  today: string;
  onBack: () => void;
}) {
  const router = useRouter();
  const notify = useToast();
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [cancelOpen, setCancelOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [failOpen, setFailOpen] = useState(false);
  const [failReason, setFailReason] = useState("");
  const [rescheduleOpen, setRescheduleOpen] = useState(false);
  const [byHandOpen, setByHandOpen] = useState(false);
  const [newDate, setNewDate] = useState("");
  const [whatsAppHref, setWhatsAppHref] = useState<string | null>(null);
  const open = isOrderOpen(order);
  // Aviso automático de la etapa actual (lib/whatsapp-notify.ts): si ya
  // salió, el botón manual pasa a segundo plano.
  const stageKinds = order.status === "LISTO" ? ["PEDIDO_LISTO", "PEDIDO_EN_CAMINO"] : ["PEDIDO_RECIBIDO"];
  const autoForStage = order.whatsapp.filter((m) => stageKinds.includes(m.kind)).at(-1);
  const autoSent = !!autoForStage && autoForStage.status !== "FALLIDO";

  useEffect(() => {
    const digits = toWhatsAppNumber(order.phone);
    if (!digits || !open) return setWhatsAppHref(null);
    const url = `${publicOrigin()}/tienda/pedido/${order.publicToken}`;
    setWhatsAppHref(`https://wa.me/${digits}?text=${encodeURIComponent(whatsAppMessage(order, storeName, storeAddress, url, today))}`);
  }, [order, open, storeName, storeAddress, today]);
  const delivery = order.fulfillment === "ENVIO";
  const failed = isOrderFailed(order);
  const late = isOrderLate(order, today);

  // ok: el aviso, o una función del resultado (cancelar y reembolsar).
  function run<T>(task: () => Promise<T>, ok: string | ((result: T) => { text: string; error?: boolean })) {
    setError(null);
    startTransition(async () => {
      try {
        const result = await task();
        const message = typeof ok === "string" ? { text: ok } : ok(result);
        notify(message.text, message.error ? "error" : undefined);
        setCancelOpen(false);
        setFailOpen(false);
        setRescheduleOpen(false);
        setByHandOpen(false);
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo guardar.");
      }
    });
  }

  function openReschedule() {
    setError(null);
    setNewDate(order.deliveryDate && order.deliveryDate >= today ? order.deliveryDate : today);
    setRescheduleOpen(true);
  }

  const { payment } = order;
  const refundLabel = refundLabelOf(order);
  const refundPending = order.status === "CANCELADO" && (payment?.status === "PAGADO" || payment?.status === "REEMBOLSANDO");
  const dialogOpen = cancelOpen || failOpen || rescheduleOpen || byHandOpen;
  const chargeHref = `/pos?pedido=${order.id}`;
  const chargeLabel = order.due > 0 ? "Cobrar y entregar" : "Entregar";

  const actions = refundPending ? (
    <div className="flex flex-col gap-2" data-testid="reembolso">
      <p className="text-base">El pedido está cancelado: hay que devolverle su dinero.</p>
      <Button
        type="button"
        variant="outline"
        className={secondaryActionClass}
        disabled={isPending}
        onClick={() => setByHandOpen(true)}
      >
        Ya lo reembolsé en Clip
      </Button>
      <Button
        type="button"
        className={primaryActionClass}
        disabled={isPending}
        onClick={() =>
          run(
            () => refundOnlineOrder({ employeeId, orderId: order.id, byHand: false }),
            (r) => refundMessage(order.folio, r)
          )
        }
      >
        Reembolsar {formatCurrency(payment!.amount)}
      </Button>
    </div>
  ) : open ? (
    <>
      {whatsAppHref && (
        <a
          href={whatsAppHref}
          target="_blank"
          rel="noopener noreferrer"
          className={buttonVariants({ variant: "outline", className: secondaryActionClass })}
        >
          {failed
            ? "Acordar otro día por WhatsApp"
            : autoSent
              ? "Escribirle por WhatsApp"
              : order.status === "LISTO"
                ? "Avisar que está listo"
                : "Avisar que lo recibimos"}
        </a>
      )}
      {failed ? (
        <Button type="button" className={primaryActionClass} disabled={isPending} onClick={openReschedule}>
          Elegir otro día
        </Button>
      ) : order.status === "NUEVO" ? (
        <Button
          type="button"
          className={primaryActionClass}
          disabled={isPending}
          onClick={() => run(() => markOnlineOrderReady({ employeeId, orderId: order.id }), `${order.folio} listo.`)}
        >
          Marcar como listo
        </Button>
      ) : (
        <Link href={chargeHref} className={buttonVariants({ className: primaryActionClass })}>
          {chargeLabel}
        </Link>
      )}
    </>
  ) : null;

  return (
    <PanelLayout title={order.name} folio={order.folio} onBack={onBack} actions={actions}>
      {failed && (
        <div className="rounded-2xl bg-destructive/10 px-4 py-3 text-base">
          <p className="font-semibold">No se pudo entregar{order.deliveryFailReason ? `: ${order.deliveryFailReason}` : ""}</p>
          <p className="text-sm">{formatShortDateTime(order.deliveryFailedAt!)}</p>
        </div>
      )}
      {refundLabel ? (
        <BigAmount label={refundLabel} value={formatCurrency(payment!.amount)} tone={refundPending ? "honey" : "plain"} />
      ) : order.status === "POR_PAGAR" ? (
        <BigAmount label="Esperando pago en línea" value={formatCurrency(order.total)} tone="plain" />
      ) : !open ? (
        <BigAmount label="Total" value={formatCurrency(order.total)} tone="plain" />
      ) : order.due > 0 ? (
        <BigAmount label="Cobra al entregar" value={formatCurrency(order.due)} testId="por-cobrar" />
      ) : (
        <BigAmount label="Ya pagó en línea" value={formatCurrency(order.total)} tone="ok" testId="pagado" />
      )}
      {order.status === "POR_PAGAR" && (
        <p className="text-base">
          No lo prepares todavía: el cliente tiene hasta las {formatTime(payment!.expiresAt, { hour: "numeric", minute: "2-digit" })} para
          pagar en línea. Si no paga, se cancela solo y sus piezas vuelven a la tienda.
        </p>
      )}
      {payment?.error && <Alert variant="error">{payment.error}</Alert>}
      {error && !dialogOpen && <Alert variant="error">{error}</Alert>}

      <Facts>
        {delivery ? (
          <>
            {open && (
              <Fact label="Entregar">
                <span data-testid="pedido-fecha" className={late ? cn(alertTextClass, "inline-block") : undefined}>
                  {failed
                    ? "Por acordar"
                    : order.deliveryDate
                      ? `${capitalize(formatDeliveryDate(order.deliveryDate, today))}${order.deliveryTime ? `, de ${formatTimeSlot(order.deliveryTime)}` : ""}${late ? " (ya pasó)" : ""}`
                      : "En cuanto esté listo"}
                </span>
              </Fact>
            )}
            {order.address && (
              <Fact label="En">
                {order.address}
                {order.deliveryZoneName ? ` · ${zoneLabel(order.deliveryZoneName)}` : ""}
              </Fact>
            )}
          </>
        ) : (
          <Fact label="Entrega">Recoge en tienda</Fact>
        )}
        <Fact label="WhatsApp">{order.phone}</Fact>
        <Fact label="Pidió">{formatShortDateTime(order.createdAt)}</Fact>
        {open && !failed && order.deliveryAttempts > 0 && (
          <Fact label="Intentos">
            {order.deliveryAttempts === 1 ? "1 intento de entrega fallido" : `${order.deliveryAttempts} intentos de entrega fallidos`}
          </Fact>
        )}
        {order.notes && <Fact label="Nota">{order.notes}</Fact>}
        {order.cancelReason && <Fact label="Motivo">{order.cancelReason}</Fact>}
        {payment?.receiptNo && (
          <Fact label="Clip">
            Pagó {formatCurrency(payment.amount)} · recibo {payment.receiptNo}
          </Fact>
        )}
      </Facts>

      <ul aria-label="Artículos" className="flex flex-col divide-y divide-border border-y border-border">
        {order.items.map((item) => (
          <li key={item.id} className="flex items-center gap-3 py-2.5 text-base">
            <ProductPhoto url={photos[item.productVariantId]} />
            <span className="min-w-0 flex-1 break-words">
              <span className="font-medium">
                {item.quantity} × {item.productName}
              </span>
              <span className="block text-sm text-muted-foreground">
                {[item.variantName, locations[item.productVariantId] && `En ${locations[item.productVariantId]}`].filter(Boolean).join(" · ")}
              </span>
            </span>
            <span className="tabular-nums">{formatCurrency(item.unitPrice * item.quantity)}</span>
          </li>
        ))}
        {order.discount && (
          <li className="flex justify-between gap-3 py-2.5 text-base" data-testid="pedido-descuento">
            <span>{order.pointsUsed > 0 ? order.discount.label : `Cupón${order.discount.label && ` · ${order.discount.label}`}`}</span>
            <span className="tabular-nums">−{formatCurrency(order.discount.amount)}</span>
          </li>
        )}
        {delivery && (
          <li className="flex justify-between gap-3 py-2.5 text-base">
            <span>Envío</span>
            <span className="tabular-nums">{order.deliveryFee === 0 ? "Gratis" : formatCurrency(order.deliveryFee)}</span>
          </li>
        )}
      </ul>

      {order.whatsapp.length > 0 && (
        <ul className="flex flex-col gap-1 text-sm" aria-label="WhatsApp automáticos">
          {order.whatsapp.map((m) => (
            <li key={m.id} className={m.status === "FALLIDO" ? alertTextClass : "text-muted-foreground"}>
              WhatsApp “{m.kind === "PRUEBA" ? "Prueba" : WHATSAPP_TEMPLATES[m.kind].label}”: {WHATSAPP_STATUS_LABELS[m.status]}
              {m.status === "FALLIDO" && m.error ? ` — ${m.error}` : ""}
            </li>
          ))}
        </ul>
      )}

      {open && (
        <div className="flex flex-wrap gap-x-5">
          {(order.status === "NUEVO" || failed) && (
            <Link href={chargeHref} className={textActionClass}>
              {chargeLabel}
            </Link>
          )}
          {delivery && !failed && (
            <button type="button" className={textActionClass} disabled={isPending} onClick={openReschedule}>
              Cambiar día
            </button>
          )}
          {delivery && order.status === "LISTO" && !failed && (
            <button type="button" className={textActionClass} disabled={isPending} onClick={() => setFailOpen(true)}>
              No se pudo entregar
            </button>
          )}
          <button type="button" className={textActionClass} disabled={isPending} onClick={() => setCancelOpen(true)}>
            Cancelar pedido
          </button>
        </div>
      )}
      {order.status === "ENTREGADO" && order.saleId && isAdmin && (
        <Link href={`/ventas/${order.saleId}`} className={textActionClass}>
          Ver la venta
        </Link>
      )}

      <ConfirmDialog
        open={byHandOpen}
        title={`Reembolso de ${order.folio}`}
        message="Úsalo solo si ya viste el reembolso hecho en tu panel de Clip. Aquí no se le pide nada a Clip: solo se marca como reembolsado."
        confirmLabel="Marcar como reembolsado"
        cancelLabel="Volver"
        onConfirm={() => run(() => refundOnlineOrder({ employeeId, orderId: order.id, byHand: true }), `${order.folio}: marcado como reembolsado.`)}
        onCancel={() => setByHandOpen(false)}
      />

      <Dialog open={failOpen} onOpenChange={setFailOpen} title="¿Qué pasó?">
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            run(
              () => markOnlineOrderDeliveryFailed({ employeeId, orderId: order.id, reason: failReason }),
              `${order.folio}: entrega no realizada.`
            );
          }}
        >
          <p className="text-base text-muted-foreground">
            El pedido {order.folio} sigue abierto con sus piezas apartadas. El cliente ve el motivo.
          </p>
          <div className="flex flex-col gap-2" role="group" aria-label="Motivos frecuentes">
            {FAIL_REASONS.map((r) => (
              <SegmentedButton key={r} size="lg" selected={failReason === r} className="justify-start rounded-2xl text-base" onClick={() => setFailReason(r)}>
                {r}
              </SegmentedButton>
            ))}
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor={`fail-reason-${order.id}`}>Motivo</Label>
            <Input
              id={`fail-reason-${order.id}`}
              maxLength={FAIL_REASON_MAX}
              value={failReason}
              onChange={(e) => setFailReason(e.target.value)}
              className="h-12 rounded-2xl text-base"
            />
          </div>
          {error && <Alert variant="error">{error}</Alert>}
          <Button type="submit" className="h-12 rounded-2xl text-base" disabled={isPending || !failReason.trim()}>
            Guardar
          </Button>
        </form>
      </Dialog>

      <Dialog open={rescheduleOpen} onOpenChange={setRescheduleOpen} title={`Entrega de ${order.folio}`}>
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            run(
              () => rescheduleOnlineOrderDelivery({ employeeId, orderId: order.id, date: newDate }),
              `${order.folio}: entrega el ${formatDeliveryDate(newDate, today)}.`
            );
          }}
        >
          <p className="text-base text-muted-foreground">
            El día que acordaste con el cliente. Aparece en la hoja de ruta de ese día y en la página de su pedido.
          </p>
          <div className="flex flex-col gap-1">
            <Label htmlFor={`delivery-date-${order.id}`}>Fecha de entrega</Label>
            <Input
              id={`delivery-date-${order.id}`}
              type="date"
              min={today}
              value={newDate}
              onChange={(e) => setNewDate(e.target.value)}
              className="h-12 rounded-2xl text-base"
            />
          </div>
          {error && <Alert variant="error">{error}</Alert>}
          <Button type="submit" className="h-12 rounded-2xl text-base" disabled={isPending || !newDate}>
            Guardar fecha
          </Button>
        </form>
      </Dialog>

      <Dialog open={cancelOpen} onOpenChange={setCancelOpen} title={`Cancelar ${order.folio}`}>
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            run(
              () => cancelOnlineOrder({ employeeId, orderId: order.id, reason }),
              ({ refund }) => (refund ? refundMessage(`${order.folio} cancelado`, refund) : { text: `${order.folio} cancelado.` })
            );
          }}
        >
          <p className="text-base text-muted-foreground">Las piezas apartadas vuelven a la tienda. El cliente ve el motivo en su pedido.</p>
          {payment?.status === "PAGADO" && (
            <Alert variant="warning">Ya pagó en línea: al cancelar se le reembolsan {formatCurrency(payment.amount)} a su tarjeta.</Alert>
          )}
          <div className="flex flex-col gap-1">
            <Label htmlFor={`cancel-reason-${order.id}`}>Motivo</Label>
            <Input
              id={`cancel-reason-${order.id}`}
              maxLength={200}
              placeholder="ej. No pasó a recogerlo"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="h-12 rounded-2xl text-base"
            />
          </div>
          {error && <Alert variant="error">{error}</Alert>}
          <Button type="submit" variant="destructive" className="h-12 rounded-2xl text-base" disabled={isPending || !reason.trim()}>
            {payment?.status === "PAGADO" ? "Cancelar y reembolsar" : "Cancelar pedido"}
          </Button>
        </form>
      </Dialog>
    </PanelLayout>
  );
}
