"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { IngredientTheoreticalStock } from "@/lib/counts";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createPhysicalCount as createPhysicalCountAction } from "@/actions/counts";
import { unitLabels } from "./enum-labels";
import { withActionErrors } from "@/lib/action-result";
import { useToast } from "@/components/ui/toast";
import { sectionContentClass } from "@/components/layout/module-classes";
import { cn } from "@/lib/utils";

// Ver lib/action-result.ts: convierte {__actionError} de vuelta en Error.
const createPhysicalCount = withActionErrors(createPhysicalCountAction);

export function PhysicalCountForm({
  employeeId,
  ingredients,
}: {
  employeeId: string;
  ingredients: IngredientTheoreticalStock[];
}) {
  const router = useRouter();
  const [physicalQty, setPhysicalQty] = useState<Record<string, string>>(() =>
    Object.fromEntries(ingredients.map((i) => [i.ingredientId, String(i.theoreticalQty)]))
  );
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const notify = useToast();

  function handleSubmit() {
    setError(null);
    startTransition(async () => {
      try {
        const result = await createPhysicalCount({
          employeeId,
          lines: ingredients.map((i) => ({
            ingredientId: i.ingredientId,
            physicalQty: Number(physicalQty[i.ingredientId]) || 0,
          })),
        });
        router.push(`/compras/conteos/${result.id}`);
        notify("Conteo enviado a aprobación.");
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo crear el conteo.");
      }
    });
  }

  return (
    <div className={cn(sectionContentClass, "max-w-4xl")}>
      <h2 className="text-xl font-semibold">Nuevo conteo físico</h2>
      <p className="text-sm text-muted-foreground">
        Captura la cantidad real de cada ingrediente. Lo que cambies contra el stock teórico se
        aplicará solo si un segundo empleado aprueba el conteo.
      </p>

      <Card>
        <CardContent className="flex flex-col gap-2 pt-4">
          {ingredients.map((ingredient) => {
            const unitLabel = unitLabels[ingredient.baseUnit as keyof typeof unitLabels] ?? ingredient.baseUnit;
            return (
              <div key={ingredient.ingredientId} className="flex items-center gap-2">
                <span className="flex-1 text-sm">{ingredient.name}</span>
                <span className="w-28 text-right text-xs text-muted-foreground">
                  teórico: {ingredient.theoreticalQty} {unitLabel}
                </span>
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  className="w-28"
                  aria-label={`Conteo físico de ${ingredient.name} en ${unitLabel}`}
                  value={physicalQty[ingredient.ingredientId] ?? ""}
                  onChange={(e) =>
                    setPhysicalQty((prev) => ({ ...prev, [ingredient.ingredientId]: e.target.value }))
                  }
                />
              </div>
            );
          })}
        </CardContent>
      </Card>

      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

      <Button onClick={handleSubmit} disabled={isPending}>
        {isPending ? "Guardando..." : "Enviar conteo a aprobación"}
      </Button>
    </div>
  );
}
