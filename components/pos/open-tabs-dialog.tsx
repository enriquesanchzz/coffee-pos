"use client";

import { useEffect, useState, useTransition } from "react";
import { Alert } from "@/components/ui/alert";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { formatCurrency, pluralize } from "@/lib/utils";
import { listOpenTabs as listOpenTabsAction, type OpenTabSummary } from "@/actions/pos";
import { useCartStore } from "./cart-store";
import { withActionErrors } from "@/lib/action-result";

// Ver lib/action-result.ts: convierte {__actionError} de vuelta en Error.
const listOpenTabs = withActionErrors(listOpenTabsAction);

// Etiqueta de cada cuenta en espera — Mesa sigue usando su número; Para
// llevar/A domicilio usan la referencia libre que capturó el cajero
// (D7, "mistake recovery": antes solo Mesa se podía pausar).
export function tabLabel(tab: OpenTabSummary): string {
  if (tab.orderType === "CONSUMO_LOCAL") return `Mesa ${tab.tableNumber}`;
  const kind = tab.orderType === "DOMICILIO" ? "A domicilio" : "Para llevar";
  return tab.tableNumber ? `${kind} — ${tab.tableNumber}` : kind;
}

// Carga la cuenta en la columna: su tipo de orden, mesa/referencia y (por el
// id activo, ver PosWorkspace) sus productos y su cliente.
function resumeTab(tab: OpenTabSummary) {
  const cart = useCartStore.getState();
  cart.setOrderType(tab.orderType);
  cart.setTableNumber(tab.tableNumber ?? "");
  cart.setActiveTabId(tab.id);
}

const LISTED_TABS = 4;

// Cuentas en espera al inicio de la columna cuando la cuenta está vacía: un
// toque retoma. Con muchas, las primeras (las más antiguas) y el resto en el
// diálogo.
export function HeldTabsList({ tabs, onShowAll }: { tabs: OpenTabSummary[]; onShowAll: () => void }) {
  if (tabs.length === 0) return null;
  return (
    <section aria-label="En espera" data-testid="cuentas-en-espera" className="flex flex-col gap-2">
      {tabs.slice(0, LISTED_TABS).map((tab) => {
        const name = tab.customerName && tab.customerName !== tab.tableNumber ? ` · ${tab.customerName}` : "";
        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => resumeTab(tab)}
            className="flex min-h-12 w-full items-center justify-between gap-3 rounded-xl bg-primary/10 px-4 py-2 text-left text-base hover:bg-primary/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
          >
            <span className="min-w-0 break-words">
              {tabLabel(tab)}
              {name} · <span className="tabular-nums">{formatCurrency(tab.total)}</span>
            </span>
            <span className="flex-shrink-0 font-semibold underline underline-offset-4">Retomar</span>
          </button>
        );
      })}
      {tabs.length > LISTED_TABS && (
        <Button type="button" variant="ghost" className="h-11" onClick={onShowAll}>
          Ver las {tabs.length} en espera
        </Button>
      )}
    </section>
  );
}

// Lista de cuentas dejadas en espera (cualquier tipo de orden) — retomar
// una carga su tipo de orden, mesa/referencia y cliente en el carrito
// para seguir agregando productos o cobrarla.
export function OpenTabsDialog({
  open,
  onOpenChange,
  branchId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  branchId: string;
}) {
  const [tabs, setTabs] = useState<OpenTabSummary[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    if (!open) return;
    setError(null);
    startTransition(async () => {
      try {
        setTabs(await listOpenTabs(branchId));
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudieron cargar las cuentas en espera.");
      }
    });
  }, [open, branchId]);

  function handleResume(tab: OpenTabSummary) {
    resumeTab(tab);
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Cuentas en espera">
      <div className="flex flex-col gap-3">
        {isPending && <p className="text-sm text-muted-foreground">Cargando…</p>}
        {error && <Alert variant="error">{error}</Alert>}
        {!isPending && !error && tabs.length === 0 && (
          <p className="text-sm text-muted-foreground">No hay cuentas en espera por ahora.</p>
        )}
        <ul className="flex flex-col gap-2">
          {tabs.map((tab) => (
            <li key={tab.id} className="flex items-center justify-between rounded-md border border-border p-3">
              <div>
                <p className="text-sm font-medium">
                  {tabLabel(tab)}
                  {tab.customerName && ` · ${tab.customerName}`}
                </p>
                <p className="text-xs text-muted-foreground">
                  {pluralize(tab.itemCount, "producto")} · {formatCurrency(tab.total)}
                </p>
              </div>
              <div className="flex flex-shrink-0 items-center gap-2">
                <a
                  href={`/pos/cuenta/${tab.id}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex h-11 items-center rounded-md border border-border px-3 text-sm hover:bg-muted"
                >
                  Imprimir cuenta
                </a>
                <Button className="h-11" onClick={() => handleResume(tab)}>
                  Retomar
                </Button>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </Dialog>
  );
}
