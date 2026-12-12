"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { updatePriceRoundingStep as updatePriceRoundingStepAction } from "@/actions/settings";
import { withActionErrors } from "@/lib/action-result";
import { useToast } from "@/components/ui/toast";

const updatePriceRoundingStep = withActionErrors(updatePriceRoundingStepAction);

const OPTIONS = [
  { value: "1" as const, label: "A $1" },
  { value: "0.5" as const, label: "A $0.50" },
];

// Redondeo de los precios calculados de leches y extras del POS
// (lib/price-rounding.ts).
export function PriceRoundingForm({ step }: { step: number }) {
  const router = useRouter();
  const notify = useToast();
  const [value, setValue] = useState<"1" | "0.5">(step === 0.5 ? "0.5" : "1");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-end gap-3">
        <SegmentedControl label="Redondeo de precios calculados" options={OPTIONS} value={value} onChange={setValue} />
        <Button
          disabled={isPending}
          onClick={() => {
            setError(null);
            startTransition(async () => {
              try {
                await updatePriceRoundingStep(Number(value));
                notify("Redondeo de precios: guardado.");
                router.refresh();
              } catch (err) {
                setError(err instanceof Error ? err.message : "No se pudo guardar el redondeo.");
              }
            });
          }}
        >
          {isPending ? "Guardando..." : "Guardar"}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        Leches y extras sin precio propio se cobran redondeados (ej. +$2.88 → +$3). Un extra nunca queda en $0; una
        leche casi igual a la base sí.
      </p>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
