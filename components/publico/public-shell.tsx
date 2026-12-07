import Link from "next/link";
import type { BusinessSettings } from "@/lib/settings-shared";

// Marco de las páginas para clientes (registro, tarjeta, aviso de
// privacidad): la marca del sitio público (Administración → Sitio web) en
// vez de la del POS, pensado para el celular.
export function PublicShell({
  settings,
  children,
}: {
  settings: Pick<BusinessSettings, "publicSiteName" | "publicLogoUrl" | "address" | "phone">;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-screen flex-col items-center bg-muted/30 px-4 py-8">
      <header className="mb-6 flex flex-col items-center gap-2">
        {settings.publicLogoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={settings.publicLogoUrl} alt={settings.publicSiteName} className="h-20 w-auto max-w-[240px] object-contain" />
        ) : (
          <p className="text-2xl font-bold tracking-tight">{settings.publicSiteName}</p>
        )}
      </header>
      <main className="w-full max-w-md">{children}</main>
      <footer className="mt-8 flex max-w-md flex-col items-center gap-1 text-center text-xs text-muted-foreground">
        {(settings.address || settings.phone) && <p>{[settings.address, settings.phone].filter(Boolean).join(" · ")}</p>}
        <Link href="/privacidad" className="inline-flex min-h-11 items-center underline">
          Aviso de privacidad
        </Link>
      </footer>
    </div>
  );
}
