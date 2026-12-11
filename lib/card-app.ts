import "server-only";
import sharp from "sharp";
import { getBusinessSettings } from "./settings";
import { getThemeSettings } from "./theme";
import { MEDIA_PREFIX, readStoredImage } from "./uploads";

// La tarjeta de lealtad como "app" en la pantalla de inicio del celular
// (sin Apple/Google Wallet, que piden cuentas de desarrollador): un
// manifiesto por tarjeta (app/lealtad/[code]/manifest.webmanifest) y el
// ícono que aquí se dibuja (app/lealtad/icono/[size]).
//
// El ícono usa el logo del sitio público (Administración → Sitio web) si
// está subido a /media/; si no, una huella sobre el color de la marca. Un
// logo con link externo (https://) no se descarga desde el servidor.

export const CARD_ICON_SIZES = [180, 192, 512] as const;
export type CardIconSize = (typeof CARD_ICON_SIZES)[number];

export function parseCardIconSize(value: string): CardIconSize | null {
  const n = Number(value);
  return (CARD_ICON_SIZES as readonly number[]).includes(n) ? (n as CardIconSize) : null;
}

export async function cardAppBranding() {
  const [settings, theme] = await Promise.all([getBusinessSettings(), getThemeSettings()]);
  return {
    name: settings.publicSiteName,
    logoUrl: settings.publicLogoUrl,
    color: theme.color,
  };
}

function pawSvg(size: number, color: string) {
  // Huella centrada, con margen suficiente para íconos "maskable" (Android
  // recorta hasta un círculo del 80%).
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 100 100">
  <rect width="100" height="100" fill="${color}"/>
  <g fill="#f7f3ee">
    <ellipse cx="50" cy="62" rx="15" ry="12.5"/>
    <ellipse cx="31" cy="46" rx="6" ry="8" transform="rotate(-22 31 46)"/>
    <ellipse cx="42.5" cy="35" rx="6" ry="8" transform="rotate(-8 42.5 35)"/>
    <ellipse cx="57.5" cy="35" rx="6" ry="8" transform="rotate(8 57.5 35)"/>
    <ellipse cx="69" cy="46" rx="6" ry="8" transform="rotate(22 69 46)"/>
  </g>
</svg>`);
}

const iconCache = new Map<string, Buffer>();

export async function cardAppIcon(size: CardIconSize): Promise<Buffer> {
  const { logoUrl, color } = await cardAppBranding();
  const key = `${size}|${color}|${logoUrl ?? ""}`;
  const cached = iconCache.get(key);
  if (cached) return cached;

  let png: Buffer | null = null;
  if (logoUrl?.startsWith(MEDIA_PREFIX)) {
    const logo = await readStoredImage(logoUrl.slice(MEDIA_PREFIX.length));
    if (logo) {
      try {
        const inner = Math.round(size * 0.7);
        const resized = await sharp(logo)
          .resize({ width: inner, height: inner, fit: "contain", background: "#ffffff" })
          .flatten({ background: "#ffffff" })
          .png()
          .toBuffer();
        png = await sharp({ create: { width: size, height: size, channels: 3, background: "#ffffff" } })
          .composite([{ input: resized, gravity: "center" }])
          .png()
          .toBuffer();
      } catch {
        png = null;
      }
    }
  }
  png ??= await sharp(pawSvg(size, color)).png().toBuffer();

  if (iconCache.size > 30) iconCache.clear();
  iconCache.set(key, png);
  return png;
}
