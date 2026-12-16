import Link from "next/link";
import { Gift } from "lucide-react";

// Franja de lealtad de la tienda (bajo el buscador y en el carrito):
// "Gana puntos en cada compra · Crea tu tarjeta →". El texto sale de
// Configuración → Sitio web (Regla 0); vacío, o con sesión iniciada, no hay
// franja. El enlace al registro solo si el registro en línea está abierto.
export type LoyaltyStripData = { text: string; href: string | null };

export function loyaltyStripData(
  settings: { storeLoyaltyText: string | null; webSignupEnabled: boolean },
  signedIn: boolean
): LoyaltyStripData | null {
  const text = settings.storeLoyaltyText?.trim();
  if (!text || signedIn) return null;
  return { text, href: settings.webSignupEnabled ? "/registro" : null };
}

// Con registro abierto, toda la franja es el enlace (un solo renglón en el
// celular y área de toque completa); sin registro, solo el texto.
export function LoyaltyStrip({ data, className }: { data: LoyaltyStripData | null; className?: string }) {
  if (!data) return null;
  const box = `flex min-h-11 items-center gap-1.5 rounded-pdp-panel border border-pdp-border bg-pdp-surface px-3 py-1.5 text-[13px] leading-snug text-pdp-ink ${className ?? ""}`;
  const icon = <Gift className="h-4 w-4 flex-shrink-0 text-pdp-caramel-dark" strokeWidth={2} aria-hidden="true" />;
  if (!data.href) {
    return (
      <p data-testid="franja-lealtad" className={box}>
        {icon}
        <span>{data.text}</span>
      </p>
    );
  }
  return (
    <Link data-testid="franja-lealtad" href={data.href} className={`${box} hover:border-pdp-ink`}>
      {icon}
      <span>
        {data.text} <span aria-hidden="true">·</span>{" "}
        <span className="whitespace-nowrap font-semibold underline underline-offset-4">Crea tu tarjeta →</span>
      </span>
    </Link>
  );
}
