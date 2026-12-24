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
        {tags.length === 0 ? <span className="text-sm text-muted-foreground">Sin etiquetas.</span> : null}
        {tags.map((tag) => (
          <span key={tag} className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs">
            {tag}
            <button
              type="button"
              className="text-muted-foreground hover:text-foreground"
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
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (draft.trim()) save([...tags, ...draft.split(",")]);
        }}
      >
        <Input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="ej. mayoreo, vecino" aria-label="Nueva etiqueta" />
        <Button type="submit" variant="outline" disabled={isPending || !draft.trim()}>
          Agregar etiqueta
        </Button>
      </form>
      {suggestions.length > 0 ? (
        <div className="flex flex-wrap gap-1 text-xs">
          <span className="text-muted-foreground">Usadas:</span>
          {suggestions.map((tag) => (
            <button key={tag} type="button" className="rounded-full border px-2 py-0.5 hover:bg-muted" disabled={isPending} onClick={() => save([...tags, tag])}>
              + {tag}
            </button>
          ))}
        </div>
      ) : null}
      {error ? <Alert variant="error">{error}</Alert> : null}
    </div>
  );
}
