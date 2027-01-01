import type { Metadata } from "next";
import { requireAdminPage } from "@/lib/admin-page";
import { getBusinessSettings } from "@/lib/settings";
import { getDueReminders } from "@/lib/reminders";
import { getReminderResults } from "@/lib/reminder-results";
import { RESULT_PERIOD_DAYS, RESULT_WINDOW_DAYS } from "@/lib/reminder-results-shared";
import { formatCurrency } from "@/lib/utils";
import { getWhatsAppConfig, isWhatsAppReady } from "@/lib/whatsapp";
import { AuthenticatedShell } from "@/components/layout/authenticated-shell";
import { ClientesLayout } from "@/components/clientes/clientes-layout";
import { EditMessagesButton } from "@/components/clientes/edit-messages-button";
import { ReminderList } from "@/components/clientes/reminder-list";
import { AutoNote, ResultCards, SectionTitle } from "@/components/clientes/result-cards";

export const metadata: Metadata = { title: "Recordatorios" };
export const dynamic = "force-dynamic";

export default async function RecordatoriosPage() {
  const employee = await requireAdminPage("/clientes/recordatorios");

  const settings = await getBusinessSettings();
  const [reminders, whatsapp, results] = await Promise.all([getDueReminders(settings), getWhatsAppConfig(), getReminderResults()]);
  const autoReminders = isWhatsAppReady(whatsapp) && whatsapp.sendReminders;
  const cafe = results.CAFE_TE_EXTRANAMOS;
  const petShop = results.PET_SHOP_RESURTIDO;
  const groups = [
    {
      title: "Cafetería · Te extrañamos",
      note: settings.reminderCafeDays > 0 ? `${settings.reminderCafeDays} días o más sin comprar.` : "Apagado (0 días).",
      reminders: reminders.filter((r) => r.kind === "CAFE_TE_EXTRANAMOS"),
    },
    {
      title: "Pet Shop · Resurtido",
      note: settings.reminderPetShopDays > 0 ? `${settings.reminderPetShopDays} días después de comprar; cada producto puede tener los suyos.` : "Apagado (0 días).",
      reminders: reminders.filter((r) => r.kind === "PET_SHOP_RESURTIDO"),
    },
  ];

  return (
    <AuthenticatedShell isAdmin employeeName={employee.name} contentClassName="overflow-hidden">
      <ClientesLayout action={<EditMessagesButton settings={settings} />}>
        <div className="flex flex-col gap-5 px-4 pb-6 pt-3 md:px-6">
          <ResultCards
            testId="recordatorios-totales"
            sentLabel={`Enviados en ${RESULT_PERIOD_DAYS} días`}
            sent={cafe.sent + petShop.sent}
            boughtLabel="Regresaron"
            bought={cafe.returned + petShop.returned}
            revenue={cafe.revenue + petShop.revenue}
            note={`Regresaron: compraron en los ${RESULT_WINDOW_DAYS} días siguientes.`}
          />
          {autoReminders && (
            <AutoNote>
              WhatsApp automático encendido: salen solos desde las {whatsapp.dailyHour}:00 a quienes aceptaron recibir mensajes. Aquí quedan los demás.
            </AutoNote>
          )}

          {groups.map((g) => (
            <section key={g.title} aria-label={g.title} className="flex flex-col gap-3">
              <SectionTitle note={g.note}>
                {g.title} ({g.reminders.length})
              </SectionTitle>
              <ReminderList reminders={g.reminders} emptyText="Nadie pendiente." />
            </section>
          ))}

          <section aria-label="Resultados" className="flex flex-col gap-3">
            <SectionTitle>Resultados</SectionTitle>
            <div className="rounded-2xl bg-card px-4 py-2">
              <table className="w-full text-base" data-testid="recordatorios-resultados">
                <thead className="text-left text-sm text-muted-foreground">
                  <tr>
                    <th className="py-2 font-medium">Recordatorio</th>
                    <th className="py-2 text-right font-medium">Enviados</th>
                    <th className="py-2 pl-2 text-right font-medium">Regresaron</th>
                    <th className="py-2 pl-2 text-right font-medium">Vendido</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {(
                    [
                      ["Cafetería · Te extrañamos", cafe],
                      ["Pet Shop · Resurtido", petShop],
                    ] as const
                  ).map(([label, r]) => (
                    <tr key={label}>
                      <td className="py-3">{label}</td>
                      <td className="py-3 text-right tabular-nums">{r.sent}</td>
                      <td className="py-3 pl-2 text-right tabular-nums">
                        {r.returned}
                        {r.sent > 0 && <span className="text-muted-foreground"> ({r.rate}%)</span>}
                      </td>
                      <td className="py-3 pl-2 text-right tabular-nums">{formatCurrency(r.revenue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </ClientesLayout>
    </AuthenticatedShell>
  );
}
