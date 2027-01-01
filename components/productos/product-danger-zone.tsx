"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { deleteProduct as deleteProductAction, setProductActive as setProductActiveAction } from "@/actions/recipes";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { withActionErrors } from "@/lib/action-result";
import type { RecipeOverviewProduct } from "@/lib/recipes";

// Ver lib/action-result.ts: convierte {__actionError} de vuelta en Error.
const deleteProduct = withActionErrors(deleteProductAction);
const setProductActive = withActionErrors(setProductActiveAction);

// Eliminar (o archivar, si ya tiene ventas) y reactivar el producto.
export function ProductDangerZone({
  product,
  employeeId,
  onDeleted,
}: {
  product: RecipeOverviewProduct;
  employeeId: string;
  onDeleted: () => void;
}) {
  const router = useRouter();
  const notify = useToast();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function remove() {
    setError(null);
    startTransition(async () => {
      try {
        const { result } = await deleteProduct({ employeeId, productId: product.id });
        setConfirmOpen(false);
        notify(
          result === "deleted"
            ? `${product.name} se mandó a la papelera (30 días para recuperarlo).`
            : `${product.name} ya tiene ventas u otros registros: se archivó (no aparece en caja ni en la tienda).`
        );
        onDeleted();
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo eliminar.");
      }
    });
  }

  function reactivate() {
    setError(null);
    startTransition(async () => {
      try {
        await setProductActive({ employeeId, productId: product.id, isActive: true });
        notify(`${product.name} reactivado.`);
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo reactivar.");
      }
    });
  }

  return (
    <div className="flex flex-col gap-2 border-t border-border pt-4">
      {!product.isActive && (
        <p className="text-sm text-muted-foreground">
          Producto archivado: no aparece en caja ni en la tienda en línea.
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {!product.isActive && (
          <Button type="button" className="h-11" disabled={isPending} onClick={reactivate}>
            Reactivar producto
          </Button>
        )}
        <Button type="button" variant="outline" className="h-11 text-destructive" disabled={isPending} onClick={() => setConfirmOpen(true)}>
          Eliminar producto
        </Button>
      </div>
      {error && !confirmOpen && <Alert variant="error">{error}</Alert>}

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen} title={`Eliminar ${product.name}`}>
        <div className="flex flex-col gap-3">
          <p className="text-sm text-muted-foreground">
            Va a la papelera con sus variantes{product.businessUnit === "PET_SHOP" ? ", fotos y existencias" : " y recetas"}: se
            puede recuperar 30 días en Ajustes → Papelera. Si ya se vendió alguna vez, en lugar de eso se archiva para no
            perder el historial de ventas.
          </p>
          {error && <Alert variant="error">{error}</Alert>}
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="destructive" className="h-11" disabled={isPending} onClick={remove}>
              {isPending ? "Eliminando…" : "Eliminar"}
            </Button>
            <Button type="button" variant="outline" className="h-11" disabled={isPending} onClick={() => setConfirmOpen(false)}>
              Cancelar
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
