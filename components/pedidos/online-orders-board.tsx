"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarDays, MessageCircle, TriangleAlert } from "lucide-react";
import type { OnlineOrderView } from "@/lib/online-store";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert } from "@/components/ui/alert";
import { useToast } from "@/components/ui/toast";
import { withActionErrors } from "@/lib/action-result";
import { OrderSoundToggle } from "./order-sound-toggle";
import { formatCurrency, publicOrigin, toWhatsAppNumber } from "@/lib/utils";
import { formatDateTime, formatTime } from "@/lib/time";
import { WHATSAPP_STATUS_LABELS, WHATSAPP_TEMPLATES } from "@/lib/whatsapp-templates";
import {
  cancelOnlineOrder as cancelOnlineOrderAction,
  markOnlineOrderDeliveryFailed as markOnlineOrderDeliveryFailedAction,
  markOnlineOrderReady as markOnlineOrderReadyAction,
  refundOnlineOrder as refundOnlineOrderAction,
  rescheduleOnlineOrderDelivery as rescheduleOnlineOrderDeliveryAction,
} from "@/actions/online-orders";
import { FAIL_REASONS, FAIL_REASON_MAX, formatDeliveryDate } from "@/lib/delivery-schedule-shared";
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

export function OnlineOrdersBoard({
  employeeId,
  orders,
  locations = {},
  emptyText,
  storeName,
  storeAddress,
  isAdmin,
  today,
}: {
  employeeId: string;
  orders: OnlineOrderView[];
  // Ubicación en almacén por variante (lib/pet-stock.ts), para surtir.
  locations?: Record<string, string>;
  emptyText: string;
  storeName: string;
  storeAddress: string | null;
  isAdmin: boolean;
  today?: string;
}) {
  // Los pedidos nuevos aparecen solos: OnlineOrdersProvider (shell)
  // refresca esta página cuando cambia el contador.
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-3 p-4 sm:p-6">
      <OrderSoundToggle />
      {orders.length === 0 ? (
        <p className="text-sm text-muted-foreground">{emptyText}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {orders.map((order) => (
            <li key={order.id}>
              <OrderCard
                order={order}
                locations={locations}
                employeeId={employeeId}
                storeName={storeName}
                storeAddress={storeAddress}
                isAdmin={isAdmin}
                today={today}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// Lo que se le dice al cliente del dinero: ya pagó, o cuánto lleva.
function toPayText(order: OnlineOrderView) {
  return order.due > 0 ? `Total a pagar al recibir: ${formatCurrency(order.due)}` : "Ya está pagado";
}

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
    return `¡Hola, ${first}! Tu pedido ${order.folio} de ${storeName} ya está listo y te lo llevamos el ${formatDeliveryDate(order.deliveryDate, today)}. ${toPayText(order)}. ${orderUrl}`;
  }
  if (order.status === "LISTO") {
    return order.fulfillment === "RECOGER"
      ? `¡Hola, ${first}! Tu pedido ${order.folio} de ${storeName} ya está listo. Pasa por él${storeAddress ? ` a ${storeAddress}` : ""}${order.due > 0 ? `; el total es ${formatCurrency(order.due)}` : "; ya está pagado"}. ${orderUrl}`
      : `¡Hola, ${first}! Tu pedido ${order.folio} de ${storeName} va en camino. ${toPayText(order)}. ${orderUrl}`;
  }
  return `¡Hola, ${first}! Recibimos tu pedido ${order.folio} en ${storeName}. Te avisamos cuando esté listo. ${orderUrl}`;
}

function OrderCard({
  order,
  locations,
  employeeId,
  storeName,
  storeAddress,
  isAdmin,
  today,
}: {
  order: OnlineOrderView;
  locations: Record<string, string>;
  employeeId: string;
  storeName: string;
  storeAddress: string | null;
  isAdmin: boolean;
  // Hoy en la zona del negocio ("YYYY-MM-DD"), para fechas de entrega.
  today?: string;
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
  const open = order.status === "NUEVO" || order.status === "LISTO";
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
  const failed = open && order.deliveryFailedAt !== null;
  const late = open && !failed && !!order.deliveryDate && !!today && order.deliveryDate < today;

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

  const status = ORDER_STATUS[order.status];
  const { payment } = order;
  const cancelled = order.status === "CANCELADO";
  const refundLabel =
    cancelled && payment && payment.status !== "PENDIENTE" && payment.status !== "VENCIDO" ? REFUND_LABELS[payment.status] : null;
  const refundPending = cancelled && (payment?.status === "PAGADO" || payment?.status === "REEMBOLSANDO");
  return (
    <Card>
      <CardContent className="flex flex-col gap-3 pt-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="flex flex-wrap items-center gap-2 font-semibold">
              {order.folio}
              <Badge variant={status.variant}>{status.label}</Badge>
              <Badge variant="outline">{order.fulfillment === "RECOGER" ? "Recoge en tienda" : "Envío a domicilio"}</Badge>
              {payment?.status === "PAGADO" && !cancelled && <Badge variant="success">Pagado en línea</Badge>}
              {refundLabel && <Badge variant={payment?.status === "REEMBOLSADO" ? "outline" : "warning"}>{refundLabel}</Badge>}
              {failed && <Badge variant="destructive">No se pudo entregar</Badge>}
            </p>
            <p className="text-xs text-muted-foreground">{formatDateTime(order.createdAt)}</p>
          </div>
          <p className="text-lg font-semibold tabular-nums">{formatCurrency(order.total)}</p>
        </div>

        <div className="text-sm">
          <p>
            <span className="font-medium">{order.name}</span> · {order.phone}
          </p>
          {order.address && (
            <p className="text-muted-foreground">
              Entregar en: {order.address}
              {order.deliveryZoneName ? ` · ${zoneLabel(order.deliveryZoneName)}` : ""}
            </p>
          )}
          {order.deliveryDate && open && (
            <p className={late ? "font-medium text-destructive" : "font-medium"} data-testid="pedido-fecha">
              <CalendarDays className="mr-1 inline h-4 w-4 align-[-3px]" aria-hidden="true" />
              Entregar el {formatDeliveryDate(order.deliveryDate, today)}
              {late ? " (ya pasó)" : ""}
            </p>
          )}
          {failed && (
            <p className="text-destructive">
              <TriangleAlert className="mr-1 inline h-4 w-4 align-[-3px]" aria-hidden="true" />
              No se pudo entregar{order.deliveryFailReason ? `: ${order.deliveryFailReason}` : ""}
              {order.deliveryFailedAt ? ` (${formatDateTime(order.deliveryFailedAt)})` : ""}
            </p>
          )}
          {open && order.deliveryAttempts > 0 && !failed && (
            <p className="text-muted-foreground">
              {order.deliveryAttempts === 1 ? "1 intento de entrega fallido" : `${order.deliveryAttempts} intentos de entrega fallidos`}
            </p>
          )}
          {order.notes && <p className="text-muted-foreground">Nota: {order.notes}</p>}
          {order.cancelReason && <p className="text-muted-foreground">Motivo de cancelación: {order.cancelReason}</p>}
        </div>

        <ul className="flex flex-col gap-0.5 border-t border-border pt-2 text-sm">
          {order.items.map((item) => (
            <li key={item.id} className="flex justify-between gap-2">
              <span>
                {item.quantity} × {item.productName} <span className="text-muted-foreground">{item.variantName}</span>
                {locations[item.productVariantId] && (
                  <span className="ml-1 text-xs text-muted-foreground">· 📍 {locations[item.productVariantId]}</span>
                )}
              </span>
              <span className="tabular-nums">{formatCurrency(item.unitPrice * item.quantity)}</span>
            </li>
          ))}
          {order.discount && (
            <li className="flex justify-between gap-2" data-testid="pedido-descuento">
              <span>Cupón{order.discount.label && ` · ${order.discount.label}`}</span>
              <span className="tabular-nums">−{formatCurrency(order.discount.amount)}</span>
            </li>
          )}
          {order.fulfillment === "ENVIO" && (
            <li className="flex justify-between gap-2">
              <span>Envío</span>
              <span className="tabular-nums">{order.deliveryFee === 0 ? "Gratis" : formatCurrency(order.deliveryFee)}</span>
            </li>
          )}
        </ul>

        {order.status === "POR_PAGAR" && (
          <p className="text-sm text-muted-foreground">
            No lo prepares todavía: el cliente tiene hasta las {formatTime(payment!.expiresAt, { hour: "numeric", minute: "2-digit" })} para
            pagar en línea. Si no paga, se cancela solo y sus piezas vuelven a la tienda.
          </p>
        )}
        {payment?.receiptNo && (
          <p className="text-xs text-muted-foreground">
            Pagó {formatCurrency(payment.amount)} con Clip · recibo {payment.receiptNo}
          </p>
        )}
        {payment?.error && <Alert variant="error">{payment.error}</Alert>}
        {refundPending && (
          <div className="flex flex-col gap-2" data-testid="reembolso">
            <p className="text-sm">El cliente pagó {formatCurrency(payment!.amount)} y el pedido está cancelado: hay que devolverle su dinero.</p>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                className="h-11"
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
              <Button type="button" variant="outline" className="h-11" disabled={isPending} onClick={() => setByHandOpen(true)}>
                Ya lo reembolsé en Clip
              </Button>
            </div>
          </div>
        )}

        {order.whatsapp.length > 0 && (
          <ul className="flex flex-col gap-0.5 text-xs" aria-label="WhatsApp automáticos">
            {order.whatsapp.map((m) => (
              <li key={m.id} className={m.status === "FALLIDO" ? "text-destructive" : "text-muted-foreground"}>
                <MessageCircle className="mr-1 inline h-3 w-3" aria-hidden="true" />
                WhatsApp “{m.kind === "PRUEBA" ? "Prueba" : WHATSAPP_TEMPLATES[m.kind].label}”: {WHATSAPP_STATUS_LABELS[m.status]}
                {m.status === "FALLIDO" && m.error ? ` — ${m.error}` : ""}
              </li>
            ))}
          </ul>
        )}

        {error && <Alert variant="error">{error}</Alert>}

        {open && (
          <div className="flex flex-wrap gap-2">
            {order.status === "NUEVO" && (
              <Button
                type="button"
                className="h-11"
                disabled={isPending}
                onClick={() => run(() => markOnlineOrderReady({ employeeId, orderId: order.id }), `${order.folio} listo.`)}
              >
                {order.fulfillment === "RECOGER" ? "Marcar listo para recoger" : "Marcar listo para enviar"}
              </Button>
            )}
            {whatsAppHref && (
              <a
                href={whatsAppHref}
                target="_blank"
                rel="noopener noreferrer"
                className={buttonVariants({ variant: autoSent ? "ghost" : "outline", className: "h-11" })}
              >
                <MessageCircle className="h-4 w-4" aria-hidden="true" />
                {failed
                  ? "Acordar otro día por WhatsApp"
                  : autoSent
                    ? "Escribirle por WhatsApp"
                    : order.status === "LISTO"
                      ? "Avisar que está listo"
                      : "Avisar que lo recibimos"}
              </a>
            )}
            {delivery && order.status === "LISTO" && !failed && (
              <Button type="button" variant="outline" className="h-11" disabled={isPending} onClick={() => setFailOpen(true)}>
                No se pudo entregar
              </Button>
            )}
            {delivery && (
              <Button
                type="button"
                variant={failed ? "default" : "outline"}
                className="h-11"
                disabled={isPending}
                onClick={() => {
                  setNewDate(order.deliveryDate && today && order.deliveryDate >= today ? order.deliveryDate : (today ?? ""));
                  setRescheduleOpen(true);
                }}
              >
                {order.deliveryDate || failed ? "Reprogramar entrega" : "Programar entrega"}
              </Button>
            )}
            <Link href={`/pos?pedido=${order.id}`} className={buttonVariants({ variant: "outline", className: "h-11" })}>
              {payment ? "Entregar en caja" : "Cobrar en caja"}
            </Link>
            <Button type="button" variant="outline" className="h-11" disabled={isPending} onClick={() => setCancelOpen(true)}>
              Cancelar pedido
            </Button>
          </div>
        )}
        {order.status === "ENTREGADO" && order.saleId && isAdmin && (
          <Link href={`/ventas/${order.saleId}`} className="text-sm text-primary underline">
            Ver la venta
          </Link>
        )}
      </CardContent>

      <ConfirmDialog
        open={byHandOpen}
        title={`Reembolso de ${order.folio}`}
        message="Úsalo solo si ya viste el reembolso hecho en tu panel de Clip. Aquí no se le pide nada a Clip: solo se marca como reembolsado."
        confirmLabel="Marcar como reembolsado"
        cancelLabel="Volver"
        onConfirm={() => run(() => refundOnlineOrder({ employeeId, orderId: order.id, byHand: true }), `${order.folio}: marcado como reembolsado.`)}
        onCancel={() => setByHandOpen(false)}
      />

      <Dialog open={failOpen} onOpenChange={setFailOpen} title={`No se pudo entregar ${order.folio}`}>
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
          <p className="text-sm text-muted-foreground">
            El pedido sigue abierto con sus piezas apartadas. El cliente ve el motivo en su pedido; luego acuerda con él otro día y
            reprográmalo.
          </p>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Motivos frecuentes">
            {FAIL_REASONS.map((r) => (
              <Button
                key={r}
                type="button"
                size="sm"
                variant={failReason === r ? "default" : "outline"}
                aria-pressed={failReason === r}
                onClick={() => setFailReason(r)}
              >
                {r}
              </Button>
            ))}
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor={`fail-reason-${order.id}`}>Motivo</Label>
            <Input
              id={`fail-reason-${order.id}`}
              maxLength={FAIL_REASON_MAX}
              value={failReason}
              onChange={(e) => setFailReason(e.target.value)}
              className="h-11"
            />
          </div>
          {error && <Alert variant="error">{error}</Alert>}
          <Button type="submit" className="h-11" disabled={isPending || !failReason.trim()}>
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
          <p className="text-sm text-muted-foreground">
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
              className="h-11"
            />
          </div>
          {error && <Alert variant="error">{error}</Alert>}
          <Button type="submit" className="h-11" disabled={isPending || !newDate}>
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
          <p className="text-sm text-muted-foreground">Las piezas apartadas vuelven a la tienda. El cliente ve el motivo en su pedido.</p>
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
              className="h-11"
            />
          </div>
          {error && <Alert variant="error">{error}</Alert>}
          <Button type="submit" variant="destructive" className="h-11" disabled={isPending || !reason.trim()}>
            {payment?.status === "PAGADO" ? "Cancelar y reembolsar" : "Cancelar pedido"}
          </Button>
        </form>
      </Dialog>
    </Card>
  );
}
