"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { MessageCircle } from "lucide-react";
import type { OnlineOrderView } from "@/lib/online-store";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert } from "@/components/ui/alert";
import { useToast } from "@/components/ui/toast";
import { withActionErrors } from "@/lib/action-result";
import { OrderSoundToggle } from "./order-sound-toggle";
import { formatCurrency, publicOrigin, toWhatsAppNumber } from "@/lib/utils";
import { formatDateTime } from "@/lib/time";
import { WHATSAPP_STATUS_LABELS, WHATSAPP_TEMPLATES } from "@/lib/whatsapp-templates";
import {
  cancelOnlineOrder as cancelOnlineOrderAction,
  markOnlineOrderReady as markOnlineOrderReadyAction,
} from "@/actions/online-orders";

const markOnlineOrderReady = withActionErrors(markOnlineOrderReadyAction);
const cancelOnlineOrder = withActionErrors(cancelOnlineOrderAction);

export const ORDER_STATUS: Record<OnlineOrderView["status"], { label: string; variant: "default" | "success" | "outline" | "destructive" | "warning" }> = {
  NUEVO: { label: "Nuevo", variant: "warning" },
  LISTO: { label: "Listo", variant: "success" },
  ENTREGADO: { label: "Entregado", variant: "outline" },
  CANCELADO: { label: "Cancelado", variant: "destructive" },
};

export function OnlineOrdersBoard({
  employeeId,
  orders,
  emptyText,
  storeName,
  storeAddress,
  isAdmin,
}: {
  employeeId: string;
  orders: OnlineOrderView[];
  emptyText: string;
  storeName: string;
  storeAddress: string | null;
  isAdmin: boolean;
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
              <OrderCard order={order} employeeId={employeeId} storeName={storeName} storeAddress={storeAddress} isAdmin={isAdmin} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function whatsAppMessage(order: OnlineOrderView, storeName: string, storeAddress: string | null, orderUrl: string) {
  const first = order.name.split(" ")[0];
  if (order.status === "LISTO") {
    return order.fulfillment === "RECOGER"
      ? `¡Hola, ${first}! Tu pedido ${order.folio} de ${storeName} ya está listo. Pasa por él${storeAddress ? ` a ${storeAddress}` : ""}; el total es ${formatCurrency(order.total)}. ${orderUrl}`
      : `¡Hola, ${first}! Tu pedido ${order.folio} de ${storeName} va en camino. Total a pagar al recibir: ${formatCurrency(order.total)}. ${orderUrl}`;
  }
  return `¡Hola, ${first}! Recibimos tu pedido ${order.folio} en ${storeName}. Te avisamos cuando esté listo. ${orderUrl}`;
}

function OrderCard({
  order,
  employeeId,
  storeName,
  storeAddress,
  isAdmin,
}: {
  order: OnlineOrderView;
  employeeId: string;
  storeName: string;
  storeAddress: string | null;
  isAdmin: boolean;
}) {
  const router = useRouter();
  const notify = useToast();
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [cancelOpen, setCancelOpen] = useState(false);
  const [reason, setReason] = useState("");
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
    setWhatsAppHref(`https://wa.me/${digits}?text=${encodeURIComponent(whatsAppMessage(order, storeName, storeAddress, url))}`);
  }, [order, open, storeName, storeAddress]);

  function run(task: () => Promise<unknown>, ok: string) {
    setError(null);
    startTransition(async () => {
      try {
        await task();
        notify(ok);
        setCancelOpen(false);
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo guardar.");
      }
    });
  }

  const status = ORDER_STATUS[order.status];
  return (
    <Card>
      <CardContent className="flex flex-col gap-3 pt-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="flex flex-wrap items-center gap-2 font-semibold">
              {order.folio}
              <Badge variant={status.variant}>{status.label}</Badge>
              <Badge variant="outline">{order.fulfillment === "RECOGER" ? "Recoge en tienda" : "Envío a domicilio"}</Badge>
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
              {order.deliveryZoneName ? ` · Zona ${order.deliveryZoneName}` : ""}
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
              </span>
              <span className="tabular-nums">{formatCurrency(item.unitPrice * item.quantity)}</span>
            </li>
          ))}
          {order.fulfillment === "ENVIO" && (
            <li className="flex justify-between gap-2">
              <span>Envío</span>
              <span className="tabular-nums">{order.deliveryFee === 0 ? "Gratis" : formatCurrency(order.deliveryFee)}</span>
            </li>
          )}
        </ul>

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
                {autoSent ? "Escribirle por WhatsApp" : order.status === "LISTO" ? "Avisar que está listo" : "Avisar que lo recibimos"}
              </a>
            )}
            <Link href={`/pos?pedido=${order.id}`} className={buttonVariants({ variant: "outline", className: "h-11" })}>
              Cobrar en caja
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

      <Dialog open={cancelOpen} onOpenChange={setCancelOpen} title={`Cancelar ${order.folio}`}>
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => cancelOnlineOrder({ employeeId, orderId: order.id, reason }), `${order.folio} cancelado.`);
          }}
        >
          <p className="text-sm text-muted-foreground">Las piezas apartadas vuelven a la tienda. El cliente ve el motivo en su pedido.</p>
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
            Cancelar pedido
          </Button>
        </form>
      </Dialog>
    </Card>
  );
}
