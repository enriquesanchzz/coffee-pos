import { NextResponse } from "next/server";
import { DuplicatePhoneError, registerWebCustomer, SignupError, type WebSignupInput } from "@/lib/public-signup";
import { syncAppTimeZone } from "@/lib/settings";
import { startCustomerSession } from "@/lib/customer-account";

// Registro en línea (formulario de /registro). Es una ruta y no una Server
// Action a propósito: la puerta pública (server.js) solo deja pasar POST a
// esta dirección y rechaza cualquier Server Action, que se identifican por
// un header y no por la ruta. Ver lib/public-signup.ts.
const MAX_BODY_BYTES = 16_000;

export async function POST(request: Request) {
  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) {
    return NextResponse.json({ ok: false, error: "La solicitud es demasiado grande." }, { status: 413 });
  }
  let input: WebSignupInput;
  try {
    input = JSON.parse(raw);
    if (!input || typeof input !== "object") throw new Error();
  } catch {
    return NextResponse.json({ ok: false, error: "Solicitud inválida." }, { status: 400 });
  }

  try {
    await syncAppTimeZone();
    const { cardCode, customerId, sessionVersion } = await registerWebCustomer(input);
    // Queda con su sesión de la tienda abierta.
    await startCustomerSession(customerId, sessionVersion);
    return NextResponse.json({ ok: true, cardCode });
  } catch (err) {
    if (err instanceof SignupError) {
      return NextResponse.json(
        { ok: false, error: err.message, duplicatePhone: err instanceof DuplicatePhoneError || undefined },
        { status: 400 }
      );
    }
    console.error("registro en línea", err);
    return NextResponse.json(
      { ok: false, error: "No se pudo completar el registro. Intenta de nuevo o escríbenos por WhatsApp." },
      { status: 500 }
    );
  }
}
