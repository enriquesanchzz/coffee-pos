"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2 } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { setChecklistItemChecked } from "@/actions/checklists";
import { withActionErrors } from "@/lib/action-result";
import { progress } from "@/lib/checklists-shared";
import { formatTime } from "@/lib/time";
import { cn } from "@/lib/utils";
import type { TodayChecklist } from "@/lib/checklists";

const toggle = withActionErrors(setChecklistItemChecked);

function ChecklistCard({ employeeId, list }: { employeeId: string; list: TodayChecklist }) {
  const router = useRouter();
  // Marcas optimistas mientras se guarda.
  const [pending, setPending] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  // La marca optimista se queda hasta que el servidor la confirma (si se
  // quitara al terminar de guardar, la casilla parpadearía al valor viejo
  // mientras llega el refresco).
  useEffect(() => {
    setPending((prev) => {
      const next = { ...prev };
      let changed = false;
      for (const i of list.items) {
        if (next[i.id] !== undefined && next[i.id] === !!i.checkedBy) {
          delete next[i.id];
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [list]);

  const isChecked = (id: string, saved: boolean) => pending[id] ?? saved;
  const items = list.items.map((i) => ({ ...i, checked: isChecked(i.id, !!i.checkedBy) }));
  const p = progress(items.length, items.filter((i) => i.checked).length);

  function onToggle(itemId: string, checked: boolean) {
    setError(null);
    setPending((prev) => ({ ...prev, [itemId]: checked }));
    startTransition(async () => {
      try {
        await toggle({ employeeId, itemId, checked });
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo guardar.");
        setPending((prev) => {
          const next = { ...prev };
          delete next[itemId];
          return next;
        });
      }
    });
  }

  return (
    <Card data-testid={`checklist-${list.id}`}>
      <CardHeader className="gap-2">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <CardTitle className="flex items-center gap-2">
            {p.complete && <CheckCircle2 className="h-5 w-5 text-emerald-600" aria-hidden="true" />}
            {list.name}
          </CardTitle>
          <span className="text-sm text-muted-foreground">{list.periodLabel}</span>
        </div>
        <div className="flex items-center gap-3">
          <div
            className="h-2 flex-1 overflow-hidden rounded-full bg-muted"
            role="progressbar"
            aria-label={`Avance de ${list.name}`}
            aria-valuemin={0}
            aria-valuemax={p.total}
            aria-valuenow={p.done}
          >
            <div className={cn("h-full rounded-full", p.complete ? "bg-emerald-600" : "bg-primary")} style={{ width: `${p.percent}%` }} />
          </div>
          <span className="text-sm tabular-nums" data-testid="checklist-avance">
            {p.done} de {p.total}
          </span>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-1">
        {error && <Alert variant="error">{error}</Alert>}
        <ul className="flex flex-col">
          {items.map((i) => (
            <li key={i.id}>
              <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-md px-2 py-2 hover:bg-muted">
                <input
                  type="checkbox"
                  className="mt-0.5 h-5 w-5 flex-shrink-0"
                  checked={i.checked}
                  onChange={(e) => onToggle(i.id, e.target.checked)}
                />
                <span className="flex min-w-0 flex-col">
                  <span className={cn(i.checked && "text-muted-foreground line-through")}>{i.label}</span>
                  {i.checked && i.checkedBy && i.checkedAt && pending[i.id] === undefined && (
                    <span className="text-xs text-muted-foreground">
                      {i.checkedBy} · {formatTime(i.checkedAt, { hour: "numeric", minute: "2-digit" })}
                    </span>
                  )}
                </span>
              </label>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

export function ChecklistBoard({ employeeId, lists }: { employeeId: string; lists: TodayChecklist[] }) {
  if (lists.length === 0) {
    return <p className="text-sm text-muted-foreground">No hay listas activas. Un administrador puede crearlas en Administración → Checklists.</p>;
  }
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {lists.map((l) => (
        <ChecklistCard key={l.id} employeeId={employeeId} list={l} />
      ))}
    </div>
  );
}
