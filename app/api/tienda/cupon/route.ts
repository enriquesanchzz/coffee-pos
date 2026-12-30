import { NextResponse } from "next/server";
import { getSignedInCustomer } from "@/lib/customer-account";
import { OrderError, quoteStoreCoupon } from "@/lib/online-store";
import { jsonError, jsonOk, readJsonObject } from "@/lib/public-json";
import { syncAppTimeZone } from "@/lib/settings";

export const dynamic = "force-dynamic";

// POST { items, code }: cuánto descuenta un cupón o código en el carrito, con
// los precios del servidor. Solo consulta; se aparta al hacer el pedido
// (lib/online-store.ts). Uno personal exige la sesión de su dueño.
export async function POST(request: Request) {
  const body = await readJsonObject(request);
  if (body instanceof NextResponse) return body;
  try {
    await syncAppTimeZone();
    const me = await getSignedInCustomer();
    return jsonOk(await quoteStoreCoupon(body, me?.id ?? null));
  } catch (err) {
    if (err instanceof OrderError) return jsonError(err.message);
    console.error("tienda: cupón", err);
    return jsonError("No se pudo calcular tu descuento. Intenta de nuevo.", 500);
  }
}
