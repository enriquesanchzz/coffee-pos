"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useToast } from "@/components/ui/toast";
import {
  deleteResolvedSystemErrors as deleteResolvedAction,
  resolveSystemErrors as resolveAction,
  testSystemErrorLog,
} from "@/actions/system-errors";
import { withActionErrors } from "@/lib/action-result";
import { ERROR_SOURCES, timesLabel } from "@/lib/error-log-shared";
import { formatDateTime } from "@/lib/time";
import type { ErrorStatus, SystemErrorRow } from "@/lib/error-log";

const resolveSystemErrors = withActionErrors(resolveAction);
const deleteResolvedSystemErrors = withActionErrors(deleteResolvedAction);

export function SystemErrorList({ items, status, resolvedTotal }: { items: SystemErrorRow[]; status: ErrorStatus; resolvedTotal: number }) {
  const router = useRouter();
  const notify = useToast();
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [isPending, startTransition] = useTransition();
  const pendingIds = items.filter((i) => !i.resolvedAt).map((i) => i.id);

  function run(fn: () => Promise<string>) {
    setError(null);
    startTransition(async () => {
      try {
        notify(await fn());
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo completar.");
      }
    });
  }

  function resolve(ids: string[]) {
    run(async () => {
      const { count } = await resolveSystemErrors({ ids });
      return count === 1 ? "Error marcado como resuelto." : `${count} errores marcados como resueltos.`;
    });
  }

  function test() {
    run(async () => {
      // La acción falla a propósito: el error pasa por el mismo camino que
      // uno real. Se espera un momento a que se guarde.
      await testSystemErrorLog();
      await new Promise((r) => setTimeout(r, 800));
      return "Se provocó un error de prueba: debe aparecer en la lista como «Prueba del registro de errores».";
    });
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        {pendingIds.length > 1 ? (
          <Button size="sm" variant="outline" disabled={isPending} onClick={() => resolve(pendingIds)}>
            Marcar todos como resueltos
          </Button>
        ) : null}
        {resolvedTotal > 0 && status !== "pendientes" ? (
          <Button size="sm" variant="outline" disabled={isPending} onClick={() => setConfirmDelete(true)}>
            Borrar resueltos
          </Button>
        ) : null}
        <Button size="sm" variant="ghost" disabled={isPending} onClick={test}>
          Probar el registro
        </Button>
      </div>
      {error ? <Alert variant="error">{error}</Alert> : null}

      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {status === "pendientes" ? "No hay errores pendientes. Todo bien." : "No hay errores con estos filtros."}
        </p>
      ) : (
        <ul className="flex flex-col divide-y rounded-lg border">
          {items.map((item) => (
            <li key={item.id} className="flex flex-col gap-1 p-3 text-sm" data-testid="system-error">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex min-w-0 flex-col gap-0.5">
                  <p className="flex flex-wrap items-center gap-2">
                    <Badge variant="secondary">{ERROR_SOURCES[item.source]}</Badge>
                    {item.context ? <span className="font-mono text-xs text-muted-foreground">{item.context}</span> : null}
                    <span className="text-xs font-medium">{timesLabel(item.count)}</span>
                    {item.resolvedAt ? <Badge variant="outline">Resuelto</Badge> : null}
                  </p>
                  <p className="break-words font-medium">{item.message}</p>
                  <p className="text-xs text-muted-foreground">
                    {item.count > 1 ? `Primera vez ${formatDateTime(new Date(item.firstSeenAt))} · última ` : "Pasó "}
                    {formatDateTime(new Date(item.lastSeenAt))}
                    {item.path ? ` · en ${item.path}` : ""}
                    {item.resolvedAt ? ` · resuelto ${formatDateTime(new Date(item.resolvedAt))}${item.resolvedBy ? ` por ${item.resolvedBy}` : ""}` : ""}
                  </p>
                </div>
                {!item.resolvedAt ? (
                  <Button size="sm" variant="outline" disabled={isPending} onClick={() => resolve([item.id])} aria-label={`Marcar como resuelto: ${item.message}`}>
                    Resuelto
                  </Button>
                ) : null}
              </div>
              {item.stack ? (
                <details className="text-xs">
                  <summary className="cursor-pointer text-muted-foreground">Detalle técnico</summary>
                  <pre className="mt-1 max-h-64 overflow-auto whitespace-pre-wrap break-all rounded bg-muted/50 p-2 font-mono">{item.stack}</pre>
                </details>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={confirmDelete}
        title="Borrar resueltos"
        message={`Se borran ${resolvedTotal} error${resolvedTotal === 1 ? "" : "es"} resuelto${resolvedTotal === 1 ? "" : "s"} del registro.`}
        confirmLabel="Borrar"
        destructive
        onConfirm={() => {
          setConfirmDelete(false);
          run(async () => {
            const { count } = await deleteResolvedSystemErrors();
            return `Se borraron ${count} error${count === 1 ? "" : "es"} resuelto${count === 1 ? "" : "s"}.`;
          });
        }}
        onCancel={() => setConfirmDelete(false)}
      />
    </div>
  );
}
