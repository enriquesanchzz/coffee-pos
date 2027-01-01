"use client";

import { useEffect, useState, useTransition } from "react";
import { CheckCircle2 } from "lucide-react";
import { useBusinessSettings } from "@/components/layout/business-settings-context";
import { welcomeCouponPhrase } from "@/lib/settings-shared";
import { secondaryActionClass } from "@/components/layout/module-classes";
import { Button, buttonVariants } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { withActionErrors } from "@/lib/action-result";
import { buildWhatsAppLoyaltyLink, cn, publicOrigin } from "@/lib/utils";
import type { WhatsAppMessageStatus } from "@prisma/client";
import { sendCustomerCardWhatsApp as sendCustomerCardWhatsAppAction } from "@/actions/whatsapp";

const sendCustomerCardWhatsApp = withActionErrors(sendCustomerCardWhatsAppAction);

export type CardSendResult = { status: WhatsAppMessageStatus; error: string | null } | null;

// "Enviar tarjeta por WhatsApp": con la API de Meta conectada (Configuración
// → WhatsApp) la manda directo; si no, o si falla, abre WhatsApp con el
// mensaje escrito para mandarlo a mano. `initialResult`: lo que pasó con la
// bienvenida automática al crear al cliente.
export function SendCardWhatsApp({
  customerId,
  phone,
  loyaltyCardCode,
  welcomeCouponCode,
  initialResult = null,
  className,
  size = "sm",
}: {
  customerId: string;
  phone: string;
  loyaltyCardCode: string;
  welcomeCouponCode: string | null;
  initialResult?: CardSendResult;
  className?: string;
  // "panel": botón ancho, para el pie de la ficha.
  size?: "sm" | "default" | "panel";
}) {
  const settings = useBusinessSettings();
  const { publicSiteName, whatsappAutoCards } = settings;
  const couponPhrase = welcomeCouponPhrase(settings);
  const notify = useToast();
  const [manualHref, setManualHref] = useState<string | null>(null);
  const [result, setResult] = useState<CardSendResult>(initialResult);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  // El origen se lee al montar (no en el render) para que el HTML del
  // servidor coincida al hidratar.
  useEffect(() => {
    setManualHref(
      buildWhatsAppLoyaltyLink({
        phone,
        origin: publicOrigin(),
        loyaltyCardCode,
        welcomeCouponCode,
        businessName: publicSiteName,
        welcomeCouponPhrase: couponPhrase,
      })
    );
  }, [phone, loyaltyCardCode, welcomeCouponCode, publicSiteName, couponPhrase]);
  useEffect(() => setResult(initialResult), [customerId, initialResult]);

  if (!manualHref) return null;
  const height = size === "panel" ? secondaryActionClass : "min-h-11";
  const sendLabel = size === "panel" ? "Mandar su tarjeta por WhatsApp" : "Enviar tarjeta por WhatsApp";
  const sent = result && result.status !== "FALLIDO";
  const failure = error ?? (result?.status === "FALLIDO" ? result.error : null);

  const manualLink = (label: string) => (
    <a
      href={manualHref}
      target="_blank"
      rel="noopener noreferrer"
      className={buttonVariants({ variant: "outline", size: "sm", className: cn(height, className) })}
    >
      {label}
    </a>
  );

  if (!whatsappAutoCards) return manualLink(sendLabel);

  if (sent) {
    return (
      <span className={cn("inline-flex items-center gap-1 text-sm text-success", className)} role="status">
        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
        Tarjeta enviada por WhatsApp
      </span>
    );
  }

  return (
    <span className={cn("inline-flex flex-wrap items-center gap-2", size === "panel" && "w-full", className)}>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className={height}
        disabled={isPending}
        onClick={() => {
          setError(null);
          startTransition(async () => {
            try {
              const res = await sendCustomerCardWhatsApp({ customerId });
              setResult(res);
              if (res.status !== "FALLIDO") notify("Tarjeta enviada por WhatsApp.");
            } catch (err) {
              setError(err instanceof Error ? err.message : "No se pudo mandar.");
            }
          });
        }}
      >
        {isPending ? "Enviando…" : sendLabel}
      </Button>
      {failure && (
        <>
          <span className="text-xs text-destructive">{failure}</span>
          {manualLink("Mandar a mano")}
        </>
      )}
    </span>
  );
}
