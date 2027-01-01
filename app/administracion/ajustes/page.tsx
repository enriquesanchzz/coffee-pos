import type { Metadata } from "next";
import { requireAdminPage } from "@/lib/admin-page";
import { SETTINGS_HREF } from "@/lib/navigation";
import { AuthenticatedShell } from "@/components/layout/authenticated-shell";
import { SettingsIndex } from "@/components/configuracion/settings-index";

export const metadata: Metadata = { title: "Ajustes" };

export default async function AjustesPage() {
  const actor = await requireAdminPage(SETTINGS_HREF);
  return (
    <AuthenticatedShell isAdmin employeeName={actor.name} contentClassName="overflow-hidden">
      <SettingsIndex />
    </AuthenticatedShell>
  );
}
