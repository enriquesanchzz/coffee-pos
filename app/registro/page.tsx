import type { Metadata } from "next";
import { getBusinessSettings } from "@/lib/settings";
import { StoreShell } from "@/components/publico/store-shell";
import { StoreComingSoon } from "@/components/publico/store-coming-soon";

// Registro en línea: página pública (patadeperro.club/registro, sin
// sesión), la misma que la portada antes de abrir. Con la tienda abierta sale
// sin fecha. Ver lib/public-signup.ts y docs/CONTINUE.md "Registro en línea".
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
    <StoreShell settings={settings} compact>
      <StoreComingSoon settings={settings} />
    </StoreShell>
  );
}
