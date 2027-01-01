import type { Metadata } from "next";
import { requireAdminPage } from "@/lib/admin-page";
import { getStockAlertBoard, getStockAlertResults } from "@/lib/stock-alerts";
import { STOCK_ALERT_PERIOD_DAYS, STOCK_ALERT_RESULT_DAYS } from "@/lib/stock-alerts-shared";
import { getWhatsAppConfig, isWhatsAppReady } from "@/lib/whatsapp";
import { formatDate } from "@/lib/time";
import { AuthenticatedShell } from "@/components/layout/authenticated-shell";
import { ClientesLayout } from "@/components/clientes/clientes-layout";
import { AutoNote, ResultCards, SectionTitle } from "@/components/clientes/result-cards";
import { StockAlertList } from "@/components/clientes/stock-alert-list";
import { SendStockAlertsButton } from "@/components/clientes/send-stock-alerts-button";

export const metadata: Metadata = { title: "Avísame" };
export const dynamic = "force-dynamic";

function since(date: Date, now: Date) {
  const days = Math.floor((now.getTime() - date.getTime()) / (24 * 60 * 60 * 1000));
  if (days <= 0) return "hoy";
  if (days === 1) return "ayer";
  return days < 30 ? `hace ${days} días` : `el ${formatDate(date)}`;
}

export default async function AvisamePage() {
  const employee = await requireAdminPage("/clientes/avisame");
  const now = new Date();
  const [board, results, whatsapp] = await Promise.all([getStockAlertBoard(), getStockAlertResults(now), getWhatsAppConfig()]);
  const auto = isWhatsAppReady(whatsapp) && whatsapp.sendStockAlerts;

  return (
    <AuthenticatedShell isAdmin employeeName={employee.name} contentClassName="overflow-hidden">
      <ClientesLayout>
        <div className="flex flex-col gap-5 px-4 pb-6 pt-3 md:px-6">
          <ResultCards
            testId="avisame-resultados"
            sentLabel={`Avisados en ${STOCK_ALERT_PERIOD_DAYS} días`}
            sent={results.notified}
            boughtLabel="Compraron"
            bought={results.bought}
            revenue={results.revenue}
            note={`Compraron: ese producto, en línea o en caja, en los ${STOCK_ALERT_RESULT_DAYS} días siguientes.`}
          />
          {auto && (
            <AutoNote>WhatsApp automático encendido: el aviso sale solo en cuanto hay existencia (de 9 a 20 h). Aquí quedan los que no se pudieron mandar.</AutoNote>
          )}
          {/* Siempre visible con WhatsApp automático: si se escondiera al
              quedar sin pendientes, el refresco tras mandar borraría el
              mensaje "Listo: …". */}
          {auto && <SendStockAlertsButton />}

          <section aria-label="Ya llegó" className="flex flex-col gap-3">
            <SectionTitle note="Dejaron su WhatsApp en un producto agotado de la tienda en línea y ya hay.">Ya llegó ({board.ready.length})</SectionTitle>
            <StockAlertList
              alerts={board.ready.map((a) => ({
                id: a.id,
                name: a.name,
                phone: a.phone,
                customerId: a.customerId,
                label: a.label,
                since: since(a.createdAt, now),
                message: a.message,
                whatsAppHref: a.whatsAppHref,
              }))}
            />
          </section>

          <section aria-label="Esperando existencia" className="flex flex-col gap-3">
            <SectionTitle note="Lo más pedido arriba: sirve para decidir qué resurtir.">Esperando existencia</SectionTitle>
            <div className="rounded-2xl bg-card px-4 py-2">
              {board.waiting.length === 0 ? (
                <p className="py-2 text-base text-muted-foreground">Nadie está esperando un producto agotado.</p>
              ) : (
                <table className="w-full text-base" data-testid="avisame-esperando">
                  <thead className="text-left text-sm text-muted-foreground">
                    <tr>
                      <th className="py-2 font-medium">Producto</th>
                      <th className="py-2 text-right font-medium">Esperando</th>
                      <th className="py-2 pl-2 text-right font-medium">Desde</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {board.waiting.map((w) => (
                      <tr key={w.variantId}>
                        <td className="py-3">{w.label}</td>
                        <td className="py-3 text-right tabular-nums">{w.count}</td>
                        <td className="py-3 pl-2 text-right text-muted-foreground">{since(w.oldest, now)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </section>
        </div>
      </ClientesLayout>
    </AuthenticatedShell>
  );
}
