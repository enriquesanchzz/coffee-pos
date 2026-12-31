import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getBusinessSettings } from "@/lib/settings";
import { getSignedInCustomer } from "@/lib/customer-account";
import { StoreShell } from "@/components/publico/store-shell";
import { LoginForm } from "@/components/publico/account-forms";
import { ExistingCardNotice } from "@/components/publico/install-card-hint";

export const metadata: Metadata = { title: "Entra a tu cuenta", robots: { index: false } };

// Entrar con teléfono y contraseña (lib/customer-account.ts).
// ?volver=carrito: viene de "Usar tus descuentos" y regresa a su pedido.
export default async function EntrarPage({ searchParams }: { searchParams: Promise<{ volver?: string }> }) {
  const next = (await searchParams).volver === "carrito" ? "/tienda/carrito?pedir=1" : "/cuenta";
  if (await getSignedInCustomer()) redirect(next);
  const settings = await getBusinessSettings();
  return (
    <StoreShell settings={settings} wide={false}>
      <div className="mb-6 mt-6">
        <h1 className="text-[30px] font-semibold leading-tight tracking-[-0.5px]">Entra a tu cuenta</h1>
        <p className="mt-1 text-sm text-pdp-text-2">Con tu teléfono y tu contraseña ves tu tarjeta y tus favoritos desde cualquier celular.</p>
      </div>
      <ExistingCardNotice className="mb-5" />
      <LoginForm signupEnabled={settings.webSignupEnabled} next={next} />
    </StoreShell>
  );
}
