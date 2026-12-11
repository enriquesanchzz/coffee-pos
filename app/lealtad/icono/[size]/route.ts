import type { NextRequest } from "next/server";
import { cardAppIcon, parseCardIconSize } from "@/lib/card-app";

// Ícono de la tarjeta de lealtad en la pantalla de inicio (ver
// lib/card-app.ts). Público: lo pide el celular del cliente.
export async function GET(_request: NextRequest, { params }: { params: Promise<{ size: string }> }) {
  const size = parseCardIconSize((await params).size);
  if (!size) return new Response("No encontrado", { status: 404 });
  const png = await cardAppIcon(size);
  return new Response(new Uint8Array(png), {
    headers: {
      "Content-Type": "image/png",
      // Corto: si cambian el logo o el color, el ícono nuevo llega pronto.
      "Cache-Control": "public, max-age=3600",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
