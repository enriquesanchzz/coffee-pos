import { NextResponse } from "next/server";
import { getStoreVariants } from "@/lib/online-store";
import { getStoreComplements } from "@/lib/complements";
import { getSavedCartLines, saveCart, SavedCartError } from "@/lib/saved-carts";
import { jsonError, jsonOk, readJsonObject } from "@/lib/public-json";

// GET: precios y existencias actuales de las variantes del carrito (el
// carrito vive en el navegador: components/publico/store-cart.ts), o con
// ?recuperar=<token> las líneas de un carrito guardado (lib/saved-carts.ts).
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const token = params.get("recuperar");
  if (token) {
    return NextResponse.json({ lines: await getSavedCartLines(token) }, { headers: { "Cache-Control": "no-store" } });
  }
  const ids = (params.get("ids") ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter((id) => /^[A-Za-z0-9_-]{1,40}$/.test(id))
    .slice(0, 50);
  const variants = ids.length ? await getStoreVariants(ids) : [];
  // Con &sugerencias=1: la sugerencia del carrito (lib/complements.ts).
  const complements =
    params.get("sugerencias") === "1" && variants.length
      ? await getStoreComplements(variants.map((v) => v.productId), { limit: 1, quickAdd: true })
      : undefined;
  return NextResponse.json({ variants, complements }, { headers: { "Cache-Control": "no-store" } });
}

// POST: guarda el carrito al escribir nombre y teléfono (para recordárselo si
// no termina). Ruta y no Server Action: ver server.js.
export async function POST(request: Request) {
  const body = await readJsonObject(request, 8_000);
  if (body instanceof NextResponse) return body;
  try {
    await saveCart(body);
    return jsonOk();
  } catch (err) {
    if (err instanceof SavedCartError) return jsonError(err.message, 429);
    console.error("tienda: guardar carrito", err);
    return jsonError("No se pudo guardar el carrito.", 500);
  }
}
