// Servidor de producción (pm2 → npm start). Es `next start` con dos
// cambios:
//
// 1. X-Forwarded-For / X-Real-IP se reemplazan por la IP real de la
//    conexión. La app se sirve directo en la red del café (sin proxy), así
//    que esos headers los escribe el cliente — con ellos cualquiera podía
//    cambiar de "IP" en cada intento y saltarse el límite de intentos de PIN
//    (lib/rate-limit.ts). Si algún día se pone un proxy (Caddy/nginx)
//    enfrente, TRUST_PROXY=1 respeta el header que ese proxy ponga.
//
// 2. Puerta pública (PUBLIC_PORT, p. ej. 3001): un segundo puerto, solo en
//    127.0.0.1, al que se conecta el túnel de Cloudflare (cloudflared) para
//    publicar el dominio. Ahí solo pasan las rutas pensadas para clientes
//    (PUBLIC_PATHS: tarjeta de lealtad, fotos, archivos de Next); todo lo
//    demás —POS, administración, Server Actions, APIs— responde 404 aunque
//    alguien cambie el Host o el túnel se configure mal. La red del café
//    sigue entrando por PORT sin cambios. Ver docs/CONTINUE.md.
const { createServer } = require("node:http");
const next = require("next");

const port = Number(process.env.PORT || 3000);
const hostname = process.env.HOSTNAME || "0.0.0.0";
const trustProxy = process.env.TRUST_PROXY === "1";
// Igual que PUBLIC_GATE_HEADER en lib/public-gate.ts.
const PUBLIC_GATE_HEADER = "x-puerta-publica";

// Rutas que se pueden ver desde internet. Solo GET/HEAD: la tarjeta es de
// solo lectura y así ninguna Server Action (POST) cruza la puerta.
const PUBLIC_PATHS = [
  /^\/lealtad\/[A-Za-z0-9_-]+\/?$/,
  /^\/media\/[A-Za-z0-9_-]+\.webp$/,
  /^\/_next\/static\//,
  /^\/icon\.svg$/,
  /^\/favicon\.ico$/,
];

function isPublicRequest(req) {
  if (req.method !== "GET" && req.method !== "HEAD") return false;
  const path = (req.url || "/").split("?")[0];
  if (path.includes("..") || path.includes("%")) return false;
  return PUBLIC_PATHS.some((re) => re.test(path));
}

const app = next({ dev: false, hostname, port });
const handle = app.getRequestHandler();

app.prepare().then(() => {
  createServer((req, res) => {
    if (!trustProxy) {
      req.headers["x-forwarded-for"] = req.socket.remoteAddress || "unknown";
      delete req.headers["x-real-ip"];
    }
    // Solo la puerta pública lo pone; desde la red del café no se acepta.
    delete req.headers[PUBLIC_GATE_HEADER];
    handle(req, res);
  }).listen(port, hostname, () => {
    console.log(`> Listo en http://${hostname}:${port}`);
  });

  // .env ya está cargado después de prepare().
  const publicPort = Number(process.env.PUBLIC_PORT || 0);
  if (publicPort) {
    createServer((req, res) => {
      if (!isPublicRequest(req)) {
        res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
        res.end("No encontrada");
        return;
      }
      // Solo cloudflared (en esta misma Mac) llega a este puerto; la IP real
      // del visitante viene en CF-Connecting-IP.
      const visitor = req.headers["cf-connecting-ip"];
      req.headers["x-forwarded-for"] = typeof visitor === "string" && visitor ? visitor : "public";
      delete req.headers["x-real-ip"];
      // app/layout.tsx manda al navegador solo ajustes públicos (nada de
      // wifi, RFC ni seguridad) cuando la petición viene de internet.
      req.headers[PUBLIC_GATE_HEADER] = "1";
      handle(req, res);
    }).listen(publicPort, "127.0.0.1", () => {
      console.log(`> Puerta pública en http://127.0.0.1:${publicPort} (solo rutas de clientes)`);
    });
  }
});
