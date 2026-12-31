"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useToast } from "@/components/ui/toast";
import { deleteFromTrashForever as deleteForeverAction, restoreFromTrash as restoreAction } from "@/actions/trash";
import { withActionErrors } from "@/lib/action-result";
import { countByKind, daysLeftLabel, TRASH_KINDS, type TrashKind } from "@/lib/trash-shared";
import { formatDateTime } from "@/lib/time";
import type { TrashListItem } from "@/lib/trash";

const restoreFromTrash = withActionErrors(restoreAction);
const deleteFromTrashForever = withActionErrors(deleteForeverAction);

export function TrashList({ items }: { items: TrashListItem[] }) {
  const router = useRouter();
  const notify = useToast();
  const [kind, setKind] = useState<TrashKind | "TODO">("TODO");
  const [forever, setForever] = useState<TrashListItem | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [restored, setRestored] = useState<{ label: string; href: string } | null>(null);
  const [isPending, startTransition] = useTransition();
  const counts = countByKind(items);
  const visible = kind === "TODO" ? items : items.filter((i) => i.kind === kind);

  function restore(item: TrashListItem) {
    setError(null);
    startTransition(async () => {
      try {
        const r = await restoreFromTrash({ id: item.id });
        setRestored({ label: r.label, href: r.href });
        notify(`${r.label} se restauró.`);
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo restaurar.");
      }
    });
  }

  function purge(item: TrashListItem) {
    setForever(null);
    setError(null);
    startTransition(async () => {
      try {
        await deleteFromTrashForever({ id: item.id });
        notify(`${item.label} se borró para siempre.`);
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo borrar.");
      }
    });
  }

  // Los avisos van en los dos casos: al restaurar lo último que quedaba, la
  // lista se vacía y "Ver" tiene que seguir ahí.
  const messages = (
    <>
      {error ? <Alert variant="error">{error}</Alert> : null}
      {restored ? (
        <Alert variant="success">
          {restored.label} se restauró.{" "}
          <Link href={restored.href} className="underline underline-offset-2">
            Ver
          </Link>
        </Alert>
      ) : null}
    </>
  );

  if (items.length === 0) {
    return (
      <div className="flex flex-col gap-3">
        {messages}
        <p className="text-sm text-muted-foreground">La papelera está vacía.</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <nav aria-label="Filtrar por tipo" className="flex flex-wrap gap-1 text-xs">
        {(["TODO", ...Object.keys(TRASH_KINDS)] as (TrashKind | "TODO")[])
          .filter((k) => k === "TODO" || counts[k as TrashKind] > 0)
          .map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={kind === k}
              onClick={() => setKind(k)}
              className={`rounded-full border px-2 py-0.5 ${kind === k ? "bg-foreground text-background" : "hover:bg-muted"}`}
            >
              {k === "TODO" ? `Todo · ${items.length}` : `${TRASH_KINDS[k as TrashKind]} · ${counts[k as TrashKind]}`}
            </button>
          ))}
      </nav>
      {messages}
      <ul className="flex flex-col divide-y rounded-lg border">
        {visible.map((item) => (
          <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm" data-testid="trash-item">
            <div className="flex min-w-0 flex-col gap-0.5">
              <p className="flex items-center gap-2">
                <Badge variant="secondary">{item.kindLabel}</Badge>
                <span className="font-medium">{item.label}</span>
              </p>
              <p className="text-xs text-muted-foreground">
                {item.detail ? `${item.detail} · ` : ""}
                Borrado {formatDateTime(new Date(item.deletedAt))}
                {item.deletedBy ? ` por ${item.deletedBy}` : ""} · {daysLeftLabel(new Date(item.expiresAt))}
              </p>
            </div>
            <div className="flex gap-2">
              <Button size="sm" onClick={() => restore(item)} disabled={isPending} aria-label={`Restaurar ${item.label}`}>
                Restaurar
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setForever(item)} disabled={isPending} aria-label={`Borrar para siempre ${item.label}`}>
                Borrar para siempre
              </Button>
            </div>
          </li>
        ))}
      </ul>
      <ConfirmDialog
        open={forever !== null}
        title="Borrar para siempre"
        message={forever ? `${forever.label} se borra y ya no se podrá recuperar.` : ""}
        confirmLabel="Borrar para siempre"
        destructive
        onConfirm={() => forever && purge(forever)}
        onCancel={() => setForever(null)}
      />
    </div>
  );
}
