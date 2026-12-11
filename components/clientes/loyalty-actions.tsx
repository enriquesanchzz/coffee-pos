"use client";

import { SendCardWhatsApp } from "./send-card-whatsapp";

// Acciones de lealtad en el detalle del cliente (QA-020): abrir la tarjeta
// pública y reenviarla por WhatsApp — antes solo se ofrecían justo al
// crear al cliente.
export function LoyaltyActions({
  customerId,
  phone,
  loyaltyCode,
  welcomeCouponCode,
}: {
  customerId: string;
  phone: string | null;
  loyaltyCode: string;
  welcomeCouponCode: string | null;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <a
        href={`/lealtad/${loyaltyCode}`}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex h-9 items-center rounded-md border border-border px-3 hover:bg-muted"
      >
        Ver tarjeta
      </a>
      {phone ? (
        <SendCardWhatsApp customerId={customerId} phone={phone} loyaltyCardCode={loyaltyCode} welcomeCouponCode={welcomeCouponCode} />
      ) : (
        <span className="self-center text-xs text-muted-foreground">
          Captura un teléfono de 10 dígitos para enviarla por WhatsApp.
        </span>
      )}
    </div>
  );
}
