// "Chrome en Mac", "Safari en iPhone"… para la lista de sesiones abiertas
// (Mi cuenta). Aproximado: solo para reconocer el equipo.
export function describeUserAgent(ua: string | null | undefined): string {
  if (!ua) return "Equipo desconocido";
  const os = /iPhone/.test(ua)
    ? "iPhone"
    : /iPad/.test(ua)
      ? "iPad"
      : /Android/.test(ua)
        ? "Android"
        : /Mac OS X|Macintosh/.test(ua)
          ? "Mac"
          : /Windows/.test(ua)
            ? "Windows"
            : /Linux/.test(ua)
              ? "Linux"
              : null;
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /OPR\/|Opera/.test(ua)
      ? "Opera"
      : /Firefox\/|FxiOS/.test(ua)
        ? "Firefox"
        : /Chrome\/|CriOS/.test(ua)
          ? "Chrome"
          : /Safari\//.test(ua)
            ? "Safari"
            : null;
  if (browser && os) return `${browser} en ${os}`;
  return browser ?? os ?? "Equipo desconocido";
}
