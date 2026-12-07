import { NextResponse } from "next/server";
import { OrderError, placeOnlineOrder, type PlaceOrderInput } from "@/lib/online-store";
import { syncAppTimeZone } from "@/lib/settings";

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
    const order = await placeOnlineOrder(input);
    return NextResponse.json({ ok: true, ...order });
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
