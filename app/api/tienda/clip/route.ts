import { after, NextResponse } from "next/server";
import { syncOnlinePayment } from "@/lib/online-payments";
import { jsonOk, readJsonObject } from "@/lib/public-json";

// Aviso de Clip: "algo cambió en este link de pago". No va firmado, así que
// no se le cree: solo hace que se consulte el estado directo con Clip.
export async function POST(request: Request) {
  const body = await readJsonObject(request, 4_000);
  if (body instanceof NextResponse) return body;
  const id = typeof body.id === "string" ? body.id : "";
  if (/^[A-Za-z0-9-]{8,64}$/.test(id)) {
    after(() => syncOnlinePayment({ clipRequestId: id }, 1_000).catch((err) => console.error("[clip] aviso", err)));
  }
  return jsonOk();
}
