import Link from "next/link";
import { Gift } from "lucide-react";
import type { LoyaltyInfo } from "@/lib/loyalty-info";

// Franja de lealtad de la tienda (bajo el buscador y en el carrito):
// "Gana puntos en cada compra · Crea tu tarjeta →". El texto sale de
// Configuración → Sitio web (Regla 0); vacío, o con sesión iniciada, no hay
// franja. El enlace al registro solo si el registro en línea está abierto.
export type LoyaltyStripData = { text: string; href: string | null };

// Lo que hoy da el programa, de Clientes → Lealtad: cómo se ganan puntos en
// lo que vende la tienda (Pet Shop), el primer premio y el regalo de
// bienvenida (solo sin sesión). Así un cambio ahí se ve en la portada aunque
// el texto de la franja esté escrito a mano.
export function loyaltyFacts(info: LoyaltyInfo, signedIn: boolean): string[] {
  const earn = info.earn.find((e) => e.business === "Pet Shop");
  const ladder = info.ladders.find((l) => l.label === null || l.label === "Pet Shop");
  const first = ladder?.tiers.find((t) => t.reward);
  return [
    earn?.sentence ?? null,
    first ? `Con ${first.points.toLocaleString("es-MX")} ${first.points === 1 ? "punto" : "puntos"}: ${first.reward}.` : null,
    !signedIn && info.welcome
      ? `Regalo de bienvenida: ${info.welcome}${info.welcomeMinPurchase > 0 ? ` en compras desde $${info.welcomeMinPurchase.toLocaleString("es-MX")}` : ""}.`
      : null,
  ].filter((t): t is string => !!t);
}

export function LoyaltyFacts({ facts, className }: { facts: string[]; className?: string }) {
  if (facts.length === 0) return null;
  return (
    <ul data-testid="reglas-lealtad" className={className}>
      {facts.map((f) => (
        <li key={f}>{f}</li>
      ))}
    </ul>
  );
}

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
