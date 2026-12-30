"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import type { OnlineOrderView } from "@/lib/online-store";
import { Dialog } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";
import { useToast } from "@/components/ui/toast";
import { useOnlineOrders } from "@/components/layout/online-orders-context";
import { ORDER_STATUS } from "@/components/pedidos/online-orders-board";
import { OrderSoundToggle } from "@/components/pedidos/order-sound-toggle";
import { withActionErrors } from "@/lib/action-result";
import { formatCurrency } from "@/lib/utils";
import { formatTime } from "@/lib/time";
import {
  listOpenOnlineOrders as listOpenOnlineOrdersAction,
  markOnlineOrderReady as markOnlineOrderReadyAction,
} from "@/actions/online-orders";

const listOpenOnlineOrders = withActionErrors(listOpenOnlineOrdersAction);
const markOnlineOrderReady = withActionErrors(markOnlineOrderReadyAction);

// Panel rápido del POS (rediseño UX fase 3): los pedidos por atender con
// "Listo" y "Cobrar" sin salir de la caja. Lo completo (WhatsApp, cancelar,
// historial) sigue en Pedidos en línea.
export function OnlineOrdersPanel({
  open,
  onOpenChange,
  employeeId,
  onCharge,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  employeeId: string;
  // Carga el pedido en la cuenta (el mismo camino que /pos?pedido=<id>).
  onCharge: (orderId: string) => void;
}) {
  const notify = useToast();
  const { counts, refresh } = useOnlineOrders();
  const [orders, setOrders] = useState<OnlineOrderView[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  // Al abrir y cada vez que cambia el contador con el panel abierto.
  const countKey = counts ? `${counts.nuevos}:${counts.abiertos}` : "";
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    listOpenOnlineOrders({ employeeId })
      .then((list) => {
        if (!cancelled) {
          setOrders(list);
          setError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "No se pudieron cargar los pedidos.");
      });
    return () => {
      cancelled = true;
    };
  }, [open, employeeId, countKey]);

  function markReady(order: OnlineOrderView) {
    setBusyId(order.id);
    startTransition(async () => {
      try {
        const updated = await markOnlineOrderReady({ employeeId, orderId: order.id });
        setOrders((prev) => prev?.map((o) => (o.id === updated.id ? updated : o)) ?? null);
        notify(`${order.folio} listo.`);
        refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo marcar listo.");
      } finally {
        setBusyId(null);
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Pedidos en línea" placement="drawer">
      <div className="flex flex-col gap-3" data-testid="panel-pedidos">
        <OrderSoundToggle />
        {error && <Alert variant="error">{error}</Alert>}
        {orders === null && !error ? (
          <p className="text-sm text-muted-foreground">Cargando pedidos…</p>
        ) : orders && orders.length === 0 ? (
          <p className="text-sm text-muted-foreground">No hay pedidos por atender.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {orders?.map((order) => {
              const status = ORDER_STATUS[order.status];
              const pieces = order.items.reduce((n, i) => n + i.quantity, 0);
              return (
                <li
                  key={order.id}
                  className="flex flex-col gap-2 rounded-md border border-border p-3"
                  data-testid="pedido-rapido"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-2 font-semibold">
                        {order.folio}
                        <Badge variant={status.variant}>{status.label}</Badge>
                        <span className="text-xs font-normal text-muted-foreground">
                          {order.fulfillment === "RECOGER" ? "Recoge" : "Envío"} · {formatTime(order.createdAt, { hour: "2-digit", minute: "2-digit" })}
                        </span>
                      </p>
                      <p className="truncate text-sm">
                        {order.name} · {pieces} {pieces === 1 ? "pieza" : "piezas"}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        {order.items.map((i) => `${i.quantity}× ${i.productName}`).join(", ")}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-semibold tabular-nums">{formatCurrency(order.total)}</p>
                      {order.payment?.status === "PAGADO" && <Badge variant="success">Pagado</Badge>}
                    </div>
                  </div>
                  <div className="flex gap-2">
                    {order.status === "NUEVO" && (
                      <Button
                        type="button"
                        variant="outline"
                        className="h-11 flex-1"
                        disabled={busyId === order.id}
                        aria-label={`Listo ${order.folio}`}
                        onClick={() => markReady(order)}
                      >
                        Listo
                      </Button>
                    )}
                    <Button
                      type="button"
                      className="h-11 flex-1"
                      aria-label={`Cobrar ${order.folio}`}
                      onClick={() => {
                        onOpenChange(false);
                        onCharge(order.id);
                      }}
                    >
                      Cobrar
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        <Link href="/pedidos" className={buttonVariants({ variant: "ghost", className: "h-11" })}>
          Ver todos los pedidos
        </Link>
      </div>
    </Dialog>
  );
}
