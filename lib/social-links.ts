// Redes sociales del sitio público (Configuración → Sitio web). Se captura
// el usuario ("@patadeperro") o el link, y se guarda siempre el link
// completo de la red que corresponde. Módulo puro.
export const SOCIAL_NETWORKS = [
  { key: "publicInstagram", label: "Instagram", host: "instagram.com", user: /^[A-Za-z0-9._]{1,30}$/, prefix: "" },
  { key: "publicFacebook", label: "Facebook", host: "facebook.com", user: /^[A-Za-z0-9.-]{1,80}$/, prefix: "" },
  { key: "publicTiktok", label: "TikTok", host: "tiktok.com", user: /^[A-Za-z0-9._]{1,24}$/, prefix: "@" },
] as const;
export type SocialKey = (typeof SOCIAL_NETWORKS)[number]["key"];
export type SocialSettings = Record<SocialKey, string | null>;

export function normalizeSocial(key: SocialKey, raw: string): string | null {
  const network = SOCIAL_NETWORKS.find((n) => n.key === key)!;
  const text = raw.trim();
  if (!text) return null;
  const bad = new Error(`Revisa ${network.label}: escribe tu usuario o el link de tu perfil.`);
  let user = text;
  if (text.includes("/")) {
    let url: URL;
    try {
      url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
    } catch {
      throw bad;
    }
    const host = url.hostname.toLowerCase();
    if (host !== network.host && !host.endsWith(`.${network.host}`)) throw bad;
    const path = url.pathname.split("/").filter(Boolean);
    if (key === "publicFacebook") {
      // Perfiles sin nombre de usuario y links de "compartir".
      const id = url.searchParams.get("id");
      if (path[0] === "profile.php" && id && /^\d{1,30}$/.test(id)) return `https://facebook.com/profile.php?id=${id}`;
      if (path.length > 1 && path.length <= 4 && path.every((p) => /^[A-Za-z0-9._-]{1,80}$/.test(p))) {
        return `https://facebook.com/${path.join("/")}`;
      }
    }
    if (path.length !== 1) throw bad;
    user = path[0];
  }
  user = user.replace(/^@/, "");
  if (!network.user.test(user)) throw bad;
  return `https://${network.host}/${network.prefix}${user}`;
}

export function socialLinks(s: SocialSettings): { label: string; href: string }[] {
  return SOCIAL_NETWORKS.flatMap((n) => (s[n.key] ? [{ label: n.label, href: s[n.key]! }] : []));
}
