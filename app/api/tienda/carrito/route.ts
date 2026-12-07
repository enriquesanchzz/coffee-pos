import { NextResponse } from "next/server";
import { getStoreVariants } from "@/lib/online-store";

// Precios y existencias actuales de las variantes del carrito (el carrito
// vive en el navegador: components/publico/store-cart.ts).
export async function GET(request: Request) {
  const ids = (new URL(request.url).searchParams.get("ids") ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter((id) => /^[A-Za-z0-9_-]{1,40}$/.test(id))
    .slice(0, 50);
  const variants = ids.length ? await getStoreVariants(ids) : [];
  return NextResponse.json({ variants }, { headers: { "Cache-Control": "no-store" } });
}
