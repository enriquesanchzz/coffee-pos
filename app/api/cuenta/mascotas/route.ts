import { NextResponse } from "next/server";
import { getSignedInCustomer } from "@/lib/customer-account";
import { jsonError, jsonOk, readJsonObject } from "@/lib/public-json";
import { addCustomerPet, SignupError } from "@/lib/public-signup";
import { syncAppTimeZone } from "@/lib/settings";

export const dynamic = "force-dynamic";

// Agrega una mascota a la cuenta (paso 3 del registro). POST { name,
// species, birthDate }. El dueño es siempre quien tiene la sesión.
export async function POST(request: Request) {
  const me = await getSignedInCustomer();
  if (!me) return jsonError("Sin sesión.", 401);
  const body = await readJsonObject(request);
  if (body instanceof NextResponse) return body;
  try {
    await syncAppTimeZone();
    return jsonOk({ pet: await addCustomerPet(me.id, body) });
  } catch (err) {
    if (err instanceof SignupError) return jsonError(err.message);
    throw err;
  }
}
