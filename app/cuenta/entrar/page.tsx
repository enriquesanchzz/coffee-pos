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
// ?volver=: viene del carrito ("Entra y usa tus puntos") o de los datos del
// pedido y regresa ahí. El carrito vive en el navegador: no se pierde.
const BACK: Record<string, "/tienda/carrito" | "/tienda/carrito?pedir=pago" | undefined> = { carrito: "/tienda/carrito", pedir: "/tienda/carrito?pedir=pago" };

export default async function EntrarPage({ searchParams }: { searchParams: Promise<{ volver?: string }> }) {
  const next = BACK[(await searchParams).volver ?? ""] ?? "/cuenta";
  if (await getSignedInCustomer()) redirect(next);
  const settings = await getBusinessSettings();
  const whatsapp = contactWhatsApp(settings);
  const forgotHref = whatsapp
    ? `https://wa.me/${whatsapp.digits}?text=${encodeURIComponent("Hola, olvidé la contraseña de mi cuenta. ¿Me mandan un link para crear otra?")}`
    : null;
  return (
    <StoreShell settings={settings} wide={false} mainClassName="max-w-[460px] px-4">
      <div className="flex flex-col gap-4">
        <PageTitle fallbackHref={next === "/cuenta" ? storeHomeHref(settings) : next}>Entra a tu cuenta</PageTitle>
        <ExistingCardNotice />
        <LoginForm signupEnabled={settings.webSignupEnabled} forgotHref={forgotHref} next={next} />
      </div>
    </StoreShell>
  );
}
