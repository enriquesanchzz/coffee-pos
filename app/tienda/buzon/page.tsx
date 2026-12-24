import type { Metadata } from "next";
import { getBusinessSettings } from "@/lib/settings";
import { getSignedInCustomer } from "@/lib/customer-account";
import { StoreShell } from "@/components/publico/store-shell";
import { FeedbackForm } from "@/components/publico/feedback-form";

export async function generateMetadata(): Promise<Metadata> {
  const { publicSiteName } = await getBusinessSettings();
  return { title: { absolute: `Quejas y sugerencias · ${publicSiteName}` } };
}

// Buzón de quejas y sugerencias (lib/feedback.ts). Abierto aunque la tienda
// en línea esté apagada: el link está en el pie de todas las páginas.
export default async function BuzonPage() {
  const [settings, me] = await Promise.all([getBusinessSettings(), getSignedInCustomer()]);
  return (
    <StoreShell settings={settings} wide={false}>
      <div className="mt-5 flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-xl font-semibold">Quejas y sugerencias</h1>
          <p className="text-sm">
            Cuéntanos qué salió mal, qué podemos mejorar o qué te gustó. Lo lee directamente el equipo de {settings.publicSiteName}.
          </p>
        </div>
        <FeedbackForm customer={me ? { name: me.name, phone: me.phone } : null} />
      </div>
    </StoreShell>
  );
}
