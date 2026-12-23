import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { recordStoreEvent } from "@/lib/store-analytics";
import { isPublicRequest } from "@/lib/public-gate";
import { readJsonObject } from "@/lib/public-json";

// Analítica de la tienda (lib/store-analytics.ts). Siempre responde 204:
// el navegador no espera nada y un error aquí no debe notarse en la tienda.
export async function POST(request: Request) {
  const body = await readJsonObject(request, 2_000);
  if (body instanceof NextResponse) return new NextResponse(null, { status: 204 });
  try {
    if (await isPublicRequest()) {
      const h = await headers();
      await recordStoreEvent(body, {
        ip: h.get("x-forwarded-for")?.split(",")[0]?.trim() || "local",
        userAgent: h.get("user-agent"),
      });
    }
  } catch (err) {
    console.error("tienda: analítica", err);
  }
  return new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store" } });
}
