"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { saveChecklist, setChecklistActive } from "@/actions/checklists";
import { withActionErrors } from "@/lib/action-result";
import { CHECKLIST_FREQUENCIES, CHECKLIST_NAME_MAX, type ChecklistFrequency } from "@/lib/checklists-shared";
import { cn } from "@/lib/utils";

const save = withActionErrors(saveChecklist);
const setActive = withActionErrors(setChecklistActive);

type HistoryRow = { periodKey: string; label: string; done: number; total: number; complete: boolean; people: string[] };
type AdminList = {
  id: string;
  name: string;
  frequency: ChecklistFrequency;
  isActive: boolean;
  items: string[];
  history: HistoryRow[];
};

function Form({
  initial,
  onDone,
}: {
  initial: { id: string | null; name: string; frequency: ChecklistFrequency; items: string };
  onDone: () => void;
}) {
  const router = useRouter();
  const notify = useToast();
  const [name, setName] = useState(initial.name);
  const [frequency, setFrequency] = useState<ChecklistFrequency>(initial.frequency);
  const [items, setItems] = useState(initial.items);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const prefix = initial.id ?? "nueva";

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      try {
        await save({ id: initial.id, name, frequency, items });
        notify(initial.id ? "Lista guardada." : "Lista creada.");
        onDone();
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo guardar.");
      }
    });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3" aria-label={initial.id ? `Editar ${initial.name}` : "Nueva lista"}>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1">
          <label htmlFor={`${prefix}-nombre`} className="text-sm font-medium">
            Nombre
          </label>
          <Input id={`${prefix}-nombre`} maxLength={CHECKLIST_NAME_MAX} value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor={`${prefix}-frecuencia`} className="text-sm font-medium">
            Se reinicia
          </label>
          <select
            id={`${prefix}-frecuencia`}
            className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            value={frequency}
            onChange={(e) => setFrequency(e.target.value as ChecklistFrequency)}
          >
            {(Object.keys(CHECKLIST_FREQUENCIES) as ChecklistFrequency[]).map((f) => (
              <option key={f} value={f}>
                {CHECKLIST_FREQUENCIES[f]}
                {f === "SEMANAL" ? " (los lunes)" : ""}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor={`${prefix}-puntos`} className="text-sm font-medium">
          Puntos (uno por renglón)
        </label>
        <Textarea id={`${prefix}-puntos`} rows={6} value={items} onChange={(e) => setItems(e.target.value)} />
        <p className="text-xs text-muted-foreground">Un punto que dejas igual conserva su historial; uno que quitas deja de aparecer.</p>
      </div>
      {error && <Alert variant="error">{error}</Alert>}
      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Guardando…" : "Guardar"}
        </Button>
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancelar
        </Button>
      </div>
    </form>
  );
}

function ListCard({ list }: { list: AdminList }) {
  const router = useRouter();
  const notify = useToast();
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function toggleActive() {
    setError(null);
    startTransition(async () => {
      try {
        await setActive({ id: list.id, active: !list.isActive });
        notify(list.isActive ? "Lista apagada." : "Lista encendida.");
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo guardar.");
      }
    });
  }

  return (
    <Card data-testid={`checklist-admin-${list.id}`} className={cn(!list.isActive && "opacity-70")}>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2 space-y-0">
        <div>
          <CardTitle>{list.name}</CardTitle>
          <p className="text-sm text-muted-foreground">
            {CHECKLIST_FREQUENCIES[list.frequency]} · {list.items.length} punto{list.items.length === 1 ? "" : "s"}
            {!list.isActive && " · apagada"}
          </p>
        </div>
        {!editing && (
          <div className="flex gap-2">
            <Button type="button" variant="outline" size="sm" className="h-9" onClick={() => setEditing(true)}>
              Editar
            </Button>
            <Button type="button" variant="ghost" size="sm" className="h-9" disabled={pending} onClick={toggleActive}>
              {list.isActive ? "Apagar" : "Encender"}
            </Button>
          </div>
        )}
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {error && <Alert variant="error">{error}</Alert>}
        {editing ? (
          <Form
            initial={{ id: list.id, name: list.name, frequency: list.frequency, items: list.items.join("\n") }}
            onDone={() => setEditing(false)}
          />
        ) : (
          <>
            <ol className="list-decimal pl-5 text-sm">
              {list.items.map((label) => (
                <li key={label}>{label}</li>
              ))}
            </ol>
            <div className="overflow-x-auto">
              <table className="w-full text-sm" aria-label={`Historial de ${list.name}`}>
                <thead className="text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="py-1 font-normal">{list.frequency === "SEMANAL" ? "Semana" : "Día"}</th>
                    <th className="py-1 text-right font-normal">Hecho</th>
                    <th className="py-1 pl-3 font-normal">Quién</th>
                  </tr>
                </thead>
                <tbody>
                  {list.history.map((h) => (
                    <tr key={h.periodKey} className="border-t border-border">
                      <td className="py-1.5 first-letter:uppercase">{h.label}</td>
                      <td
                        className={cn(
                          "py-1.5 text-right tabular-nums",
                          h.complete ? "text-emerald-700" : h.done === 0 ? "text-red-700" : "text-amber-700"
                        )}
                      >
                        {h.done} de {h.total}
                      </td>
                      <td className="py-1.5 pl-3 text-muted-foreground">{h.people.join(", ") || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}

export function ChecklistEditor({ lists }: { lists: AdminList[] }) {
  const [creating, setCreating] = useState(false);
  return (
    <div className="flex flex-col gap-4">
      {creating ? (
        <Card>
          <CardHeader>
            <CardTitle>Nueva lista</CardTitle>
          </CardHeader>
          <CardContent>
            <Form initial={{ id: null, name: "", frequency: "DIARIA", items: "" }} onDone={() => setCreating(false)} />
          </CardContent>
        </Card>
      ) : (
        <div>
          <Button type="button" onClick={() => setCreating(true)}>
            Nueva lista
          </Button>
        </div>
      )}
      {lists.map((l) => (
        <ListCard key={l.id} list={l} />
      ))}
    </div>
  );
}
