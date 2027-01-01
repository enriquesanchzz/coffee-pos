"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { cancelPurchaseOrder as cancelPurchaseOrderAction } from "@/actions/purchases";
import { primaryActionClass, textActionClass } from "@/components/layout/module-classes";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { withActionErrors } from "@/lib/action-result";
import type { ActiveSupplierOption, IngredientOption, PurchaseOrderDetail } from "@/lib/purchases";
import { NewOrderForm } from "./new-order-form";
import { ReceiveOrderForm } from "./receive-order-form";

// Ver lib/action-result.ts: convierte {__actionError} de vuelta en Error.
const cancelPurchaseOrder = withActionErrors(cancelPurchaseOrderAction);

// Recibir, completa o por partes, con costo real, caducidad y lote.
export function ReceiveOrderButton({ employeeId, order }: { employeeId: string; order: PurchaseOrderDetail }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button className={primaryActionClass} onClick={() => setOpen(true)}>
        Recibir orden
      </Button>
      <Dialog open={open} onOpenChange={setOpen} title={`Recibir orden de ${order.supplierName}`} className="max-w-2xl">
        {/* Se monta al abrir: toma lo que falta de la orden como está ahora. */}
        <ReceiveOrderForm employeeId={employeeId} order={order} onReceived={() => setOpen(false)} />
      </Dialog>
    </>
  );
}

// Solo mientras no se ha recibido nada.
export function EditOrderActions({
  employeeId,
  order,
  suppliers,
  ingredients,
  supplierCostsBySupplier,
}: {
  employeeId: string;
  order: PurchaseOrderDetail;
  suppliers: ActiveSupplierOption[];
  ingredients: IngredientOption[];
  supplierCostsBySupplier: Record<string, Record<string, number>>;
}) {
  const router = useRouter();
  const notify = useToast();
  const [open, setOpen] = useState<"editar" | "cancelar" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function cancel() {
    setOpen(null);
    setError(null);
    startTransition(async () => {
      try {
        await cancelPurchaseOrder({ employeeId, purchaseOrderId: order.id });
        router.refresh();
        notify("Orden cancelada.");
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo cancelar la orden.");
      }
    });
  }

  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap gap-x-5">
        <button type="button" className={textActionClass} onClick={() => setOpen("editar")}>
          Editar
        </button>
        <button type="button" className={textActionClass} disabled={isPending} onClick={() => setOpen("cancelar")}>
          {isPending ? "Cancelando…" : "Cancelar orden"}
        </button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Dialog open={open === "editar"} onOpenChange={() => setOpen(null)} title="Editar orden" className="max-w-3xl">
        <NewOrderForm
          employeeId={employeeId}
          suppliers={suppliers}
          ingredients={ingredients}
          supplierCostsBySupplier={supplierCostsBySupplier}
          existingOrder={order}
          onSaved={() => {
            setOpen(null);
            router.refresh();
          }}
        />
      </Dialog>
      <ConfirmDialog
        open={open === "cancelar"}
        title="¿Cancelar la orden?"
        message={`La orden de ${order.supplierName} queda cancelada y ya no se podrá recibir.`}
        confirmLabel="Sí, cancelar"
        cancelLabel="No"
        destructive
        onConfirm={cancel}
        onCancel={() => setOpen(null)}
      />
    </div>
  );
}
