import { NextResponse } from "next/server";
import { submitSurvey, SurveyInputError } from "@/lib/reviews";
import { jsonError, jsonOk, readJsonObject } from "@/lib/public-json";

// Encuesta del pedido entregado, desde /tienda/pedido/<token> (lib/reviews.ts).
// Ruta y no Server Action: la puerta pública solo deja pasar POST JSON a
// rutas de la lista (server.js). El token del pedido es la llave.
export async function POST(request: Request) {
  const body = await readJsonObject(request, 20_000);
  if (body instanceof NextResponse) return body;
  const token = typeof body.token === "string" ? body.token.slice(0, 40) : "";
  if (!/^[A-Za-z0-9_-]{8,40}$/.test(token)) return jsonError("No encontramos ese pedido.", 404);
  try {
    await submitSurvey(token, body);
    return jsonOk();
  } catch (err) {
    if (err instanceof SurveyInputError) return jsonError(err.message);
    console.error("tienda: encuesta", err);
    return jsonError("No pudimos guardar tu opinión. Intenta de nuevo o escríbenos por WhatsApp.", 500);
  }
}
