"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { EmptyState } from "@/components/layout/module-screen";
import { Alert } from "@/components/ui/alert";
import { setChecklistItemChecked } from "@/actions/checklists";
import { withActionErrors } from "@/lib/action-result";
import { progress } from "@/lib/checklists-shared";
import { formatTime } from "@/lib/time";
import { cn } from "@/lib/utils";
import type { TodayChecklist } from "@/lib/checklists";

const toggle = withActionErrors(setChecklistItemChecked);

const progressText = (p: ReturnType<typeof progress>) => (p.complete ? "Completa" : `${p.done} de ${p.total}`);

// Tablet: todas las listas a la vez, en columnas. Celular: una a la vez, con
// su avance en los botones de arriba.
export function ChecklistBoard({ employeeId, lists }: { employeeId: string; lists: TodayChecklist[] }) {
  const router = useRouter();
  const [activeId, setActiveId] = useState(lists[0]?.id);
  // Marcas optimistas mientras se guarda.
  const [pending, setPending] = useState<Record<string, boolean>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [, startTransition] = useTransition();

  // La marca optimista se queda hasta que el servidor la confirma (si se
  // quitara al terminar de guardar, la casilla parpadearía al valor viejo
  // mientras llega el refresco).
  useEffect(() => {
    setPending((prev) => {
      const next = { ...prev };
      let changed = false;
      for (const i of lists.flatMap((l) => l.items)) {
        if (next[i.id] !== undefined && next[i.id] === !!i.checkedBy) {
          delete next[i.id];
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [lists]);

  function onToggle(listId: string, itemId: string, checked: boolean) {
    setErrors((prev) => ({ ...prev, [listId]: "" }));
    setPending((prev) => ({ ...prev, [itemId]: checked }));
    startTransition(async () => {
      try {
        await toggle({ employeeId, itemId, checked });
        router.refresh();
      } catch (err) {
        setErrors((prev) => ({ ...prev, [listId]: err instanceof Error ? err.message : "No se pudo guardar." }));
        setPending((prev) => {
          const next = { ...prev };
          delete next[itemId];
          return next;
        });
      }
    });
  }

  if (lists.length === 0) return <EmptyState title="Sin listas activas" text="Un administrador puede crearlas en Administración → Checklists." />;

  const rows = lists.map((l) => {
    const items = l.items.map((i) => ({ ...i, checked: pending[i.id] ?? !!i.checkedBy }));
    return { ...l, items, progress: progress(items.length, items.filter((i) => i.checked).length) };
  });
  const active = rows.find((l) => l.id === activeId) ?? rows[0];

  return (
    <>
      {rows.length > 1 && (
        <div role="group" aria-label="Listas" className="-mx-4 flex flex-shrink-0 gap-2 overflow-x-auto px-4 py-1 md:hidden">
          {rows.map((l) => (
            <button
              key={l.id}
              type="button"
              aria-pressed={l.id === active.id}
              onClick={() => setActiveId(l.id)}
              className={cn(
                "flex min-h-14 min-w-28 max-w-52 flex-1 flex-shrink-0 flex-col items-center justify-center rounded-2xl border px-3 text-base font-semibold leading-5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2",
                l.id === active.id ? "border-primary bg-primary text-primary-foreground dark:border-foreground" : "border-border bg-card"
              )}
            >
              <span className="line-clamp-2 break-words">{l.name}</span>
              <span className="text-sm font-normal tabular-nums">{progressText(l.progress)}</span>
            </button>
          ))}
        </div>
      )}
      <div className="grid items-start gap-4 max-md:pt-3 md:grid-cols-[repeat(auto-fit,minmax(18rem,1fr))]">
        {rows.map((l) => (
          <section
            key={l.id}
            aria-labelledby={`lista-${l.id}`}
            data-testid={`checklist-${l.id}`}
            className={cn("rounded-2xl p-4", l.progress.complete ? "bg-success-muted" : "bg-card", l.id !== active.id && "max-md:hidden")}
          >
            <div className="flex items-baseline justify-between gap-3">
              <h2 id={`lista-${l.id}`} className="min-w-0 break-words text-lg font-semibold">
                {l.name}
              </h2>
              <span className="flex-shrink-0 text-base font-medium tabular-nums" data-testid="checklist-avance">
                {progressText(l.progress)}
              </span>
            </div>
            <p className="text-sm text-muted-foreground">{l.periodLabel}</p>
            <div
              className="mt-3 h-2 overflow-hidden rounded-full bg-muted"
              role="progressbar"
              aria-label={`Avance de ${l.name}`}
              aria-valuemin={0}
              aria-valuemax={l.progress.total}
              aria-valuenow={l.progress.done}
            >
              <div
                className={cn("h-full rounded-full", l.progress.complete ? "bg-success" : "bg-nav-active")}
                style={{ width: `${l.progress.percent}%` }}
              />
            </div>
            {errors[l.id] && (
              <Alert variant="error" className="mt-3">
                {errors[l.id]}
              </Alert>
            )}
            <ul className="mt-2 flex flex-col">
              {l.items.map((i) => (
                <li key={i.id}>
                  <label className="-mx-2 flex min-h-14 cursor-pointer items-center gap-3 rounded-xl px-2 py-2 text-base hover:bg-muted">
                    <input
                      type="checkbox"
                      className="!h-7 !w-7 flex-shrink-0"
                      checked={i.checked}
                      onChange={(e) => onToggle(l.id, i.id, e.target.checked)}
                    />
                    <span className="flex min-w-0 flex-col">
                      <span className={cn("break-words", i.checked && "text-muted-foreground line-through")}>{i.label}</span>
                      {i.checked && i.checkedBy && i.checkedAt && pending[i.id] === undefined && (
                        <span className="text-sm text-muted-foreground">
                          {i.checkedBy} · {formatTime(i.checkedAt, { hour: "numeric", minute: "2-digit" })}
                        </span>
                      )}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </>
  );
}
