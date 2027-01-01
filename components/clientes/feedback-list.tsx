"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button, buttonVariants } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/components/ui/toast";
import { updateFeedback } from "@/actions/feedback";
import { withActionErrors } from "@/lib/action-result";
import {
  FEEDBACK_KINDS,
  FEEDBACK_NOTE_MAX,
  FEEDBACK_STATUSES,
  FEEDBACK_TOPICS,
  type FeedbackKind,
  type FeedbackStatus,
  type FeedbackTopic,
} from "@/lib/feedback-shared";
import { formatDateTime } from "@/lib/time";
import { cn } from "@/lib/utils";

const update = withActionErrors(updateFeedback);

export type FeedbackItem = {
  id: string;
  kind: FeedbackKind;
  topic: FeedbackTopic;
  status: FeedbackStatus;
  message: string;
  name: string | null;
  phone: string | null;
  orderFolio: string | null;
  customer: { id: string; name: string } | null;
  internalNote: string | null;
  attendedByName: string | null;
  createdAt: string;
  resolvedAt: string | null;
  whatsAppHref: string | null;
};

const KIND_CLASS: Record<FeedbackKind, string> = {
  QUEJA: "bg-destructive/10 text-foreground",
  SUGERENCIA: "bg-muted text-foreground",
  FELICITACION: "bg-success-muted text-foreground",
};

function FeedbackCard({ item }: { item: FeedbackItem }) {
  const router = useRouter();
  const notify = useToast();
  const [note, setNote] = useState(item.internalNote ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function save(status: FeedbackStatus) {
    setError(null);
    startTransition(async () => {
      try {
        await update({ id: item.id, status, internalNote: note });
        notify(status === "RESUELTO" ? "Marcado como resuelto." : status === "EN_PROCESO" ? "Marcado en proceso." : "Guardado.");
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo guardar.");
      }
    });
  }

  const noteId = `buzon-nota-${item.id}`;
  return (
    <li className="flex flex-col gap-3 rounded-2xl bg-card p-4 text-base" data-testid={`buzon-${item.id}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2">
            <span className={cn("rounded-full px-3 py-1 text-sm font-semibold", KIND_CLASS[item.kind])}>{FEEDBACK_KINDS[item.kind]}</span>
            <span className="font-medium">{FEEDBACK_TOPICS[item.topic]}</span>
            <span className="text-sm text-muted-foreground">· {FEEDBACK_STATUSES[item.status]}</span>
          </p>
          <p className="text-sm text-muted-foreground">
            {formatDateTime(item.createdAt)} ·{" "}
            {item.customer ? (
              <Link href={`/clientes/${item.customer.id}`} className="underline underline-offset-2">
                {item.name ?? item.customer.name}
              </Link>
            ) : (
              (item.name ?? "Anónimo")
            )}
            {item.phone ? ` · ${item.phone}` : item.name ? "" : " · no dejó contacto"}
            {item.orderFolio && ` · pedido ${item.orderFolio}`}
          </p>
        </div>
        {item.whatsAppHref && (
          <a href={item.whatsAppHref} target="_blank" rel="noopener noreferrer" className={buttonVariants({ variant: "outline", className: "min-h-11 text-base" })}>
            Responder por WhatsApp
          </a>
        )}
      </div>
      <p className="whitespace-pre-line break-words rounded-2xl rounded-tl-sm bg-muted px-4 py-3">{item.message}</p>
      {item.status === "RESUELTO" ? (
        <p className="text-sm text-muted-foreground">
          Resuelto{item.resolvedAt ? ` el ${formatDateTime(item.resolvedAt)}` : ""}
          {item.attendedByName ? ` por ${item.attendedByName}` : ""}: {item.internalNote}
        </p>
      ) : (
        <div className="flex flex-col gap-2">
          <label htmlFor={noteId} className="text-sm font-medium">
            Qué se hizo
          </label>
          <Textarea id={noteId} rows={2} maxLength={FEEDBACK_NOTE_MAX} value={note} onChange={(e) => setNote(e.target.value)} />
          <div className="flex flex-wrap gap-2">
            {item.status === "NUEVO" && (
              <Button type="button" variant="outline" className="min-h-11" disabled={pending} onClick={() => save("EN_PROCESO")}>
                En proceso
              </Button>
            )}
            <Button type="button" className="min-h-11" disabled={pending} onClick={() => save("RESUELTO")}>
              Marcar resuelto
            </Button>
          </div>
        </div>
      )}
      {item.status === "RESUELTO" && (
        <div>
          <Button type="button" variant="ghost" className="min-h-11" disabled={pending} onClick={() => save("EN_PROCESO")}>
            Reabrir
          </Button>
        </div>
      )}
      {error && <Alert variant="error">{error}</Alert>}
    </li>
  );
}

export function FeedbackList({ items, emptyText }: { items: FeedbackItem[]; emptyText: string }) {
  if (items.length === 0) return <p className="rounded-2xl bg-card p-4 text-base text-muted-foreground">{emptyText}</p>;
  return (
    <ul className="grid items-start gap-3 lg:grid-cols-2" aria-label="Mensajes del buzón">
      {items.map((item) => (
        <FeedbackCard key={item.id} item={item} />
      ))}
    </ul>
  );
}
