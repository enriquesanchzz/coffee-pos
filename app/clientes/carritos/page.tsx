import type { Metadata } from "next";
import { requireAdminPage } from "@/lib/admin-page";
import { getAbandonedCarts, getCartResults } from "@/lib/saved-carts";
import { ABANDON_AFTER_HOURS, ABANDON_MAX_DAYS, CART_PERIOD_DAYS, CART_RESULT_DAYS } from "@/lib/saved-carts-shared";
import { getWhatsAppConfig, isWhatsAppReady } from "@/lib/whatsapp";
import { formatCurrency } from "@/lib/utils";
import { AuthenticatedShell } from "@/components/layout/authenticated-shell";
import { PageHeader } from "@/components/layout/page-header";
import { ClientesLayout } from "@/components/clientes/clientes-layout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
        <div className="mx-auto flex max-w-3xl flex-col gap-4 p-4 sm:p-6">
          <PageHeader level={2} title="Carritos sin terminar" />
          <p className="-mt-2 text-sm text-muted-foreground">
            Clientes de la tienda en línea que llegaron a revisar su pedido con su nombre y teléfono, pero no lo
            mandaron. Aparecen a las {ABANDON_AFTER_HOURS} horas y hasta {ABANDON_MAX_DAYS} días después; si piden, salen
            solos. El mensaje lleva un link que les devuelve su carrito.
          </p>
          {auto ? (
            <>
              <p className="rounded-md border border-border bg-muted px-3 py-2 text-sm">
                WhatsApp automático encendido: a los clientes que aceptaron recibir WhatsApp el recordatorio les llega
                solo (de 9 a 20 h). Aquí quedan los demás.
              </p>
              {/* Siempre visible: si se escondiera al quedar sin pendientes, el
                  refresco tras mandar borraría el mensaje "Listo: …". */}
              <SendCartRemindersButton />
            </>
          ) : null}

          <Card>
            <CardHeader>
              <CardTitle>Sin terminar ({carts.length})</CardTitle>
            </CardHeader>
            <CardContent>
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
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Resultados</CardTitle>
              <p className="text-sm text-muted-foreground">
                Carritos recordados en los últimos {CART_PERIOD_DAYS} días y cuántos pidieron en los {CART_RESULT_DAYS} días
                siguientes.
              </p>
            </CardHeader>
            <CardContent>
              <dl className="grid grid-cols-3 gap-2 text-sm" data-testid="carritos-resultados">
                <div>
                  <dt className="text-xs text-muted-foreground">Recordados</dt>
                  <dd className="text-lg font-semibold tabular-nums">{results.reminded}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Pidieron</dt>
                  <dd className="text-lg font-semibold tabular-nums">
                    {results.recovered}
                    {results.reminded > 0 && <span className="text-sm font-normal text-muted-foreground"> ({results.rate}%)</span>}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Vendido</dt>
                  <dd className="text-lg font-semibold tabular-nums">{formatCurrency(results.revenue)}</dd>
                </div>
              </dl>
            </CardContent>
          </Card>
        </div>
      </ClientesLayout>
    </AuthenticatedShell>
  );
}
