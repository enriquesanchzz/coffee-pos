import type { Metadata } from "next";
import { requireAdminPage } from "@/lib/admin-page";
import { getOpinionsBoard } from "@/lib/reviews";
import { LOW_RATING, OPINIONES_HREF, starsText } from "@/lib/reviews-shared";
import { getWhatsAppConfig, isWhatsAppReady } from "@/lib/whatsapp";
import { AuthenticatedShell } from "@/components/layout/authenticated-shell";
import { PageHeader } from "@/components/layout/page-header";
import { ClientesLayout } from "@/components/clientes/clientes-layout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatCard } from "@/components/ui/stat-card";
import { ReviewList, SurveyFollowUpList } from "@/components/clientes/opinions-board";

export const metadata: Metadata = { title: "Opiniones" };
export const dynamic = "force-dynamic";

// Encuesta después de la entrega y opiniones de la tienda (lib/reviews.ts).
export default async function OpinionesPage() {
  const employee = await requireAdminPage(OPINIONES_HREF);
  const [board, whatsapp] = await Promise.all([getOpinionsBoard(), getWhatsAppConfig()]);
  const auto = isWhatsAppReady(whatsapp) && whatsapp.sendSurveys;
  const { summary } = board;
  const responseRate = summary.delivered > 0 ? Math.round((summary.count / summary.delivered) * 100) : null;

  return (
    <AuthenticatedShell isAdmin employeeName={employee.name} contentClassName="overflow-hidden">
      <ClientesLayout>
        <div className="mx-auto flex max-w-3xl flex-col gap-4 p-4 sm:p-6">
          <PageHeader level={2} title="Opiniones" />
          <p className="-mt-2 text-sm text-muted-foreground">
            Al entregar un pedido de la tienda en línea, el cliente puede calificarlo y opinar de sus productos desde la
            página de su pedido.{" "}
            {auto
              ? "WhatsApp automático encendido: un día después de entregar se le manda el link (solo a quien aceptó recibir WhatsApp)."
              : "Para mandarle el link por WhatsApp un día después de entregar, enciéndelo en Configuración → WhatsApp."}
          </p>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3" data-testid="opiniones-resumen">
            <StatCard
              label="Calificación (90 días)"
              value={summary.average === null ? "—" : summary.average.toLocaleString("es-MX", { maximumFractionDigits: 1 })}
              hint={summary.average === null ? "Sin encuestas aún" : starsText(summary.average)}
            />
            <StatCard label="Encuestas contestadas" value={summary.count.toLocaleString("es-MX")} />
            <StatCard
              label="Respuesta"
              value={responseRate === null ? "—" : `${responseRate}%`}
              hint={`de ${summary.delivered} pedidos entregados`}
            />
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Por atender ({board.toFollow.length})</CardTitle>
              <p className="text-sm text-muted-foreground">
                Pedidos calificados con {LOW_RATING} estrellas o menos. Escríbele al cliente y anota qué se hizo.
              </p>
            </CardHeader>
            <CardContent>
              <SurveyFollowUpList surveys={board.toFollow} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Opiniones por revisar ({board.pending.length})</CardTitle>
              <p className="text-sm text-muted-foreground">
                Las que traen comentario esperan aquí antes de salir en la tienda. Las de solo estrellas se publican solas.
              </p>
            </CardHeader>
            <CardContent>
              <ReviewList reviews={board.pending} emptyText="Ninguna opinión por revisar." />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Recientes</CardTitle>
            </CardHeader>
            <CardContent>
              <ReviewList reviews={board.published} emptyText="Todavía no hay opiniones." />
            </CardContent>
          </Card>
        </div>
      </ClientesLayout>
    </AuthenticatedShell>
  );
}
