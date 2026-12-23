"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button, buttonVariants } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";
import { useToast } from "@/components/ui/toast";
import { resolveStockAlert as resolveStockAlertAction } from "@/actions/stock-alerts";
import { withActionErrors } from "@/lib/action-result";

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
    <div className="flex flex-col divide-y">
      {error && <Alert variant="error">{error}</Alert>}
      {visible.length === 0 && <p className="py-2 text-sm text-muted-foreground">Nadie está esperando algo que ya llegó.</p>}
      {visible.map((a) => (
        <div key={a.id} className="flex flex-col gap-2 py-3 text-sm" data-testid="avisame-row">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="font-medium">
                {a.customerId ? (
                  <Link href={`/clientes/${a.customerId}`} className="hover:underline">
                    {a.name}
                  </Link>
                ) : (
                  a.name
                )}
                <span className="font-normal text-muted-foreground"> · {a.phone}</span>
              </p>
              <p className="text-xs text-muted-foreground">
                {a.label} · lo pidió {a.since}
              </p>
            </div>
            <div className="flex shrink-0 gap-2">
              <Button type="button" variant="ghost" size="sm" className="h-9" onClick={() => mark(a, "QUITADO")}>
                Quitar
              </Button>
              {a.whatsAppHref && (
                <a
                  href={a.whatsAppHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => mark(a, "AVISADO")}
                  className={buttonVariants({ variant: "outline", size: "sm", className: "h-9" })}
                >
                  Avisar por WhatsApp
                </a>
              )}
            </div>
          </div>
          <p className="whitespace-pre-line rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">{a.message}</p>
        </div>
      ))}
    </div>
  );
}
