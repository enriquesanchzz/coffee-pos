import { NextResponse } from "next/server";
import { AccountError, getFavoriteIds, getSignedInCustomer, replaceFavoriteIds } from "@/lib/customer-account";
import { jsonError, jsonOk, readJsonObject } from "@/lib/public-json";

export const dynamic = "force-dynamic";

// Favoritos de la cuenta. GET: la lista guardada. POST { ids }: la
// reemplaza (el navegador manda la suya ya combinada).
export async function GET() {
  const me = await getSignedInCustomer();
  if (!me) return jsonError("Sin sesión.", 401);
  return jsonOk({ ids: await getFavoriteIds(me.id) });
}

export async function POST(request: Request) {
  const me = await getSignedInCustomer();
  if (!me) return jsonError("Sin sesión.", 401);
  const body = await readJsonObject(request, 16_000);
  if (body instanceof NextResponse) return body;
  try {
    return jsonOk({ ids: await replaceFavoriteIds(me.id, body.ids) });
  } catch (err) {
    if (err instanceof AccountError) return jsonError(err.message);
    throw err;
  }
}
