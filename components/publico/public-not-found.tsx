import Link from "next/link";
import { getBusinessSettings } from "@/lib/settings";
import { buttonVariants } from "@/components/ui/button";
import { PublicShell } from "./public-shell";
import { StoreNav } from "./store-nav";

// 404 de las páginas de clientes (/tienda, /registro, /lealtad): con el
// encabezado y pie de la tienda y un botón para regresar a ella, aunque se
// abra desde la red del café (la 404 general manda al POS en ese caso).
export async function PublicNotFound({ message }: { message: string }) {
  const settings = await getBusinessSettings();
  return (
    <PublicShell settings={settings} nav={<StoreNav signupEnabled={settings.webSignupEnabled} />}>
      <div className="flex flex-col items-center gap-3 py-10 text-center" data-testid="404-publica">
        <p className="text-4xl font-bold" aria-hidden="true">
          404
        </p>
        <h1 className="text-lg font-semibold">Página no encontrada</h1>
        <p className="text-sm text-muted-foreground">{message}</p>
        <Link href="/tienda" className={buttonVariants({ variant: "outline" })}>
          Volver a la tienda
        </Link>
      </div>
    </PublicShell>
  );
}
