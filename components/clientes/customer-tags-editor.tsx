"use client";

import { useState, useTransition } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { setCustomerTags as setCustomerTagsAction } from "@/actions/customer-cleanup";
import { withActionErrors } from "@/lib/action-result";

const setCustomerTags = withActionErrors(setCustomerTagsAction);

export function CustomerTagsEditor({ customerId, initial, known }: { customerId: string; initial: string[]; known: string[] }) {
  const notify = useToast();
  const [tags, setTags] = useState(initial);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function save(next: string[]) {
    setError(null);
    startTransition(async () => {
      try {
        setTags(await setCustomerTags({ customerId, tags: next.join(",") }));
        setDraft("");
        notify("Etiquetas guardadas.");
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudieron guardar las etiquetas.");
      }
    });
  }

  const suggestions = known.filter((t) => !tags.includes(t)).slice(0, 8);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-1" data-testid="customer-tags">
        {tags.length === 0 ? <span className="text-base text-muted-foreground">Sin etiquetas.</span> : null}
        {tags.map((tag) => (
          <span key={tag} className="inline-flex items-center rounded-full bg-muted pl-3 text-base">
            {tag}
            <button
              type="button"
              className="flex h-11 w-11 items-center justify-center rounded-full hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              aria-label={`Quitar etiqueta ${tag}`}
              disabled={isPending}
              onClick={() => save(tags.filter((t) => t !== tag))}
            >
              ×
            </button>
          </span>
        ))}
      </div>
      <form
        className="flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (draft.trim()) save([...tags, ...draft.split(",")]);
        }}
      >
        <Input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="ej. mayoreo, vecino" aria-label="Nueva etiqueta" className="h-11 min-w-40 flex-1" />
        <Button type="submit" variant="outline" className="min-h-11" disabled={isPending || !draft.trim()}>
          Agregar etiqueta
        </Button>
      </form>
      {suggestions.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">Usadas:</span>
          {suggestions.map((tag) => (
            <button key={tag} type="button" className="min-h-11 rounded-full border border-border px-4 hover:bg-muted" disabled={isPending} onClick={() => save([...tags, tag])}>
              + {tag}
            </button>
          ))}
        </div>
      ) : null}
      {error ? <Alert variant="error">{error}</Alert> : null}
    </div>
  );
}
