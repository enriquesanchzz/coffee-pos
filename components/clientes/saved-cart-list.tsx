"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { useToast } from "@/components/ui/toast";
import { resolveSavedCart as resolveSavedCartAction } from "@/actions/saved-carts";
import { withActionErrors } from "@/lib/action-result";
import { MessageCard, messageListClass } from "./message-card";
import { formatCurrency } from "@/lib/utils";

const resolveSavedCart = withActionErrors(resolveSavedCartAction);

export type SavedCartRow = {
  id: string;
  name: string;
  phone: string;
  customerId: string | null;
  optedIn: boolean;
  since: string;
  items: string;
  subtotal: number;
  message: string;
  whatsAppHref: string | null;
};

// Carritos sin terminar: al abrir el WhatsApp se marca como recordado;
// "Quitar" lo saca sin mandarlo.
export function SavedCartList({ carts }: { carts: SavedCartRow[] }) {
  const router = useRouter();
  const notify = useToast();
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  function mark(c: SavedCartRow, action: "RECORDADO" | "QUITADO") {
    setError(null);
    setHidden((prev) => new Set(prev).add(c.id));
    startTransition(async () => {
      try {
        await resolveSavedCart({ id: c.id, action });
        if (action === "QUITADO") notify(`Carrito de ${c.name} quitado.`);
        router.refresh();
      } catch (err) {
        setHidden((prev) => {
          const next = new Set(prev);
          next.delete(c.id);
          return next;
        });
        setError(err instanceof Error ? err.message : "No se pudo guardar.");
      }
    });
  }

  const visible = carts.filter((c) => !hidden.has(c.id));
  return (
    <>
      {error && <Alert variant="error">{error}</Alert>}
      {visible.length === 0 && <p className="rounded-2xl bg-card p-4 text-base text-muted-foreground">No hay carritos sin terminar.</p>}
      <ul className={messageListClass}>
        {visible.map((c) => (
          <MessageCard
            key={c.id}
            testId="carrito-row"
            name={c.name}
            customerId={c.customerId}
            phone={c.phone}
            reason={`${c.items} · ${formatCurrency(c.subtotal)} · lo dejó ${c.since}${
              c.optedIn ? "" : " · no ha aceptado WhatsApp: pregúntale si quiere que se lo recuerdes"
            }`}
            message={c.message}
            skipLabel="Quitar"
            onSkip={() => mark(c, "QUITADO")}
            sendLabel="Recordar por WhatsApp"
            sendHref={c.whatsAppHref}
            onSend={() => mark(c, "RECORDADO")}
          />
        ))}
      </ul>
    </>
  );
}
