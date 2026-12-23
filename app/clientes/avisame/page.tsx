import type { Metadata } from "next";
import { requireAdminPage } from "@/lib/admin-page";
import { getStockAlertBoard, getStockAlertResults } from "@/lib/stock-alerts";
import { STOCK_ALERT_PERIOD_DAYS, STOCK_ALERT_RESULT_DAYS } from "@/lib/stock-alerts-shared";
import { getWhatsAppConfig, isWhatsAppReady } from "@/lib/whatsapp";
import { formatDate } from "@/lib/time";
import { formatCurrency } from "@/lib/utils";
import { AuthenticatedShell } from "@/components/layout/authenticated-shell";
import { PageHeader } from "@/components/layout/page-header";
import { ClientesLayout } from "@/components/clientes/clientes-layout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
        <div className="mx-auto flex max-w-3xl flex-col gap-4 p-4 sm:p-6">
          <PageHeader level={2} title="Avísame cuando llegue" />
          <p className="-mt-2 text-sm text-muted-foreground">
            Clientes que dejaron su WhatsApp en un producto agotado de la tienda en línea. Cuando vuelve a haber
            existencia de esa opción, aparecen en “Ya llegó” para avisarles.
          </p>
          {auto && (
            <p className="rounded-md border border-border bg-muted px-3 py-2 text-sm">
              WhatsApp automático encendido: el aviso sale solo en cuanto hay existencia (de 9 a 20 h). Aquí quedan los
              que no se pudieron mandar.
            </p>
          )}
          {/* Siempre visible con WhatsApp automático: si se escondiera al
              quedar sin pendientes, el refresco tras mandar borraría el
              mensaje "Listo: …". */}
          {auto && <SendStockAlertsButton />}

          <Card>
            <CardHeader>
              <CardTitle>Ya llegó ({board.ready.length})</CardTitle>
            </CardHeader>
            <CardContent>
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
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Esperando existencia</CardTitle>
              <p className="text-sm text-muted-foreground">Lo más pedido arriba: sirve para decidir qué resurtir.</p>
            </CardHeader>
            <CardContent>
              {board.waiting.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nadie está esperando un producto agotado.</p>
              ) : (
                <table className="w-full text-sm" data-testid="avisame-esperando">
                  <thead className="text-left text-xs text-muted-foreground">
                    <tr>
                      <th className="py-1 font-medium">Producto</th>
                      <th className="py-1 text-right font-medium">Esperando</th>
                      <th className="py-1 text-right font-medium">Desde</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {board.waiting.map((w) => (
                      <tr key={w.variantId}>
                        <td className="py-2">{w.label}</td>
                        <td className="py-2 text-right tabular-nums">{w.count}</td>
                        <td className="py-2 text-right text-muted-foreground">{since(w.oldest, now)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Resultados</CardTitle>
              <p className="text-sm text-muted-foreground">
                Avisos mandados en los últimos {STOCK_ALERT_PERIOD_DAYS} días y cuántos compraron ese producto (en línea o
                en caja) en los {STOCK_ALERT_RESULT_DAYS} días siguientes.
              </p>
            </CardHeader>
            <CardContent>
              <dl className="grid grid-cols-3 gap-2 text-sm" data-testid="avisame-resultados">
                <div>
                  <dt className="text-xs text-muted-foreground">Avisados</dt>
                  <dd className="text-lg font-semibold tabular-nums">{results.notified}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Compraron</dt>
                  <dd className="text-lg font-semibold tabular-nums">
                    {results.bought}
                    {results.notified > 0 && <span className="text-sm font-normal text-muted-foreground"> ({results.rate}%)</span>}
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
