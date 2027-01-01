"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { adjustInventoryStock as adjustInventoryStockAction } from "@/actions/inventory";
import { primaryActionClass } from "@/components/layout/module-classes";
import { RoutedPanel } from "@/components/layout/routed-split";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/components/ui/toast";
import { withActionErrors } from "@/lib/action-result";

// Ver lib/action-result.ts: convierte {__actionError} de vuelta en Error.
const adjustInventoryStock = withActionErrors(adjustInventoryStockAction);

// Panel de un insumo con su conteo a la mano: se escribe lo que hay de verdad
// y el servidor calcula la diferencia (ajuste manual).
export function CountPanel({
  ingredientId,
  name,
  category,
  unit,
  employeeId,
  selfHref,
  summary,
  children,
}: {
  ingredientId: string;
  name: string;
  category: string;
  unit: string;
  employeeId: string;
  // Dirección de este insumo: al guardar puede cambiar de grupo en la lista
  // y el panel debe seguir en él.
  selfHref: string;
  summary: React.ReactNode;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const notify = useToast();
  const id = useId();
  const [counted, setCounted] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function save(e: React.FormEvent) {
    e.preventDefault();
    const newQuantity = counted.trim() === "" ? NaN : Number(counted);
    if (!Number.isFinite(newQuantity)) return setError("Escribe cuánto contaste.");
    setError(null);
    startTransition(async () => {
      try {
        await adjustInventoryStock({ ingredientId, employeeId, newQuantity, reason });
        setCounted("");
        setReason("");
        notify("Conteo guardado.");
        router.replace(selfHref, { scroll: false });
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo guardar el conteo.");
      }
    });
  }

  return (
    <RoutedPanel
      title={name}
      folio={category}
      actions={
        <>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <Button type="submit" form={id} disabled={isPending} className={primaryActionClass}>
            {isPending ? "Guardando…" : "Guardar conteo"}
          </Button>
        </>
      }
    >
      {summary}
      <form id={id} onSubmit={save} noValidate className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-counted`} className="text-base">
            ¿Cuánto contaste? ({unit})
          </Label>
          <Input
            id={`${id}-counted`}
            type="number"
            min="0"
            step="0.01"
            inputMode="decimal"
            autoComplete="off"
            value={counted}
            onChange={(e) => setCounted(e.target.value)}
            className="h-12 rounded-2xl text-lg font-semibold tabular-nums"
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-reason`} className="text-base">
            Motivo
          </Label>
          <Input
            id={`${id}-reason`}
            placeholder="Ej. conteo físico"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className="h-12 rounded-2xl text-base"
          />
        </div>
      </form>
      {children}
    </RoutedPanel>
  );
}
