import type { Metadata } from "next";
import { getThemeSettings, themeCssVars } from "@/lib/theme";
import { getBusinessSettings, syncAppTimeZone } from "@/lib/settings";
import { FONT_VARIABLE_CLASSES } from "@/lib/fonts";
import { cn } from "@/lib/utils";
import { TimeZoneSync } from "@/components/layout/time-zone-sync";
import { BusinessSettingsProvider } from "@/components/layout/business-settings-context";
import { ToastProvider } from "@/components/ui/toast";
import { isPublicRequest, publicSettings } from "@/lib/public-gate";
import { publicSiteOrigin } from "@/lib/public-site";
import "./globals.css";

// Nombre del negocio desde Configuración → Negocio (antes fijo). Desde
// internet (tienda, tarjeta, registro) nada del POS: la descripción y el
// ícono son los del sitio público; cada página puede poner los suyos.
export async function generateMetadata(): Promise<Metadata> {
  const [{ businessName, publicSiteName }, fromInternet] = await Promise.all([getBusinessSettings(), isPublicRequest()]);
  if (fromInternet) {
    const origin = publicSiteOrigin();
    return {
      title: { default: publicSiteName, template: `%s · ${publicSiteName}` },
      description: `${publicSiteName}: tienda en línea y tarjeta de lealtad.`,
      metadataBase: origin ? new URL(origin) : undefined,
      icons: { icon: [{ url: "/lealtad/icono/192", type: "image/png" }], apple: "/lealtad/icono/180" },
    };
  }
  return {
    title: { default: `${businessName} POS`, template: `%s · ${businessName}` },
    description: `Punto de venta para ${businessName}`,
  };
}

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [theme, timeZone, allSettings, fromInternet] = await Promise.all([
    getThemeSettings(),
    syncAppTimeZone(),
    getBusinessSettings(),
    isPublicRequest(),
  ]);
  // Estos ajustes viajan al navegador: desde internet, solo los públicos.
  const settings = fromInternet ? publicSettings(allSettings) : allSettings;

  return (
    <html
      lang="es"
      className={cn(FONT_VARIABLE_CLASSES, theme.mode === "oscuro" && "dark")}
      style={themeCssVars(theme)}
    >
      <body>
        <TimeZoneSync timeZone={timeZone} />
        <BusinessSettingsProvider value={settings}>
          <ToastProvider>{children}</ToastProvider>
        </BusinessSettingsProvider>
      </body>
    </html>
  );
}
