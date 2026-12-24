import type { Metadata } from "next";
import { loadConfigurationPage } from "@/lib/config-page";
import { getChecklistAdmin } from "@/lib/checklists";
import { ConfigSectionPage } from "@/components/configuracion/config-section-page";
import { ChecklistEditor } from "@/components/checklists/checklist-editor";

export const metadata: Metadata = { title: "Configuración · Checklists" };
export const dynamic = "force-dynamic";

export default async function ConfiguracionChecklistsPage() {
  const { actor } = await loadConfigurationPage();
  const lists = await getChecklistAdmin();
  return (
    <ConfigSectionPage
      employeeName={actor.name}
      title="Checklists"
      description="Listas de apertura, cierre y revisión semanal que el equipo marca en Checklists. Se reinician solas cada día o cada semana; aquí ves si se completaron."
    >
      <ChecklistEditor lists={lists} />
    </ConfigSectionPage>
  );
}
