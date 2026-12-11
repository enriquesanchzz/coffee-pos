import { cardAppIcon } from "@/lib/card-app";

// /favicon.ico que piden los navegadores y buscadores por su cuenta (antes
// 404): la huella o el logo del sitio público, en PNG.
export async function GET() {
  const png = await cardAppIcon(192);
  return new Response(new Uint8Array(png), {
    headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=86400", "X-Content-Type-Options": "nosniff" },
  });
}
