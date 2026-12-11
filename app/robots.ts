import type { MetadataRoute } from "next";
import { publicSiteOrigin } from "@/lib/public-site";

// Las tarjetas (/lealtad/…) y los pedidos (/tienda/pedido/…) son de cada
// cliente: no se indexan. Lo demás que es público, sí.
export const dynamic = "force-dynamic";

export default function robots(): MetadataRoute.Robots {
  const origin = publicSiteOrigin();
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/lealtad/", "/tienda/pedido/", "/tienda/carrito", "/api/"] },
    sitemap: origin ? `${origin}/sitemap.xml` : undefined,
  };
}
