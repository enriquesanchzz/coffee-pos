import type { Metadata } from "next";
import { requireAdminPage } from "@/lib/admin-page";
import { getAbandonedCarts, getCartResults } from "@/lib/saved-carts";
import { ABANDON_AFTER_HOURS, ABANDON_MAX_DAYS, CART_PERIOD_DAYS, CART_RESULT_DAYS } from "@/lib/saved-carts-shared";
import { getWhatsAppConfig, isWhatsAppReady } from "@/lib/whatsapp";
import { AuthenticatedShell } from "@/components/layout/authenticated-shell";
import { ClientesLayout } from "@/components/clientes/clientes-layout";
import { AutoNote, ResultCards, SectionTitle } from "@/components/clientes/result-cards";
import { SavedCartList } from "@/components/clientes/saved-cart-list";
import { SendCartRemindersButton } from "@/components/clientes/send-cart-reminders-button";

export const metadata: Metadata = { title: "Carritos sin terminar" };
export const dynamic = "force-dynamic";

function since(date: Date, now: Date) {
  const hours = Math.floor((now.getTime() - date.getTime()) / (60 * 60 * 1000));
  if (hours < 24) return hours === 1 ? "hace 1 hora" : `hace ${hours} horas`;
  const days = Math.floor(hours / 24);
  return days === 1 ? "ayer" : `hace ${days} días`;
}

export default async function CarritosPage() {
  const employee = await requireAdminPage("/clientes/carritos");
  const now = new Date();
  const [carts, results, whatsapp] = await Promise.all([getAbandonedCarts(now), getCartResults(now), getWhatsAppConfig()]);
  const auto = isWhatsAppReady(whatsapp) && whatsapp.sendAbandonedCarts;

  return (
    <AuthenticatedShell isAdmin employeeName={employee.name} contentClassName="overflow-hidden">
      <ClientesLayout>
        <div className="flex flex-col gap-5 px-4 pb-6 pt-3 md:px-6">
          <ResultCards
            testId="carritos-resultados"
            sentLabel={`Recordados en ${CART_PERIOD_DAYS} días`}
            sent={results.reminded}
            boughtLabel="Pidieron"
            bought={results.recovered}
            revenue={results.revenue}
            note={`Pidieron: en los ${CART_RESULT_DAYS} días siguientes.`}
          />
          {auto && (
            <>
              <AutoNote>WhatsApp automático encendido: el recordatorio sale solo (de 9 a 20 h) a quienes aceptaron recibir mensajes. Aquí quedan los demás.</AutoNote>
              {/* Siempre visible: si se escondiera al quedar sin pendientes, el
                  refresco tras mandar borraría el mensaje "Listo: …". */}
              <SendCartRemindersButton />
            </>
          )}

          <section aria-label="Sin terminar" className="flex flex-col gap-3">
            <SectionTitle
              note={`Dejaron su nombre y teléfono en la tienda en línea, pero no mandaron su pedido. Salen a las ${ABANDON_AFTER_HOURS} horas y se quitan solos a los ${ABANDON_MAX_DAYS} días o si piden. El link les devuelve su carrito.`}
            >
              Sin terminar ({carts.length})
            </SectionTitle>
            <SavedCartList
              carts={carts.map((c) => ({
                id: c.id,
                name: c.name,
                phone: c.phone,
                customerId: c.customerId,
                optedIn: c.optedIn,
                since: since(c.updatedAt, now),
                items: c.items.map((i) => `${i.quantity} × ${i.label}`).join(", "),
                subtotal: c.subtotal,
                message: c.message,
                whatsAppHref: c.whatsAppHref,
              }))}
            />
          </section>
        </div>
      </ClientesLayout>
    </AuthenticatedShell>
  );
}
