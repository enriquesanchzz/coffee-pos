"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button, buttonVariants } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";
import { useToast } from "@/components/ui/toast";
import { resolveSavedCart as resolveSavedCartAction } from "@/actions/saved-carts";
import { withActionErrors } from "@/lib/action-result";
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
    <div className="flex flex-col divide-y">
      {error && <Alert variant="error">{error}</Alert>}
      {visible.length === 0 && <p className="py-2 text-sm text-muted-foreground">No hay carritos sin terminar.</p>}
      {visible.map((c) => (
        <div key={c.id} className="flex flex-col gap-2 py-3 text-sm" data-testid="carrito-row">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="font-medium">
                {c.customerId ? (
                  <Link href={`/clientes/${c.customerId}`} className="hover:underline">
                    {c.name}
                  </Link>
                ) : (
                  c.name
                )}
                <span className="font-normal text-muted-foreground"> · {c.phone}</span>
              </p>
              <p className="text-xs text-muted-foreground">
                {c.items} · {formatCurrency(c.subtotal)} · lo dejó {c.since}
                {!c.optedIn && " · no ha aceptado WhatsApp: pregúntale si quiere que se lo recuerdes"}
              </p>
            </div>
            <div className="flex shrink-0 gap-2">
              <Button type="button" variant="ghost" size="sm" className="h-9" onClick={() => mark(c, "QUITADO")}>
                Quitar
              </Button>
              {c.whatsAppHref && (
                <a
                  href={c.whatsAppHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => mark(c, "RECORDADO")}
                  className={buttonVariants({ variant: "outline", size: "sm", className: "h-9" })}
                >
                  Recordar por WhatsApp
                </a>
              )}
            </div>
          </div>
          <p className="whitespace-pre-line rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">{c.message}</p>
        </div>
      ))}
    </div>
  );
}
