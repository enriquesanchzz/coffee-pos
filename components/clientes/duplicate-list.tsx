"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useToast } from "@/components/ui/toast";
import {
  dismissDuplicatePair as dismissDuplicatePairAction,
  mergeCustomersAction as mergeCustomersActionRaw,
} from "@/actions/customer-cleanup";
import { withActionErrors } from "@/lib/action-result";
import { DUPLICATE_REASON_LABELS } from "@/lib/customer-cleanup-shared";
import type { DuplicatePairView, DuplicateSide } from "@/lib/customer-cleanup";

const mergeCustomersAction = withActionErrors(mergeCustomersActionRaw);
const dismissDuplicatePair = withActionErrors(dismissDuplicatePairAction);

function Side({ side, keep, onPick }: { side: DuplicateSide; keep: boolean; onPick: () => void }) {
  return (
    <label
      className={`flex flex-1 cursor-pointer flex-col gap-0.5 rounded-md border p-3 text-sm ${keep ? "border-primary bg-primary/5" : ""}`}
    >
      <span className="flex items-center gap-2">
        <input type="radio" checked={keep} onChange={onPick} aria-label={`Conservar a ${side.name}`} />
        <Link href={`/clientes/${side.id}`} className="font-medium underline-offset-2 hover:underline">
          {side.name}
        </Link>
      </span>
      <span className="text-xs text-muted-foreground">{side.phone ?? "sin teléfono"} · {side.email ?? "sin email"}</span>
      <span className="text-xs text-muted-foreground">
        {side.sales} compra{side.sales === 1 ? "" : "s"} · {side.points} pts · {side.pets} mascota{side.pets === 1 ? "" : "s"}
        {side.birthDate ? ` · cumple ${side.birthDate.slice(8, 10)}/${side.birthDate.slice(5, 7)}` : ""}
      </span>
      <span className="text-xs text-muted-foreground">Alta {side.createdAt.slice(0, 10)}</span>
      {keep ? <span className="text-xs font-medium text-primary">Se queda</span> : <span className="text-xs text-muted-foreground">Se junta en el otro</span>}
    </label>
  );
}

function PairCard({ pair }: { pair: DuplicatePairView }) {
  const router = useRouter();
  const notify = useToast();
  const [keepId, setKeepId] = useState(pair.a.id);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const keep = keepId === pair.a.id ? pair.a : pair.b;
  const drop = keepId === pair.a.id ? pair.b : pair.a;

  function merge() {
    setConfirm(false);
    setError(null);
    startTransition(async () => {
      try {
        const r = await mergeCustomersAction({ keepId: keep.id, dropId: drop.id });
        notify(`Listo: ${drop.name} quedó dentro de ${keep.name} (${r.sales} compra(s), ${r.points} pts).`);
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo fusionar.");
      }
    });
  }

  function dismiss() {
    setError(null);
    startTransition(async () => {
      try {
        await dismissDuplicatePair({ a: pair.a.id, b: pair.b.id });
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo guardar.");
      }
    });
  }

  return (
    <div className="flex flex-col gap-2 rounded-2xl border border-border p-4" data-testid="duplicate-pair">
      <p className="text-xs font-medium text-muted-foreground">{pair.reasons.map((r) => DUPLICATE_REASON_LABELS[r]).join(" · ")}</p>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Side side={pair.a} keep={keepId === pair.a.id} onPick={() => setKeepId(pair.a.id)} />
        <Side side={pair.b} keep={keepId === pair.b.id} onPick={() => setKeepId(pair.b.id)} />
      </div>
      {error ? <Alert variant="error">{error}</Alert> : null}
      <div className="flex flex-wrap gap-2">
        <Button className="min-h-11" onClick={() => setConfirm(true)} disabled={isPending}>
          Fusionar
        </Button>
        <Button className="min-h-11" variant="outline" onClick={dismiss} disabled={isPending}>
          No son la misma persona
        </Button>
      </div>
      <ConfirmDialog
        open={confirm}
        title="Fusionar clientes"
        message={
          <>
            Las compras, puntos, sellos, mascotas y cupones de <strong>{drop.name}</strong> pasan a <strong>{keep.name}</strong>, y se
            completan los datos que le falten. {drop.name} deja de aparecer. No se puede deshacer.
          </>
        }
        confirmLabel="Fusionar"
        destructive
        onConfirm={merge}
        onCancel={() => setConfirm(false)}
      />
    </div>
  );
}

export function DuplicateList({ pairs, total }: { pairs: DuplicatePairView[]; total: number }) {
  if (pairs.length === 0) return <p className="text-sm text-muted-foreground">No se encontraron posibles duplicados.</p>;
  return (
    <div className="flex flex-col gap-3">
      {total > pairs.length ? (
        <p className="text-xs text-muted-foreground">
          Se muestran {pairs.length} de {total}; al fusionar aparecen los siguientes.
        </p>
      ) : null}
      {pairs.map((pair) => (
        <PairCard key={`${pair.a.id}|${pair.b.id}`} pair={pair} />
      ))}
    </div>
  );
}
