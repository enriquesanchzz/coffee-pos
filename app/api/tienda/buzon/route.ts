import { after, NextResponse } from "next/server";
import { createFeedback, FeedbackError, notifyFeedbackSlack } from "@/lib/feedback";
import { jsonError, jsonOk, readJsonObject } from "@/lib/public-json";

// Buzón de quejas y sugerencias (/tienda/buzon). Ruta y no Server Action:
// la puerta pública solo deja pasar POST JSON a rutas de la lista
// (server.js). Ver lib/feedback.ts.
export async function POST(request: Request) {
  const body = await readJsonObject(request, 6_000);
  if (body instanceof NextResponse) return body;
  try {
    const id = await createFeedback(body);
    if (id) after(() => notifyFeedbackSlack(id).catch((err) => console.error("[slack] buzón", err)));
    return jsonOk();
  } catch (err) {
    if (err instanceof FeedbackError) return jsonError(err.message);
    console.error("tienda: buzón", err);
    return jsonError("No pudimos guardar tu mensaje. Intenta de nuevo o escríbenos por WhatsApp.", 500);
  }
}
