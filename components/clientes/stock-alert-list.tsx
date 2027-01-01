"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { useToast } from "@/components/ui/toast";
import { resolveStockAlert as resolveStockAlertAction } from "@/actions/stock-alerts";
import { withActionErrors } from "@/lib/action-result";
import { MessageCard, messageListClass } from "./message-card";

const resolveStockAlert = withActionErrors(resolveStockAlertAction);

export type StockAlertRow = {
  id: string;
  name: string;
  phone: string;
  customerId: string | null;
  label: string;
  since: string;
  message: string;
  whatsAppHref: string | null;
};

// Avisos listos (ya hay existencia): al abrir el WhatsApp se marca como
// avisado; "Quitar" lo saca sin mandarlo.
export function StockAlertList({ alerts }: { alerts: StockAlertRow[] }) {
  const router = useRouter();
  const notify = useToast();
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  function mark(a: StockAlertRow, action: "AVISADO" | "QUITADO") {
    setError(null);
    setHidden((prev) => new Set(prev).add(a.id));
    startTransition(async () => {
      try {
        await resolveStockAlert({ id: a.id, action });
        if (action === "QUITADO") notify(`Aviso de ${a.name} quitado.`);
        router.refresh();
      } catch (err) {
        setHidden((prev) => {
          const next = new Set(prev);
          next.delete(a.id);
          return next;
        });
        setError(err instanceof Error ? err.message : "No se pudo guardar.");
      }
    });
  }

  const visible = alerts.filter((a) => !hidden.has(a.id));
  return (
    <>
      {error && <Alert variant="error">{error}</Alert>}
      {visible.length === 0 && <p className="rounded-2xl bg-card p-4 text-base text-muted-foreground">Nadie está esperando algo que ya llegó.</p>}
      <ul className={messageListClass}>
        {visible.map((a) => (
          <MessageCard
            key={a.id}
            testId="avisame-row"
            name={a.name}
            customerId={a.customerId}
            phone={a.phone}
            reason={`${a.label} · lo pidió ${a.since}`}
            message={a.message}
            skipLabel="Quitar"
            onSkip={() => mark(a, "QUITADO")}
            sendLabel="Avisar por WhatsApp"
            sendHref={a.whatsAppHref}
            onSend={() => mark(a, "AVISADO")}
          />
        ))}
      </ul>
    </>
  );
}
