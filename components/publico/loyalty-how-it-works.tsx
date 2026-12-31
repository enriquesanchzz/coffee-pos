import Link from "next/link";
import { FileText, Gift, QrCode, Sparkles, Trophy } from "lucide-react";
import type { LoyaltyInfo } from "@/lib/loyalty-info";
import { cn } from "@/lib/utils";

// "Cómo funciona tu tarjeta": qué gana el cliente, con la configuración
// real del negocio (lib/loyalty-info.ts). En la tarjeta.
export function LoyaltyHowItWorks({ info, className }: { info: LoyaltyInfo; className?: string }) {
  const gifts = [
    info.welcome &&
      `${info.welcome} de descuento de bienvenida${
        info.welcomeMinPurchase > 0 ? ` en compras desde $${info.welcomeMinPurchase.toLocaleString("es-MX")}` : ""
      }. Se activa cuando confirmamos tu teléfono en la tienda.`,
    info.birthdayCustomer && `${info.birthdayCustomer} de descuento en tu cumpleaños.`,
    info.birthdayPet && `${info.birthdayPet} de descuento en el cumpleaños de cada una de tus mascotas.`,
  ].filter((g): g is string => !!g);

  return (
    <section aria-labelledby="como-funciona" className={cn("flex flex-col gap-3", className)}>
      <h2 id="como-funciona" className="text-xl font-semibold">
        Cómo funciona tu tarjeta
      </h2>

      <Step icon={Sparkles} title="Junta puntos en cada compra">
        <ul className="flex flex-col gap-2">
          {info.earn.map((e) => (
            <li key={e.business}>
              {info.multiBusiness && <span className="font-semibold">{e.business}: </span>}
              {e.rule}. <span className="text-pdp-text-2">{e.example}</span>
            </li>
          ))}
        </ul>
        {info.multiBusiness && (
          <p className="text-pdp-text-2">
            {info.shared
              ? "Los puntos de la cafetería y del Pet Shop se suman en un solo saldo."
              : "Cada negocio lleva sus propios puntos, con la misma tarjeta y el mismo QR."}
          </p>
        )}
      </Step>

      {info.ladders.length > 0 && (
        <Step icon={Trophy} title="Sube de nivel y gana premios">
          {info.ladders.map((ladder) => (
            <div key={ladder.label ?? "global"} className="flex flex-col gap-1.5">
              {ladder.label && <p className="font-semibold">{ladder.label}</p>}
              <ul className="flex flex-col gap-1.5">
                {ladder.tiers.map((t) => (
                  <li key={t.name} className="flex items-start justify-between gap-3 rounded-[14px] bg-pdp-bg px-3 py-2">
                    <span>
                      <span className="font-semibold">{t.name}</span>
                      {t.reward && <span className="block text-pdp-text-2">{t.reward}</span>}
                    </span>
                    <span className="flex-shrink-0 font-semibold tabular-nums">{t.points} pts</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {info.restartsAtTop && (
            <p className="text-pdp-text-2">Al llegar al último nivel empiezas de nuevo y vuelves a ganar los premios.</p>
          )}
        </Step>
      )}

      {gifts.length > 0 && (
        <Step icon={Gift} title="Regalos">
          <ul className="flex list-disc flex-col gap-1 pl-5">
            {gifts.map((g) => (
              <li key={g}>{g}</li>
            ))}
          </ul>
        </Step>
      )}

      <Step icon={QrCode} title="Úsala al pagar">
        <p>Pide en línea con el teléfono de tu tarjeta: tus puntos se suman solos y usas tus descuentos al pagar.</p>
      </Step>

      <Link
        href="/terminos#lealtad"
        className="inline-flex h-12 items-center justify-center gap-2 rounded-full border-2 border-pdp-ink bg-pdp-surface px-4 text-sm font-semibold text-pdp-ink hover:bg-pdp-bg"
      >
        <FileText className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
        Términos y condiciones del programa
      </Link>
    </section>
  );
}

function Step({ icon: Icon, title, children }: { icon: typeof Gift; title: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-3 rounded-pdp-panel bg-pdp-surface p-4 text-sm">
      <span className="inline-flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full bg-pdp-honey text-pdp-ink">
        <Icon className="h-5 w-5" strokeWidth={2} aria-hidden="true" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <h3 className="text-base font-semibold">{title}</h3>
        {children}
      </div>
    </div>
  );
}
