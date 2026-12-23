import { NextResponse } from "next/server";
import { createStockAlert, StockAlertError } from "@/lib/stock-alerts";
import { jsonError, jsonOk, readJsonObject } from "@/lib/public-json";

// "Avísame cuando llegue" desde la ficha de un producto agotado. Ruta y no
// Server Action: la puerta pública solo deja pasar POST JSON a rutas de la
// lista (server.js). Ver lib/stock-alerts.ts.
export async function POST(request: Request) {
  const body = await readJsonObject(request, 4_000);
  if (body instanceof NextResponse) return body;
  try {
    await createStockAlert(body);
    return jsonOk();
  } catch (err) {
    if (err instanceof StockAlertError) return jsonError(err.message);
    console.error("tienda: avísame", err);
    return jsonError("No pudimos guardar tu aviso. Intenta de nuevo o escríbenos por WhatsApp.", 500);
  }
}
