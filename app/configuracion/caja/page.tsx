import type { Metadata } from "next";
import { loadConfigurationPage } from "@/lib/config-page";
import { ConfigSectionPage } from "@/components/configuracion/config-section-page";
import { ShiftSettingsForm } from "@/components/configuracion/shift-settings-form";
import { CashDrawerSettings } from "@/components/configuracion/cash-drawer-settings";
import { getCashDrawerConfig } from "@/lib/cash-drawer";
import { isCashDrawerMode } from "@/lib/cash-drawer-shared";

export const metadata: Metadata = { title: "Configuración · Caja y turnos" };

export default async function ConfiguracionCajaPage() {
  const { actor, settings } = await loadConfigurationPage();
  const drawer = await getCashDrawerConfig();

  return (
    <ConfigSectionPage employeeName={actor.name} title="Caja y turnos" description="Valores sugeridos al abrir turno y reglas del corte de caja.">
      <ShiftSettingsForm initial={settings} />
      <CashDrawerSettings
        initial={{
          mode: isCashDrawerMode(drawer.mode) ? drawer.mode : "APAGADO",
          host: drawer.host ?? "",
          port: drawer.port,
          queue: drawer.queue ?? "",
          pin: drawer.pin,
          openOnCash: drawer.openOnCash,
          lastOpenedAt: drawer.lastOpenedAt?.toISOString() ?? null,
          lastError: drawer.lastError,
          lastErrorAt: drawer.lastErrorAt?.toISOString() ?? null,
        }}
      />
    </ConfigSectionPage>
  );
}
