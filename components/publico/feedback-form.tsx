"use client";

import { useState } from "react";
import { MessageSquareHeart } from "lucide-react";
import { cn } from "@/lib/utils";
import { FEEDBACK_KINDS, FEEDBACK_MESSAGE_MAX, FEEDBACK_TOPICS, type FeedbackKind, type FeedbackTopic } from "@/lib/feedback-shared";
import { PdpAlert, PdpLabel, pdpInput, pdpPrimaryButton, pdpTextarea } from "./pdp-field";

// Buzón de quejas y sugerencias (app/api/tienda/buzon).
export function FeedbackForm({ customer }: { customer: { name: string; phone: string | null } | null }) {
  const [kind, setKind] = useState<FeedbackKind | null>(null);
  const [topic, setTopic] = useState<FeedbackTopic | "">("");
  const [message, setMessage] = useState("");
  const [orderFolio, setOrderFolio] = useState("");
  const [wantsReply, setWantsReply] = useState(true);
  const [name, setName] = useState(customer?.name ?? "");
  const [phone, setPhone] = useState(customer?.phone ?? "");
  const [website, setWebsite] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentReply, setSentReply] = useState<boolean | null>(null);

  if (sentReply !== null) {
    return (
      <div role="status" className="flex items-start gap-3 rounded-[18px] bg-pdp-honey p-4 text-sm font-medium" data-testid="buzon-listo">
        <MessageSquareHeart className="mt-px h-5 w-5 flex-shrink-0" strokeWidth={2} aria-hidden="true" />
        <span>
          ¡Gracias! Recibimos tu mensaje.
          {sentReply ? " Te escribimos por WhatsApp para darle seguimiento." : ""}
        </span>
      </div>
    );
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!kind) return setError("Elige si es queja, sugerencia o felicitación.");
    if (!topic) return setError("Elige de qué se trata.");
    setSending(true);
    try {
      const res = await fetch("/api/tienda/buzon", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind,
          topic,
          message,
          orderFolio,
          name: wantsReply ? name : "",
          phone: wantsReply ? phone : "",
          website,
        }),
      });
      const data = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !data?.ok) throw new Error(data?.error || "No pudimos guardar tu mensaje. Intenta de nuevo.");
      setSentReply(wantsReply);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No pudimos guardar tu mensaje. Intenta de nuevo.");
    } finally {
      setSending(false);
    }
  }

  const chip = (active: boolean) =>
    cn(
      "inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-medium",
      active ? "border-pdp-ink bg-pdp-ink text-pdp-surface" : "border-pdp-ink/25 bg-pdp-surface hover:border-pdp-ink/60"
    );

  return (
    <form onSubmit={submit} className="flex flex-col gap-4 rounded-[18px] bg-pdp-surface p-5 text-sm" data-testid="buzon-form">
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 font-semibold">¿Qué nos quieres decir?</legend>
        <div className="flex flex-wrap gap-2">
          {(Object.keys(FEEDBACK_KINDS) as FeedbackKind[]).map((k) => (
            <button key={k} type="button" aria-pressed={kind === k} className={chip(kind === k)} onClick={() => setKind(k)}>
              {FEEDBACK_KINDS[k]}
            </button>
          ))}
        </div>
      </fieldset>

      <div className="flex flex-col gap-1">
        <PdpLabel htmlFor="buzon-tema">¿De qué se trata?</PdpLabel>
        <select id="buzon-tema" className={pdpInput} value={topic} onChange={(e) => setTopic(e.target.value as FeedbackTopic)} required>
          <option value="">Elige una opción</option>
          {(Object.keys(FEEDBACK_TOPICS) as FeedbackTopic[]).map((t) => (
            <option key={t} value={t}>
              {FEEDBACK_TOPICS[t]}
            </option>
          ))}
        </select>
      </div>

      <div className="flex flex-col gap-1">
        <PdpLabel htmlFor="buzon-mensaje">Tu mensaje</PdpLabel>
        <textarea
          id="buzon-mensaje"
          className={cn(pdpTextarea, "min-h-[120px]")}
          maxLength={FEEDBACK_MESSAGE_MAX}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          required
        />
        <span className="text-xs opacity-70">
          {message.length}/{FEEDBACK_MESSAGE_MAX}
        </span>
      </div>

      <div className="flex flex-col gap-1">
        <PdpLabel htmlFor="buzon-folio">Número de pedido (opcional)</PdpLabel>
        <input
          id="buzon-folio"
          className={pdpInput}
          placeholder="Si es de un pedido en línea"
          maxLength={20}
          value={orderFolio}
          onChange={(e) => setOrderFolio(e.target.value)}
        />
      </div>

      <label className="flex min-h-11 items-start gap-3">
        <input
          type="checkbox"
          className="mt-0.5 h-5 w-5 flex-shrink-0"
          checked={wantsReply}
          onChange={(e) => setWantsReply(e.target.checked)}
        />
        <span>Quiero que me respondan por WhatsApp. Si no, el mensaje llega sin tu nombre.</span>
      </label>

      {wantsReply && (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1">
            <PdpLabel htmlFor="buzon-nombre">Tu nombre</PdpLabel>
            <input
              id="buzon-nombre"
              className={pdpInput}
              autoComplete="given-name"
              maxLength={60}
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>
          <div className="flex flex-col gap-1">
            <PdpLabel htmlFor="buzon-whatsapp">Tu WhatsApp</PdpLabel>
            <input
              id="buzon-whatsapp"
              className={pdpInput}
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              placeholder="341 123 4567"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              required
            />
          </div>
        </div>
      )}

      {/* Campo trampa para bots (oculto). */}
      <input
        type="text"
        name="website"
        tabIndex={-1}
        autoComplete="off"
        aria-hidden="true"
        className="hidden"
        value={website}
        onChange={(e) => setWebsite(e.target.value)}
      />
      {error && <PdpAlert>{error}</PdpAlert>}
      <button type="submit" className={cn(pdpPrimaryButton, "h-12")} disabled={sending}>
        {sending ? "Enviando…" : "Enviar"}
      </button>
    </form>
  );
}
