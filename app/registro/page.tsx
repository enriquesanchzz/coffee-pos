import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft, PawPrint } from "lucide-react";
import { getBusinessSettings } from "@/lib/settings";
import { StoreShell } from "@/components/publico/store-shell";
import { ExistingCardNotice } from "@/components/publico/install-card-hint";
import { SignupForm } from "@/components/publico/signup-form";
import { LoyaltyHowItWorks } from "@/components/publico/loyalty-how-it-works";
import { getLoyaltyInfo } from "@/lib/loyalty-info";

// Registro en línea: página pública (patadeperro.club/registro, sin
// sesión). Ver lib/public-signup.ts y docs/CONTINUE.md "Registro en línea".
export async function generateMetadata(): Promise<Metadata> {
  const { publicSiteName } = await getBusinessSettings();
  return {
    title: { absolute: `Regístrate · ${publicSiteName}` },
    description: `Crea tu tarjeta de lealtad de ${publicSiteName}: acumula puntos y recibe cupones.`,
  };
}

export default async function RegistroPage() {
  const settings = await getBusinessSettings();
  const info = await getLoyaltyInfo(settings);

  return (
    <StoreShell settings={settings} wide={false} mainClassName="px-3 sm:px-5">
      {/* Bloque superior con la curva grande abajo a la izquierda. No hay
          foto del sitio: el tinte caramelo claro con la huella. */}
      <div className="relative mt-4 flex h-[250px] items-center justify-center rounded-[32px_32px_32px_120px] bg-pdp-tint-1">
        <PawPrint className="h-24 w-24 text-pdp-caramel-dark" strokeWidth={1.5} aria-hidden="true" />
        {(settings.storeOpen || settings.storeComingSoon) && (
          <Link
            href="/tienda"
            aria-label="Volver a la tienda"
            className="absolute left-3 top-3 inline-flex h-11 w-11 items-center justify-center rounded-full bg-pdp-surface text-pdp-ink"
          >
            <ChevronLeft className="h-5 w-5" strokeWidth={2} aria-hidden="true" />
          </Link>
        )}
      </div>
      <div className="flex flex-col gap-4 px-2 pt-6 sm:px-0">
        <div>
          <h1 className="text-[30px] font-semibold leading-tight tracking-[-0.5px]">Crea tu tarjeta de lealtad</h1>
          {settings.webSignupEnabled && (
            <p className="mt-1 text-sm text-pdp-text-2">
              Acumula puntos en cada compra, sube de nivel y recibe cupones, también en el cumpleaños de tus mascotas.{" "}
              <a href="#como-funciona" className="font-semibold text-pdp-ink underline underline-offset-2">
                Ve qué ganas
              </a>
            </p>
          )}
        </div>
        <ExistingCardNotice />
        {settings.webSignupEnabled ? (
          <SignupForm welcomePercent={settings.welcomeCouponPercent} />
        ) : (
          <p className="text-sm text-pdp-text-2">Por ahora el registro es en tienda: pídele tu tarjeta a quien te atienda.</p>
        )}
        <LoyaltyHowItWorks info={info} className="mt-4" />
      </div>
    </StoreShell>
  );
}
