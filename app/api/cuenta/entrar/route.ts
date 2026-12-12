import { NextResponse } from "next/server";
import { AccountError, signInCustomer } from "@/lib/customer-account";
import { jsonError, jsonOk, readJsonObject } from "@/lib/public-json";

// Entrar a la cuenta de la tienda (teléfono + contraseña). Ruta y no Server
// Action: la puerta pública solo deja pasar POST JSON a rutas permitidas.
export async function POST(request: Request) {
  const body = await readJsonObject(request);
  if (body instanceof NextResponse) return body;
  try {
    await signInCustomer({ phone: body.phone, password: body.password });
    return jsonOk();
  } catch (err) {
    if (err instanceof AccountError) return jsonError(err.message);
    console.error("cuenta: entrar", err);
    return jsonError("No pudimos iniciar tu sesión. Intenta de nuevo.", 500);
  }
}
