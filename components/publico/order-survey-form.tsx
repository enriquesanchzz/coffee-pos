"use client";

import { useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { COMMENT_MAX } from "@/lib/reviews-shared";
import { PdpAlert, PdpLabel, pdpPrimaryButton, pdpTextarea } from "./pdp-field";
import { StarPicker } from "./star-rating";

// Encuesta del pedido entregado (app/api/tienda/encuesta, lib/reviews.ts):
// cómo le fue y, si quiere, estrellas y comentario por producto.
export function OrderSurveyForm({ token, products }: { token: string; products: { productId: string; name: string }[] }) {
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [perProduct, setPerProduct] = useState<Record<string, { rating: number; comment: string }>>({});
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  if (done) {
    return (
      <div role="status" className="flex items-start gap-3 rounded-[18px] bg-pdp-honey p-4 text-sm font-medium" data-testid="encuesta-gracias">
        <CheckCircle2 className="mt-px h-5 w-5 flex-shrink-0" strokeWidth={2} aria-hidden="true" />
        <span>¡Gracias por tu opinión! Nos ayuda a mejorar y a otros clientes a elegir.</span>
      </div>
    );
  }

  const setProduct = (productId: string, patch: Partial<{ rating: number; comment: string }>) =>
    setPerProduct((prev) => ({ ...prev, [productId]: { ...{ rating: 0, comment: "" }, ...prev[productId], ...patch } }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!rating) {
      setError("Elige de 1 a 5 estrellas para tu pedido.");
      return;
    }
    setSending(true);
    setError(null);
    try {
      const res = await fetch("/api/tienda/encuesta", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token,
          rating,
          comment,
          products: Object.entries(perProduct)
            .filter(([, v]) => v.rating > 0)
            .map(([productId, v]) => ({ productId, rating: v.rating, comment: v.comment })),
        }),
      });
      const data = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !data?.ok) throw new Error(data?.error || "No pudimos guardar tu opinión. Intenta de nuevo.");
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No pudimos guardar tu opinión. Intenta de nuevo.");
    } finally {
      setSending(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" data-testid="encuesta-form" noValidate>
      <StarPicker label="¿Cómo te fue con tu pedido?" value={rating} onChange={setRating} name="pedido" />
      <div className="flex flex-col gap-1">
        <PdpLabel htmlFor="encuesta-comentario">Cuéntanos más (opcional)</PdpLabel>
        <textarea
          id="encuesta-comentario"
          className={pdpTextarea}
          maxLength={COMMENT_MAX}
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          placeholder="Entrega, atención, empaque…"
        />
      </div>

      {products.length > 0 && (
        <div className="flex flex-col gap-4 border-t border-pdp-border pt-4">
          <p className="text-sm text-pdp-text-2">
            Califica tus productos (opcional). Las estrellas y tu nombre de pila con la inicial de tu apellido se muestran en la
            tienda; los comentarios, después de revisarlos.
          </p>
          {products.map((p) => (
            <div key={p.productId} className="flex flex-col gap-2" data-testid={`encuesta-producto-${p.productId}`}>
              <StarPicker
                label={p.name}
                value={perProduct[p.productId]?.rating ?? 0}
                onChange={(n) => setProduct(p.productId, { rating: n })}
                name={`producto-${p.productId}`}
              />
              {(perProduct[p.productId]?.rating ?? 0) > 0 && (
                <div className="flex flex-col gap-1">
                  <PdpLabel htmlFor={`opinion-${p.productId}`}>Tu opinión de {p.name} (opcional)</PdpLabel>
                  <textarea
                    id={`opinion-${p.productId}`}
                    className={cn(pdpTextarea, "min-h-[80px]")}
                    maxLength={COMMENT_MAX}
                    value={perProduct[p.productId]?.comment ?? ""}
                    onChange={(e) => setProduct(p.productId, { comment: e.target.value })}
                  />
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {error && <PdpAlert>{error}</PdpAlert>}
      <button type="submit" className={cn(pdpPrimaryButton, "h-12")} disabled={sending}>
        {sending ? "Enviando…" : "Enviar opinión"}
      </button>
    </form>
  );
}
