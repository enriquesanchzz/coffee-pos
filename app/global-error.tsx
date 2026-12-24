"use client";

import { useEffect } from "react";
import { reportClientError } from "@/actions/system-errors";

// Último recurso: falla el layout principal. Sin estilos del sistema (el
// layout no cargó), por eso va con estilos en línea.
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    if (error.digest) return;
    void reportClientError({ message: error.message, stack: error.stack, path: window.location.pathname }).catch(() => {});
  }, [error]);

  return (
    <html lang="es">
      <body style={{ fontFamily: "system-ui, sans-serif", display: "flex", minHeight: "100vh", alignItems: "center", justifyContent: "center", margin: 0 }}>
        <main style={{ textAlign: "center", padding: 24 }}>
          <h1 style={{ fontSize: 18 }}>Algo salió mal</h1>
          <p style={{ fontSize: 14, color: "#555" }}>No se pudo cargar el sistema. Intenta de nuevo en un momento.</p>
          {error.digest ? <p style={{ fontSize: 12, color: "#777", fontFamily: "monospace" }}>Referencia: {error.digest}</p> : null}
          <button type="button" onClick={reset} style={{ padding: "8px 16px", fontSize: 14 }}>
            Intentar de nuevo
          </button>
        </main>
      </body>
    </html>
  );
}
