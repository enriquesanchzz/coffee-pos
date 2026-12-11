import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { cardAppBranding } from "@/lib/card-app";

// Manifiesto por tarjeta: al "Agregar a pantalla de inicio" la app abre
// directo en la tarjeta de ESTE cliente (start_url), sin barra del
// navegador. Solo lleva el nombre del sitio y el color — nada de
// Configuración ni datos del cliente.
export async function GET(_request: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  if (!/^[A-Za-z0-9_-]+$/.test(code)) return new Response("No encontrada", { status: 404 });
  const card = await prisma.loyaltyCard.findUnique({ where: { code }, select: { id: true } });
  if (!card) return new Response("No encontrada", { status: 404 });

  const { name, color } = await cardAppBranding();
  const path = `/lealtad/${code}`;
  const icons = [192, 512].flatMap((size) => [
    { src: `/lealtad/icono/${size}`, sizes: `${size}x${size}`, type: "image/png", purpose: "any" },
    { src: `/lealtad/icono/${size}`, sizes: `${size}x${size}`, type: "image/png", purpose: "maskable" },
  ]);
  const manifest = {
    id: path,
    name: `${name} · Mi tarjeta`,
    short_name: name.length > 12 ? "Mi tarjeta" : name,
    description: `Tu tarjeta de lealtad de ${name}`,
    lang: "es-MX",
    start_url: path,
    scope: path,
    display: "standalone",
    orientation: "portrait",
    background_color: "#ffffff",
    theme_color: color,
    icons,
  };
  return new Response(JSON.stringify(manifest), {
    headers: {
      "Content-Type": "application/manifest+json; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
