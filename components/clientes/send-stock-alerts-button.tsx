"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";
import { sendStockAlertsNow as sendStockAlertsNowAction } from "@/actions/stock-alerts";
import { withActionErrors } from "@/lib/action-result";

const sendStockAlertsNow = withActionErrors(sendStockAlertsNowAction);

// Con WhatsApp automático: manda ya los avisos listos (no espera al horario).
export function SendStockAlertsButton() {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="flex flex-col gap-2">
      <Button
        type="button"
        variant="outline"
        className="w-fit"
        disabled={isPending}
        onClick={() =>
          startTransition(async () => {
            setError(null);
            setMessage(null);
            try {
              const sent = await sendStockAlertsNow();
              setMessage(sent === 1 ? "Listo: 1 aviso enviado." : `Listo: ${sent} avisos enviados.`);
              router.refresh();
            } catch (err) {
              setError(err instanceof Error ? err.message : "No se pudieron mandar.");
            }
          })
        }
      >
        Mandar avisos por WhatsApp ahora
      </Button>
      {message && <p className="text-sm" role="status">{message}</p>}
      {error && <Alert variant="error">{error}</Alert>}
    </div>
  );
}
