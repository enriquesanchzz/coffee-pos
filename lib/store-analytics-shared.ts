// Analítica propia de la tienda (lib/store-analytics.ts): reglas sin base
// de datos, para el servidor, el navegador y las pruebas.

export const STORE_EVENT_TYPES = ["VISITA", "VISTA_PRODUCTO", "AGREGAR_CARRITO", "BUSQUEDA", "PEDIDO"] as const;
export type StoreEventKind = (typeof STORE_EVENT_TYPES)[number];

// Periodos del reporte, en días; primero el que se abre.
export const ANALYTICS_PERIODS = [30, 7, 90] as const;
// Se borran solos pasado este tiempo.
export const STORE_EVENT_KEEP_DAYS = 400;

const KNOWN_SOURCES: [RegExp, string][] = [
  [/(^|\.)google\./, "Google"],
  [/(^|\.)bing\.com$/, "Bing"],
  [/(^|\.)duckduckgo\.com$/, "DuckDuckGo"],
  [/(^|\.)(facebook\.com|fb\.com|fb\.me|messenger\.com)$/, "Facebook"],
  [/(^|\.)instagram\.com$/, "Instagram"],
  [/(^|\.)(whatsapp\.com|wa\.me)$/, "WhatsApp"],
  [/(^|\.)tiktok\.com$/, "TikTok"],
  [/(^|\.)(t\.co|twitter\.com|x\.com)$/, "X (Twitter)"],
  [/(^|\.)youtube\.com$/, "YouTube"],
  [/(^|\.)maps\.app\.goo\.gl$/, "Google Maps"],
];

const UTM_NAMES: Record<string, string> = {
  google: "Google",
  facebook: "Facebook",
  fb: "Facebook",
  instagram: "Instagram",
  ig: "Instagram",
  whatsapp: "WhatsApp",
  wa: "WhatsApp",
  tiktok: "TikTok",
};

// De dónde llegó la visita. utm_source (en los links que comparte el
// negocio, p. ej. ?utm_source=whatsapp) manda sobre el referrer.
export function classifySource(input: { referrer?: string | null; utmSource?: string | null; ownHost?: string | null }): string {
  const utm = input.utmSource?.trim().toLowerCase().slice(0, 40);
  if (utm) return UTM_NAMES[utm] ?? capitalize(utm.replace(/[^a-z0-9 ._-]/g, ""));
  let host = "";
  try {
    host = input.referrer ? new URL(input.referrer).hostname.toLowerCase().replace(/^www\./, "") : "";
  } catch {
    host = "";
  }
  if (!host) return "Directo";
  const own = input.ownHost?.toLowerCase().replace(/^www\./, "");
  if (own && host === own) return "Directo";
  for (const [re, name] of KNOWN_SOURCES) if (re.test(host)) return name;
  // WhatsApp y Messenger en el celular abren links con su propio "referrer".
  if (host.startsWith("android-app") || host.includes("whatsapp")) return "WhatsApp";
  return host.slice(0, 60);
}

function capitalize(s: string) {
  return s ? s[0].toUpperCase() + s.slice(1) : "Otro";
}

// Lo buscado se agrupa sin importar mayúsculas ni espacios de más.
export function normalizeQuery(q: string) {
  return q.trim().toLowerCase().replace(/\s+/g, " ").slice(0, 80);
}

const BOT_UA = /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|headless(?!chrome)|lighthouse|curl|wget|python|node-fetch/i;

// Robots y vistas previas de links (WhatsApp, Facebook) no cuentan como visita.
export function isBotUserAgent(ua: string | null | undefined) {
  return !ua || BOT_UA.test(ua);
}

export type FunnelInput = { productId: string; name: string; views: number; carts: number; orders: number };
export type FunnelRow = FunnelInput & {
  cartRate: number | null; // carritos / vistas
  orderRate: number | null; // pedidos / carritos
  flag: "no-convierte" | "no-se-agrega" | null;
};

// Embudo por producto. Marca lo que mucha gente ve pero no agrega (precio,
// fotos, descripción) y lo que se agrega pero no se pide.
export function buildFunnel(rows: FunnelInput[], minViews = 10): FunnelRow[] {
  return rows
    .map((r) => {
      const cartRate = r.views > 0 ? Math.min(1, r.carts / r.views) : null;
      const orderRate = r.carts > 0 ? Math.min(1, r.orders / r.carts) : null;
      let flag: FunnelRow["flag"] = null;
      if (r.views >= minViews && r.carts === 0) flag = "no-se-agrega";
      else if (r.carts >= 3 && r.orders === 0) flag = "no-convierte";
      return { ...r, cartRate, orderRate, flag };
    })
    .sort((a, b) => b.views - a.views || b.orders - a.orders || a.name.localeCompare(b.name));
}

export function rate(part: number, whole: number) {
  return whole > 0 ? Math.round((part / whole) * 1000) / 10 : null;
}
