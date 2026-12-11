import type { Metadata } from "next";
import { getBusinessSettings } from "@/lib/settings";
import { PublicShell } from "@/components/publico/public-shell";
import { ExistingCardNotice } from "@/components/publico/install-card-hint";
import { SignupForm } from "@/components/publico/signup-form";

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

  return (
    <PublicShell settings={settings}>
      <div className="rounded-2xl border border-border bg-background p-6 shadow-sm">
        <h1 className="text-xl font-semibold">Crea tu tarjeta de lealtad</h1>
        <div className="mt-3">
          <ExistingCardNotice />
        </div>
        {settings.webSignupEnabled ? (
          <>
            <p className="mb-6 mt-1 text-sm text-muted-foreground">
              Acumula puntos en cada compra, sube de nivel y recibe cupones, también en el cumpleaños de tus mascotas.
            </p>
            <SignupForm welcomePercent={settings.welcomeCouponPercent} />
          </>
        ) : (
          <p className="mt-2 text-sm text-muted-foreground">
            Por ahora el registro es en tienda: pídele tu tarjeta a quien te atienda.
          </p>
        )}
      </div>
    </PublicShell>
  );
}
