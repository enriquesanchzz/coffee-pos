import type { Metadata } from "next";
import { requireAdminPage } from "@/lib/admin-page";
import { getOpinionsBoard } from "@/lib/reviews";
import { LOW_RATING, OPINIONES_HREF, starsText } from "@/lib/reviews-shared";
import { getWhatsAppConfig, isWhatsAppReady } from "@/lib/whatsapp";
import { AuthenticatedShell } from "@/components/layout/authenticated-shell";
import { sectionContentClass } from "@/components/layout/module-classes";
import { ClientesLayout } from "@/components/clientes/clientes-layout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatCard } from "@/components/ui/stat-card";
import { ReviewList, SurveyFollowUpList } from "@/components/clientes/opinions-board";

export const metadata: Metadata = { title: "Opiniones" };
export const dynamic = "force-dynamic";

const whiteStat = "rounded-2xl bg-card text-foreground shadow-none";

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
        <div className={sectionContentClass}>
          <h2 className="sr-only">Opiniones</h2>
          <p className="px-1 text-sm text-muted-foreground">
            Al entregar un pedido de la tienda en línea, el cliente puede calificarlo y opinar de sus productos desde la
            página de su pedido.{" "}
            {auto
              ? "WhatsApp automático encendido: un día después de entregar se le manda el link (solo a quien aceptó recibir WhatsApp)."
              : "Para mandarle el link por WhatsApp un día después de entregar, enciéndelo en Ajustes → WhatsApp."}
          </p>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3" data-testid="opiniones-resumen">
            <StatCard
              className="rounded-2xl bg-nav-active text-nav-active-foreground shadow-none max-sm:col-span-2"
              label="Calificación (90 días)"
              value={summary.average === null ? "—" : summary.average.toLocaleString("es-MX", { maximumFractionDigits: 1 })}
              hint={summary.average === null ? "Sin encuestas aún" : starsText(summary.average)}
            />
            <StatCard className={whiteStat} label="Encuestas contestadas" value={summary.count.toLocaleString("es-MX")} />
            <StatCard
              className={whiteStat}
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
