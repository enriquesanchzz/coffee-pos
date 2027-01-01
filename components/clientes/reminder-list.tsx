"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { ReminderAction } from "@prisma/client";
import { Alert } from "@/components/ui/alert";
import { useToast } from "@/components/ui/toast";
import { recordReminder as recordReminderAction } from "@/actions/reminders";
import { withActionErrors } from "@/lib/action-result";
import type { DueReminder } from "@/lib/reminders";
import { MessageCard, messageListClass } from "./message-card";

const recordReminder = withActionErrors(recordReminderAction);

function ago(days: number) {
  return days === 1 ? "hace 1 día" : `hace ${days} días`;
}

// Lista de recordatorios pendientes de un tipo. Al abrir el WhatsApp (o al
// omitirlo) se marca como atendido y desaparece de la lista; vuelve a salir
// solo si el cliente compra otra vez.
export function ReminderList({ reminders, emptyText }: { reminders: DueReminder[]; emptyText: string }) {
  const router = useRouter();
  const notify = useToast();
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  function mark(r: DueReminder, action: ReminderAction) {
    setError(null);
    setHidden((prev) => new Set(prev).add(r.key));
    startTransition(async () => {
      try {
        await recordReminder({
          customerId: r.customerId,
          kind: r.kind,
          productIds: r.products.map((p) => p.id),
          action,
        });
        if (action === "OMITIDO") notify(`Recordatorio de ${r.customerName} omitido.`);
        router.refresh();
      } catch (err) {
        setHidden((prev) => {
          const next = new Set(prev);
          next.delete(r.key);
          return next;
        });
        setError(err instanceof Error ? err.message : "No se pudo guardar el recordatorio.");
      }
    });
  }

  const visible = reminders.filter((r) => !hidden.has(r.key));

  return (
    <>
      {error && <Alert variant="error">{error}</Alert>}
      {visible.length === 0 && <p className="rounded-2xl bg-card p-4 text-base text-muted-foreground">{emptyText}</p>}
      <ul className={messageListClass}>
        {visible.map((r) => (
          <MessageCard
            key={r.key}
            testId="reminder-row"
            name={r.customerName}
            customerId={r.customerId}
            reason={
              r.kind === "CAFE_TE_EXTRANAMOS"
                ? `No compra desde ${ago(r.daysSince)}`
                : r.products
                    .map((p) => `Compró ${p.name} ${ago(p.daysSince)}${p.basis === "personal" ? ` (suele comprarlo cada ${p.cadenceDays} días)` : ""}`)
                    .join(" · ")
            }
            message={r.message}
            onSkip={() => mark(r, "OMITIDO")}
            sendLabel="Enviar por WhatsApp"
            sendHref={r.whatsAppHref}
            onSend={() => mark(r, "ENVIADO")}
          />
        ))}
      </ul>
    </>
  );
}
