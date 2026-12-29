import type { MetadataRoute } from "next";
import { getBusinessSettings } from "@/lib/settings";
import { getStoreCatalog } from "@/lib/online-store";
import { categoryPages } from "@/lib/store-seo";
import { publicSiteOrigin } from "@/lib/public-site";

// Solo páginas públicas e indexables: tienda, categorías, productos, registro y textos
// legales. Nunca tarjetas de lealtad ni pedidos (son de cada cliente).
export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const origin = publicSiteOrigin() ?? `http://localhost:${process.env.PORT || 3000}`;
  const settings = await getBusinessSettings();
  const entries: MetadataRoute.Sitemap = [];
  // Antes de abrir (lib/store-launch.ts) solo la portada "En construcción".
  if (settings.storeComingSoon) entries.push({ url: `${origin}/tienda`, changeFrequency: "daily", priority: 1 });
  if (settings.storeOpen) {
    entries.push({ url: `${origin}/tienda`, changeFrequency: "daily", priority: 1 });
    entries.push({ url: `${origin}/tienda/quiz`, changeFrequency: "weekly", priority: 0.5 });
    const products = await getStoreCatalog();
    // Next no escapa el "&" de las subcategorías y el XML quedaría inválido.
    for (const c of categoryPages(products)) {
      entries.push({ url: `${origin}${c.href.replace(/&/g, "&amp;")}`, changeFrequency: "daily", priority: 0.9 });
    }
    for (const p of products) {
      entries.push({ url: `${origin}/tienda/producto/${p.id}`, changeFrequency: "weekly", priority: 0.8 });
    }
  }
  if (settings.webSignupEnabled) entries.push({ url: `${origin}/registro`, changeFrequency: "monthly", priority: 0.5 });
  entries.push({ url: `${origin}/terminos`, changeFrequency: "yearly", priority: 0.2 });
  entries.push({ url: `${origin}/privacidad`, changeFrequency: "yearly", priority: 0.2 });
  return entries;
}
