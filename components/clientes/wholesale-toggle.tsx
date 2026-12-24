"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { useToast } from "@/components/ui/toast";
import { withActionErrors } from "@/lib/action-result";
import { setCustomerWholesale as setCustomerWholesaleAction } from "@/actions/customer-cleanup";

const setCustomerWholesale = withActionErrors(setCustomerWholesaleAction);

// Cliente mayorista: en caja paga el precio de mayoreo de cada producto que
// lo tenga (lib/wholesale-shared.ts).
export function WholesaleToggle({ customerId, initial }: { customerId: string; initial: boolean }) {
  const router = useRouter();
  const notify = useToast();
  const [checked, setChecked] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function toggle(next: boolean) {
    setError(null);
    setChecked(next);
    startTransition(async () => {
      try {
        const saved = await setCustomerWholesale({ customerId, isWholesale: next });
        setChecked(saved);
        notify(saved ? "Ahora es cliente mayorista." : "Ya no es cliente mayorista.");
        router.refresh();
      } catch (err) {
        setChecked(!next);
        setError(err instanceof Error ? err.message : "No se pudo guardar.");
      }
    });
  }

  return (
    <div className="flex flex-col gap-2 text-sm">
      <label className="flex items-center gap-2">
        <input type="checkbox" className="h-5 w-5" checked={checked} disabled={isPending} onChange={(e) => toggle(e.target.checked)} />
        <span className="font-medium">Cliente mayorista</span>
      </label>
      <p className="text-muted-foreground">
        En caja paga el precio de mayoreo de los productos que lo tengan, lleve las piezas que lleve. No se junta con otras promociones ni
        descuentos.
      </p>
      {error ? <Alert variant="error">{error}</Alert> : null}
    </div>
  );
}
