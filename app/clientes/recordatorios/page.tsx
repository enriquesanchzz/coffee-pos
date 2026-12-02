import type { Metadata } from "next";
import { requireAdminPage } from "@/lib/admin-page";
import { getBusinessSettings } from "@/lib/settings";
import { getDueReminders } from "@/lib/reminders";
import { AuthenticatedShell } from "@/components/layout/authenticated-shell";
import { PageHeader } from "@/components/layout/page-header";
import { ClientesLayout } from "@/components/clientes/clientes-layout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ReminderList } from "@/components/clientes/reminder-list";
import { ReminderSettingsForm } from "@/components/configuracion/reminder-settings-form";

export const metadata: Metadata = { title: "Recordatorios" };
export const dynamic = "force-dynamic";

export default async function RecordatoriosPage() {
  const employee = await requireAdminPage("/clientes/recordatorios");

  const settings = await getBusinessSettings();
  const reminders = await getDueReminders(settings);
  const cafe = reminders.filter((r) => r.kind === "CAFE_TE_EXTRANAMOS");
  const petShop = reminders.filter((r) => r.kind === "PET_SHOP_RESURTIDO");

  return (
    <AuthenticatedShell isAdmin employeeName={employee.name} contentClassName="overflow-hidden">
      <ClientesLayout>
      <div className="mx-auto flex max-w-3xl flex-col gap-4 p-4 sm:p-6">
        <PageHeader level={2} title="Recordatorios" />
        <p className="-mt-2 text-sm text-muted-foreground">
          Mensajes listos para mandar por WhatsApp. Al enviarlo u omitirlo sale de la lista, y vuelve a salir solo si el
          cliente compra otra vez. Días y mensajes, abajo en{" "}
          <a href="#ajustes-recordatorios" className="underline">
            Ajustes
          </a>
          .
        </p>

        <Card>
          <CardHeader>
            <CardTitle>
              Cafetería · Te extrañamos ({cafe.length})
            </CardTitle>
            <p className="text-sm text-muted-foreground">
              {settings.reminderCafeDays > 0
                ? `Clientes con ${settings.reminderCafeDays} días o más sin comprar en Cafetería.`
                : "Apagado (0 días)."}
            </p>
          </CardHeader>
          <CardContent>
            <ReminderList reminders={cafe} emptyText="Nadie pendiente." />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>
              Pet Shop · Resurtido ({petShop.length})
            </CardTitle>
            <p className="text-sm text-muted-foreground">
              {settings.reminderPetShopDays > 0
                ? `${settings.reminderPetShopDays} días después de comprar un producto de Pet Shop (cada producto puede tener sus propios días y mensaje).`
                : "Apagado (0 días)."}
            </p>
          </CardHeader>
          <CardContent>
            <ReminderList reminders={petShop} emptyText="Nadie pendiente." />
          </CardContent>
        </Card>

        {/* Ajustes (antes en Configuración → Recordatorios). Guardar pide
            sesión de Administración con password. */}
        <div id="ajustes-recordatorios" className="flex scroll-mt-4 flex-col gap-2">
          <h2 className="text-lg font-semibold">Ajustes</h2>
          <ReminderSettingsForm initial={settings} />
        </div>
      </div>
      </ClientesLayout>
    </AuthenticatedShell>
  );
}
