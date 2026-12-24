import type { Metadata } from "next";
import Link from "next/link";
import { requireAdminPage } from "@/lib/admin-page";
import { listFeedback, type FeedbackFilter } from "@/lib/feedback";
import { FEEDBACK_HREF, FEEDBACK_PUBLIC_HREF, feedbackCounts, feedbackReplyText, isFeedbackStatus } from "@/lib/feedback-shared";
import { getBusinessSettings } from "@/lib/settings";
import { cn, toWhatsAppNumber } from "@/lib/utils";
import { AuthenticatedShell } from "@/components/layout/authenticated-shell";
import { PageHeader } from "@/components/layout/page-header";
import { ClientesLayout } from "@/components/clientes/clientes-layout";
import { FeedbackList } from "@/components/clientes/feedback-list";

export const metadata: Metadata = { title: "Buzón" };
export const dynamic = "force-dynamic";

const FILTERS: { key: FeedbackFilter; label: string }[] = [
  { key: "ABIERTOS", label: "Por atender" },
  { key: "NUEVO", label: "Nuevos" },
  { key: "EN_PROCESO", label: "En proceso" },
  { key: "RESUELTO", label: "Resueltos" },
  { key: "TODOS", label: "Todos" },
];

export default async function BuzonAdminPage({ searchParams }: { searchParams: Promise<{ estado?: string }> }) {
  const employee = await requireAdminPage(FEEDBACK_HREF);
  const { estado } = await searchParams;
  const filter: FeedbackFilter = estado === "TODOS" || isFeedbackStatus(estado) ? (estado as FeedbackFilter) : "ABIERTOS";
  const [{ items, all }, settings] = await Promise.all([listFeedback(filter), getBusinessSettings()]);
  const counts = feedbackCounts(all);
  const countOf = (key: FeedbackFilter) =>
    key === "TODOS" ? all.length : key === "ABIERTOS" ? counts.NUEVO + counts.EN_PROCESO : counts[key];

  return (
    <AuthenticatedShell isAdmin employeeName={employee.name} contentClassName="overflow-hidden">
      <ClientesLayout>
        <div className="mx-auto flex max-w-3xl flex-col gap-4 p-4 sm:p-6">
          <PageHeader level={2} title="Buzón de quejas y sugerencias" />
          <p className="-mt-2 text-sm text-muted-foreground">
            Lo que los clientes escriben en{" "}
            <Link href={FEEDBACK_PUBLIC_HREF} target="_blank" className="underline underline-offset-2">
              {FEEDBACK_PUBLIC_HREF}
            </Link>{" "}
            (link “Quejas y sugerencias” al pie de la tienda). Si dejaron WhatsApp, respóndeles desde aquí; anota qué se
            hizo y márcalo resuelto.
          </p>
          {counts.openComplaints > 0 && (
            <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900" data-testid="buzon-quejas-abiertas">
              {counts.openComplaints} queja{counts.openComplaints === 1 ? "" : "s"} sin resolver.
            </p>
          )}
          <nav aria-label="Estado" className="flex flex-wrap gap-1">
            {FILTERS.map((f) => (
              <Link
                key={f.key}
                href={f.key === "ABIERTOS" ? FEEDBACK_HREF : `${FEEDBACK_HREF}?estado=${f.key}`}
                aria-current={f.key === filter ? "page" : undefined}
                className={cn(
                  "inline-flex min-h-11 items-center rounded-md border px-3 text-sm",
                  f.key === filter ? "border-primary bg-primary text-primary-foreground" : "border-border hover:bg-muted"
                )}
              >
                {f.label} ({countOf(f.key)})
              </Link>
            ))}
          </nav>
          <FeedbackList
            emptyText={filter === "ABIERTOS" ? "Nada pendiente en el buzón." : "No hay mensajes aquí."}
            items={items.map((i) => {
              const wa = i.phone ? toWhatsAppNumber(i.phone) : null;
              return {
                id: i.id,
                kind: i.kind,
                topic: i.topic,
                status: i.status,
                message: i.message,
                name: i.name,
                phone: i.phone,
                orderFolio: i.orderFolio,
                customer: i.customer,
                internalNote: i.internalNote,
                attendedByName: i.attendedByName,
                createdAt: i.createdAt.toISOString(),
                resolvedAt: i.resolvedAt?.toISOString() ?? null,
                whatsAppHref: wa
                  ? `https://wa.me/${wa}?text=${encodeURIComponent(feedbackReplyText(i, settings.publicSiteName))}`
                  : null,
              };
            })}
          />
        </div>
      </ClientesLayout>
    </AuthenticatedShell>
  );
}
