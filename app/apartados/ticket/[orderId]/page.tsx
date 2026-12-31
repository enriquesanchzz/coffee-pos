import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getCurrentEmployee } from "@/lib/session";
import { getLayaway } from "@/lib/layaways";
import { getBusinessSettings } from "@/lib/settings";
import { PAYMENT_METHOD_LABELS } from "@/lib/settings-shared";
import { formatCurrency } from "@/lib/utils";
import { formatDate, formatDateTime, formatLongDate } from "@/lib/time";
import { TicketDivider, TicketPaper, TicketRow } from "@/components/receipts/ticket-paper";
import { TicketActions } from "@/components/receipts/ticket-actions";

export const metadata: Metadata = { title: "Ticket de apartado" };

export default async function LayawayTicketPage({ params }: { params: Promise<{ orderId: string }> }) {
  const employee = await getCurrentEmployee();
  if (!employee) redirect("/");

  const { orderId } = await params;
  const [layaway, settings] = await Promise.all([getLayaway(orderId), getBusinessSettings()]);
  if (!layaway) notFound();

  return (
    <div className="min-h-screen bg-muted/30 py-6">
      <TicketActions backHref="/pos" />
      <TicketPaper>
        <div className="text-center">
          {settings.logoUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={settings.logoUrl} alt={settings.businessName} className="mx-auto mb-1 h-12 w-auto object-contain" />
          )}
          <p className="text-sm font-bold">{settings.businessName}</p>
          {settings.address && <p>{settings.address}</p>}
          {settings.phone && <p>Tel. {settings.phone}</p>}
        </div>
        <TicketDivider />
        <p className="font-bold">Apartado {layaway.folio}</p>
        <p>{formatDateTime(layaway.createdAt)}</p>
        {layaway.createdBy && <p>Atendió: {layaway.createdBy}</p>}
        <p>Cliente: {layaway.customer.name}</p>
        {layaway.status !== "ACTIVO" && <p className="font-bold">*** {layaway.status} ***</p>}
        <TicketDivider />
        {layaway.items.map((item) => (
          <TicketRow key={item.label} label={`${item.quantity} × ${item.label}`} value={formatCurrency(item.unitPrice * item.quantity)} />
        ))}
        <TicketDivider />
        <TicketRow label="Total" value={formatCurrency(layaway.total)} bold />
        {layaway.payments.map((p) => (
          <TicketRow key={p.id} label={`${formatDate(p.createdAt)} ${PAYMENT_METHOD_LABELS[p.method]}`} value={`-${formatCurrency(p.amount)}`} />
        ))}
        <TicketRow label="Saldo pendiente" value={formatCurrency(layaway.remaining)} bold />
        {layaway.dueAt && (
          <>
            <TicketDivider />
            <p className="text-center">Recoger a más tardar el {formatLongDate(layaway.dueAt)}</p>
          </>
        )}
      </TicketPaper>
    </div>
  );
}
