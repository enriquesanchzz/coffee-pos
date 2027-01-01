"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Star } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { followUpSurveyAction, moderateReviewAction } from "@/actions/reviews";
import { withActionErrors } from "@/lib/action-result";
import { toWhatsAppNumber, cn } from "@/lib/utils";
import { formatDate } from "@/lib/time";

const followUp = withActionErrors(followUpSurveyAction);
const moderate = withActionErrors(moderateReviewAction);

type Review = {
  id: string;
  productId: string;
  productName: string;
  folio: string;
  rating: number;
  comment: string | null;
  authorName: string;
  status: "PENDIENTE" | "PUBLICADA" | "OCULTA";
  createdAt: string;
};
type Survey = { id: string; rating: number; comment: string | null; createdAt: string; folio: string; name: string; phone: string };

function Stars({ value }: { value: number }) {
  return (
    <span className="inline-flex items-center gap-0.5" role="img" aria-label={`${value} de 5 estrellas`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} className={cn("h-4 w-4", n <= value ? "fill-amber-400 text-amber-600" : "text-muted-foreground/40")} aria-hidden="true" />
      ))}
    </span>
  );
}

function useHiding() {
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  return {
    hidden,
    hide: (id: string) => setHidden((prev) => new Set(prev).add(id)),
    show: (id: string) =>
      setHidden((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      }),
  };
}

// Calificaciones bajas por atender: escribirle al cliente y marcar atendida.
export function SurveyFollowUpList({ surveys }: { surveys: Survey[] }) {
  const router = useRouter();
  const notify = useToast();
  const { hidden, hide, show } = useHiding();
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  function done(s: Survey) {
    setError(null);
    hide(s.id);
    startTransition(async () => {
      try {
        await followUp({ id: s.id, note: notes[s.id] ?? "" });
        notify(`Pedido ${s.folio} atendido.`);
        router.refresh();
      } catch (err) {
        show(s.id);
        setError(err instanceof Error ? err.message : "No se pudo guardar.");
      }
    });
  }

  const visible = surveys.filter((s) => !hidden.has(s.id));
  return (
    <div className="flex flex-col divide-y">
      {error && <Alert variant="error">{error}</Alert>}
      {visible.length === 0 && <p className="py-2 text-sm text-muted-foreground">Ninguna calificación baja pendiente.</p>}
      {visible.map((s) => {
        const wa = toWhatsAppNumber(s.phone);
        const text = `Hola ${s.name.split(" ")[0]}, vimos tu opinión de tu pedido ${s.folio}. Lamentamos que no haya salido bien, ¿nos cuentas qué pasó para resolverlo?`;
        return (
          <div key={s.id} className="flex flex-col gap-2 py-3 text-sm" data-testid={`seguimiento-${s.folio}`}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2 font-medium">
                  <Stars value={s.rating} /> {s.name}
                  <span className="font-normal text-muted-foreground">· {s.phone}</span>
                </p>
                <p className="text-sm text-muted-foreground">
                  Pedido {s.folio} · {formatDate(s.createdAt)}
                </p>
              </div>
              {wa && (
                <a
                  href={`https://wa.me/${wa}?text=${encodeURIComponent(text)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={buttonVariants({ variant: "outline", className: "min-h-11" })}
                >
                  Escribir por WhatsApp
                </a>
              )}
            </div>
            {s.comment && <p className="break-words rounded-2xl rounded-tl-sm bg-muted px-4 py-3 text-base">“{s.comment}”</p>}
            <div className="flex flex-wrap items-center gap-2">
              <label className="sr-only" htmlFor={`nota-${s.id}`}>
                Qué se hizo (pedido {s.folio})
              </label>
              <Input
                id={`nota-${s.id}`}
                className="h-11 max-w-sm flex-1"
                placeholder="Qué se hizo (opcional)"
                value={notes[s.id] ?? ""}
                onChange={(e) => setNotes((prev) => ({ ...prev, [s.id]: e.target.value }))}
              />
              <Button type="button" className="min-h-11" onClick={() => done(s)}>
                Marcar atendida
              </Button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// Opiniones de producto: publicar u ocultar.
export function ReviewList({ reviews, emptyText }: { reviews: Review[]; emptyText: string }) {
  const router = useRouter();
  const notify = useToast();
  const { hidden, hide, show } = useHiding();
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  function act(r: Review, status: "PUBLICADA" | "OCULTA") {
    setError(null);
    hide(r.id);
    startTransition(async () => {
      try {
        await moderate({ id: r.id, status });
        notify(status === "PUBLICADA" ? "Opinión publicada en la tienda." : "Opinión oculta.");
        router.refresh();
      } catch (err) {
        show(r.id);
        setError(err instanceof Error ? err.message : "No se pudo guardar.");
      }
    });
  }

  const visible = reviews.filter((r) => !hidden.has(r.id));
  return (
    <div className="flex flex-col divide-y">
      {error && <Alert variant="error">{error}</Alert>}
      {visible.length === 0 && <p className="py-2 text-sm text-muted-foreground">{emptyText}</p>}
      {visible.map((r) => (
        <div key={r.id} className="flex flex-col gap-2 py-3 text-sm" data-testid={`opinion-${r.id}`}>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="flex flex-wrap items-center gap-2 font-medium">
                <Stars value={r.rating} />
                <Link href={`/tienda/producto/${r.productId}`} className="hover:underline">
                  {r.productName}
                </Link>
              </p>
              <p className="text-sm text-muted-foreground">
                {r.authorName} · pedido {r.folio} · {formatDate(r.createdAt)}
                {r.status !== "PENDIENTE" && ` · ${r.status === "PUBLICADA" ? "publicada" : "oculta"}`}
              </p>
            </div>
            <div className="flex shrink-0 gap-2">
              {r.status !== "OCULTA" && (
                <Button type="button" variant="ghost" className="min-h-11" onClick={() => act(r, "OCULTA")}>
                  Ocultar
                </Button>
              )}
              {r.status !== "PUBLICADA" && (
                <Button type="button" className="min-h-11" onClick={() => act(r, "PUBLICADA")}>
                  Publicar
                </Button>
              )}
            </div>
          </div>
          {r.comment && <p className="break-words rounded-2xl rounded-tl-sm bg-muted px-4 py-3 text-base">“{r.comment}”</p>}
        </div>
      ))}
    </div>
  );
}
