import { after, NextResponse } from "next/server";
import { notifyOrderWhatsApp } from "@/lib/whatsapp-notify";
import { notifyOrderSlack } from "@/lib/slack";
import { OrderError, placeOnlineOrder, type PlaceOrderInput } from "@/lib/online-store";
import { syncAppTimeZone } from "@/lib/settings";
import { markCartsOrdered } from "@/lib/saved-carts";

// Pedido de la tienda en línea (carrito → /tienda/carrito). Ruta y no Server
// Action: la puerta pública solo deja pasar POST a rutas de la lista y
// rechaza las Server Actions (server.js). Ver lib/online-store.ts.
const MAX_BODY_BYTES = 32_000;

export async function POST(request: Request) {
  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) {
    return NextResponse.json({ ok: false, error: "El pedido es demasiado grande." }, { status: 413 });
  }
  let input: PlaceOrderInput;
  try {
    input = JSON.parse(raw);
    if (!input || typeof input !== "object") throw new Error();
  } catch {
    return NextResponse.json({ ok: false, error: "Solicitud inválida." }, { status: 400 });
  }
  try {
    await syncAppTimeZone();
    const { id, publicToken, folio } = await placeOnlineOrder(input);
    // El WhatsApp de "recibimos tu pedido" y el aviso al canal de Slack salen
    // después de responder, para que el cliente no espere a Meta ni a Slack.
    after(() => notifyOrderWhatsApp(id, "RECIBIDO").catch((err) => console.error("[whatsapp] pedido recibido", err)));
    after(() => notifyOrderSlack(id).catch((err) => console.error("[slack] pedido nuevo", err)));
    // Su carrito guardado ya no está "sin terminar".
    after(() => markCartsOrdered(input.phone).catch((err) => console.error("carrito guardado", err)));
    return NextResponse.json({ ok: true, publicToken, folio });
  } catch (err) {
    if (err instanceof OrderError) {
      return NextResponse.json({ ok: false, error: err.message }, { status: 400 });
    }
    console.error("pedido en línea", err);
    return NextResponse.json(
      { ok: false, error: "No se pudo enviar tu pedido. Intenta de nuevo o llámanos." },
      { status: 500 }
    );
  }
}
