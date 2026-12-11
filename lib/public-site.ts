import "server-only";

// Dominio público (https://patadeperro.club) para URLs absolutas: canónica,
// Open Graph, sitemap y JSON-LD. null si no está configurado (desarrollo).
export function publicSiteOrigin(): string | null {
  const site = (process.env.NEXT_PUBLIC_SITE_URL || process.env.PUBLIC_SITE_URL || "").trim().replace(/\/+$/, "");
  return /^https?:\/\//.test(site) ? site : null;
}

export function absoluteUrl(pathOrUrl: string | null | undefined): string | undefined {
  if (!pathOrUrl) return undefined;
  if (/^https?:\/\//.test(pathOrUrl)) return pathOrUrl;
  const origin = publicSiteOrigin();
  return origin ? `${origin}${pathOrUrl.startsWith("/") ? "" : "/"}${pathOrUrl}` : undefined;
}
