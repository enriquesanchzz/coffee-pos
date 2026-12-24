"use client";

import { useEffect } from "react";
import { reportClientError } from "@/actions/system-errors";
import { Button } from "@/components/ui/button";

// Pantalla cuando algo falla al mostrar una página (antes salía la de Next
// en inglés). Lo que falla en el navegador de un empleado queda en
// Administración → Errores; los del servidor (traen digest) ya se
// registraron allá.
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const inStore = typeof window !== "undefined" && window.location.pathname.startsWith("/tienda");

  useEffect(() => {
    if (error.digest) return;
    void reportClientError({ message: `${error.name && error.name !== "Error" ? `${error.name}: ` : ""}${error.message}`, stack: error.stack, path: window.location.pathname }).catch(() => {});
  }, [error]);

  return (
    <main className="flex min-h-[60vh] flex-col items-center justify-center gap-3 p-6 text-center">
      <h1 className="text-lg font-semibold">Algo salió mal</h1>
      <p className="max-w-md text-sm text-muted-foreground">
        {inStore
          ? "No pudimos mostrar esta página. Intenta de nuevo en un momento."
          : "No se pudo mostrar esta pantalla. Ya quedó registrado en Administración → Errores. Intenta de nuevo; si sigue pasando, avisa al administrador."}
      </p>
      {error.digest ? <p className="font-mono text-xs text-muted-foreground">Referencia: {error.digest}</p> : null}
      <div className="flex flex-wrap justify-center gap-2">
        <Button onClick={reset}>Intentar de nuevo</Button>
        <Button variant="outline" onClick={() => window.location.assign(inStore ? "/tienda" : "/pos")}>
          {inStore ? "Ir a la tienda" : "Volver al Punto de Venta"}
        </Button>
      </div>
    </main>
  );
}
