import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getBusinessSettings } from "@/lib/settings";
import { getSignedInCustomer } from "@/lib/customer-account";
import { contactWhatsApp } from "@/lib/store-text";
import { PageTitle, storeHomeHref } from "@/components/publico/page-title";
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
  const whatsapp = contactWhatsApp(settings);
  const forgotHref = whatsapp
    ? `https://wa.me/${whatsapp.digits}?text=${encodeURIComponent("Hola, olvidé la contraseña de mi cuenta. ¿Me mandan un link para crear otra?")}`
    : null;
  return (
    <StoreShell settings={settings} wide={false} mainClassName="max-w-[460px] px-4">
      <div className="flex flex-col gap-4">
        <PageTitle fallbackHref={next === "/cuenta" ? storeHomeHref(settings) : "/tienda/carrito"}>Entra a tu cuenta</PageTitle>
        <ExistingCardNotice />
        <LoginForm signupEnabled={settings.webSignupEnabled} forgotHref={forgotHref} next={next} />
      </div>
    </StoreShell>
  );
}
