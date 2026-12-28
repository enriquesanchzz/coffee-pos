// Banners de la tienda (Administración → Diseño de tienda), sin dependencias
// del servidor: lo usan el formulario, las acciones y las pruebas unitarias.

export const BANNER_TITLE_MAX = 80;
export const BANNER_LINK_MAX = 300;
export const BANNER_SECONDS_MIN = 2;
export const BANNER_SECONDS_MAX = 30;
export const BANNERS_MAX = 10;

export type StoreBannerView = { id: string; imageUrl: string; title: string; linkUrl: string | null };

// Adónde lleva el banner: una página de la tienda (/tienda/…) o una
// dirección https://. Vacío = el banner no es link.
export function normalizeBannerLink(value: string): string | null {
  const link = value.trim();
  if (!link) return null;
  if (link.length > BANNER_LINK_MAX) throw new Error(`El link puede tener hasta ${BANNER_LINK_MAX} caracteres.`);
  if (/^\/tienda(\/|\?|#|$)/.test(link) && !link.startsWith("//")) return link;
  try {
    const url = new URL(link);
    if (url.protocol === "https:") return url.toString();
  } catch {
    // cae al error de abajo
  }
  throw new Error("El link debe ser una página de la tienda (empieza con /tienda) o una dirección https://.");
}

export function validBannerSeconds(value: number): boolean {
  return Number.isInteger(value) && value >= BANNER_SECONDS_MIN && value <= BANNER_SECONDS_MAX;
}

// ¿Se ve hoy? Encendido y dentro de sus fechas ("YYYY-MM-DD" en la zona del
// negocio; null = sin límite).
export function bannerLive(b: { isActive: boolean; startsOn: string | null; endsOn: string | null }, today: string): boolean {
  if (!b.isActive) return false;
  if (b.startsOn && b.startsOn > today) return false;
  if (b.endsOn && b.endsOn < today) return false;
  return true;
}
