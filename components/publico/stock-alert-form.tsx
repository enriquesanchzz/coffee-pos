"use client";

import { useState } from "react";
import { BellRing } from "lucide-react";
import { cn } from "@/lib/utils";
import { PdpAlert, PdpLabel, pdpInput, pdpPrimaryButton } from "./pdp-field";

// "Avísame cuando llegue" en una opción agotada (app/api/tienda/avisame).
export function StockAlertForm({
  variantId,
  label,
  customer,
}: {
  variantId: string;
  label: string;
  customer: { name: string; phone: string | null } | null;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(customer?.name ?? "");
  const [phone, setPhone] = useState(customer?.phone ?? "");
  const [consent, setConsent] = useState(false);
  const [website, setWebsite] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [doneFor, setDoneFor] = useState<string | null>(null);

  if (doneFor === variantId) {
    return (
      <div role="status" className="flex items-start gap-3 rounded-[18px] bg-pdp-honey p-4 text-sm font-medium" data-testid="avisame-listo">
        <BellRing className="mt-px h-5 w-5 flex-shrink-0" strokeWidth={2} aria-hidden="true" />
        <span>Listo. Te escribimos por WhatsApp en cuanto llegue {label}.</span>
      </div>
    );
  }

  if (!open) {
    return (
      <div className="flex flex-col gap-3 rounded-[18px] bg-pdp-surface p-4 text-sm">
        <p>Agotado por ahora.</p>
        <button type="button" className={cn(pdpPrimaryButton, "h-12 gap-2")} onClick={() => setOpen(true)}>
          <BellRing className="h-5 w-5" strokeWidth={2} aria-hidden="true" />
          Avísame cuando llegue
        </button>
      </div>
    );
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSending(true);
    setError(null);
    try {
      const res = await fetch("/api/tienda/avisame", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ variantId, name, phone, consent, website }),
      });
      const data = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !data?.ok) throw new Error(data?.error || "No pudimos guardar tu aviso. Intenta de nuevo.");
      setDoneFor(variantId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No pudimos guardar tu aviso. Intenta de nuevo.");
    } finally {
      setSending(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3 rounded-[18px] bg-pdp-surface p-4 text-sm" data-testid="avisame-form">
      <p className="font-medium">Te avisamos por WhatsApp cuando llegue {label}.</p>
      <div className="flex flex-col gap-1">
        <PdpLabel htmlFor="avisame-name">Tu nombre</PdpLabel>
        <input
          id="avisame-name"
          className={pdpInput}
          autoComplete="given-name"
          maxLength={60}
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />
      </div>
      <div className="flex flex-col gap-1">
        <PdpLabel htmlFor="avisame-phone">Tu WhatsApp</PdpLabel>
        <input
          id="avisame-phone"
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
      <label className="flex min-h-11 items-start gap-3">
        <input type="checkbox" className="mt-0.5 h-5 w-5 flex-shrink-0" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
        <span>Acepto que me escriban por WhatsApp para avisarme de este producto.</span>
      </label>
      {error && <PdpAlert>{error}</PdpAlert>}
      <button type="submit" className={cn(pdpPrimaryButton, "h-12")} disabled={sending || !consent}>
        {sending ? "Guardando…" : "Avísame"}
      </button>
    </form>
  );
}
