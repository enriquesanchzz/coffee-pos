import type { Metadata } from "next";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { isPublicRequest } from "@/lib/public-gate";

export const metadata: Metadata = { title: "Página no encontrada" };

// 404 en español (antes salía la página por defecto de Next en inglés).
// Desde internet (un producto que ya no se vende, un link viejo) lleva a
// la tienda, no al POS.
export default async function NotFound() {
  const fromInternet = await isPublicRequest();
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-3 bg-muted/30 p-6 text-center">
      <p className="text-4xl font-bold" aria-hidden="true">404</p>
      <h1 className="text-lg font-semibold">Página no encontrada</h1>
      <p className="text-sm text-muted-foreground">
        {fromInternet ? "Este producto o página ya no está disponible." : "No encontramos esta página o el registro ya no existe."}
      </p>
      <Link href={fromInternet ? "/tienda" : "/pos"} className={buttonVariants({ variant: "outline" })}>
        {fromInternet ? "Ver la tienda" : "Volver al Punto de Venta"}
      </Link>
    </main>
  );
}
