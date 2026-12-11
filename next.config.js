/** @type {import('next').NextConfig} */

// Headers de seguridad para todo (POS y sitio público). La CSP no limita
// scripts (Next usa scripts en línea): solo impide que otra página meta el
// sitio en un iframe, cambie la base de los links o mande formularios
// fuera. HSTS solo aplica por https (patadeperro.club); en la red del café
// (http) los navegadores lo ignoran.
const securityHeaders = [
  { key: "Strict-Transport-Security", value: "max-age=31536000" },
  {
    key: "Content-Security-Policy",
    value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'",
  },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), payment=(), usb=()" },
];

const nextConfig = {
  reactStrictMode: true,
  // No anunciar "X-Powered-By: Next.js".
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

module.exports = nextConfig;
