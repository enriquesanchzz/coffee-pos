"use client";

import { useState, useTransition } from "react";
import { Alert } from "@/components/ui/alert";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/components/ui/toast";
import { openCashDrawerManually as openCashDrawerManuallyAction } from "@/actions/cash-drawer";
import { withActionErrors } from "@/lib/action-result";

const openCashDrawerManually = withActionErrors(openCashDrawerManuallyAction);

// "Abrir cajón" sin venta: pide para qué y queda en la Bitácora.
export function OpenDrawerDialog({
  open,
  onOpenChange,
  employeeId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  employeeId: string;
}) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const notify = useToast();

  function handleConfirm() {
    setError(null);
    startTransition(async () => {
      try {
        await openCashDrawerManually({ employeeId, reason });
        setReason("");
        onOpenChange(false);
        notify("Cajón abierto.");
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo abrir el cajón.");
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Abrir cajón sin venta">
      <div className="flex flex-col gap-4">
        <p className="text-sm text-muted-foreground">Queda registrado en la Bitácora con tu nombre y el motivo.</p>
        <div className="flex flex-col gap-1">
          <Label htmlFor="drawer-reason">Motivo</Label>
          <Input
            id="drawer-reason"
            placeholder="ej. dar cambio, revisar billetes"
            value={reason}
            maxLength={120}
            onChange={(e) => setReason(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") handleConfirm();
            }}
          />
        </div>
        {error && <Alert variant="error">{error}</Alert>}
        <Button onClick={handleConfirm} disabled={isPending}>
          {isPending ? "Abriendo…" : "Abrir cajón"}
        </Button>
      </div>
    </Dialog>
  );
}
