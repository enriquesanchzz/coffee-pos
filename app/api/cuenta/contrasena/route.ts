import { NextResponse } from "next/server";
import { AccountError, changePassword, setFirstPasswordFromCard, setPasswordWithLink } from "@/lib/customer-account";
import { jsonError, jsonOk, readJsonObject } from "@/lib/public-json";

// Crear o cambiar la contraseña de la cuenta:
//   { link, password }          link de un solo uso que genera caja
//   { tarjeta, password }       primera contraseña desde la tarjeta
//   { current, password }       con sesión, cambiar la actual
// Las tres dejan la sesión abierta y cierran las de otros celulares.
export async function POST(request: Request) {
  const body = await readJsonObject(request);
  if (body instanceof NextResponse) return body;
  try {
    if (typeof body.link === "string") await setPasswordWithLink({ token: body.link, password: body.password });
    else if (typeof body.tarjeta === "string") await setFirstPasswordFromCard({ cardCode: body.tarjeta, password: body.password });
    else await changePassword({ current: body.current, password: body.password });
    return jsonOk();
  } catch (err) {
    if (err instanceof AccountError) return jsonError(err.message);
    console.error("cuenta: contraseña", err);
    return jsonError("No pudimos guardar tu contraseña. Intenta de nuevo.", 500);
  }
}
