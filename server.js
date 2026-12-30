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
//    (PUBLIC_PATHS: tarjeta de lealtad, registro, aviso de privacidad,
//    fotos, archivos de Next; PUBLIC_POST_PATHS: el envío del registro);
//    todo lo demás —POS, administración, Server Actions, APIs— responde 404 aunque
//    alguien cambie el Host o el túnel se configure mal. La red del café
//    sigue entrando por PORT sin cambios. Ver docs/CONTINUE.md.
const { createServer } = require("node:http");
const next = require("next");

const port = Number(process.env.PORT || 3000);
const hostname = process.env.HOSTNAME || "0.0.0.0";
const trustProxy = process.env.TRUST_PROXY === "1";
// Igual que PUBLIC_GATE_HEADER en lib/public-gate.ts.
const PUBLIC_GATE_HEADER = "x-puerta-publica";

// Rutas que se pueden ver desde internet (GET/HEAD): tarjeta de lealtad,
// registro en línea y aviso de privacidad, con sus imágenes y archivos.
const PUBLIC_PATHS = [
  /^\/lealtad\/[A-Za-z0-9_-]+\/?$/,
  // Tarjeta en la pantalla de inicio: manifiesto, ícono y service worker.
  /^\/lealtad\/[A-Za-z0-9_-]+\/manifest\.webmanifest$/,
  /^\/lealtad\/icono\/(180|192|512)$/,
  /^\/lealtad\/sw\.js$/,
  /^\/registro\/?$/,
  /^\/privacidad\/?$/,
  /^\/terminos\/?$/,
  /^\/sitemap\.xml$/,
  /^\/robots\.txt$/,
  /^\/tienda\/?$/,
  /^\/tienda\/carrito\/?$/,
  // Buzón de quejas y sugerencias (lib/feedback.ts).
  /^\/tienda\/buzon\/?$/,
  // Quiz "¿Qué le compro?" (lib/store-quiz.ts).
  /^\/tienda\/quiz\/?$/,
  /^\/tienda\/(producto|pedido)\/[A-Za-z0-9_-]+\/?$/,
  /^\/api\/tienda\/carrito$/,
  // Cuenta del cliente (teléfono + contraseña, lib/customer-account.ts).
  /^\/cuenta(\/entrar|\/contrasena)?\/?$/,
  /^\/api\/cuenta\/favoritos$/,
  // Webhook de WhatsApp (verificación de Meta).
  /^\/api\/whatsapp\/webhook$/,
  /^\/media\/[A-Za-z0-9_-]+\.webp$/,
  /^\/_next\/static\//,
  /^\/icon\.svg$/,
  /^\/favicon\.ico$/,
];

// Únicos POST desde internet: el registro, el pedido de la tienda, su
// cupón, "Avísame cuando llegue" y el carrito guardado, la cuenta
// del cliente (entrar, salir, contraseña, favoritos, mascotas) y los avisos de WhatsApp (firmados por Meta, app/api/whatsapp/webhook) (rutas,
// no Server Actions). Las Server Actions se eligen por el header Next-Action,
// no por la ruta, así que cualquier petición que lo traiga se rechaza: si
// no, un POST a una ruta pública podría ejecutar acciones internas.
const PUBLIC_POST_PATHS = [
  /^\/api\/registro$/,
  // evento: analítica anónima de la tienda (lib/store-analytics.ts).
  // encuesta: opinión del pedido entregado (lib/reviews.ts).
  // buzon: quejas y sugerencias (lib/feedback.ts).
  /^\/api\/tienda\/(pedido|cupon|avisame|carrito|evento|encuesta|buzon)$/,
  // Avisos de Clip, sin firma: solo disparan una consulta (lib/online-payments.ts).
  /^\/api\/tienda\/clip$/,
  /^\/api\/whatsapp\/webhook$/,
  /^\/api\/cuenta\/(entrar|salir|contrasena|favoritos|mascotas)$/,
];

function isPublicRequest(req) {
  if (req.headers["next-action"]) return false;
  const path = (req.url || "/").split("?")[0];
  // Sin escapes, salvo los corchetes de las rutas dinámicas en los archivos
  // de Next (/_next/static/chunks/app/lealtad/%5Bcode%5D/page-….js).
  const unescaped = path.startsWith("/_next/static/") ? path.replace(/%5B|%5D/gi, "") : path;
  if (path.includes("..") || unescaped.includes("%")) return false;
  if (req.method === "GET" || req.method === "HEAD") return PUBLIC_PATHS.some((re) => re.test(path));
  if (req.method === "POST") {
    const type = String(req.headers["content-type"] || "");
    return type.startsWith("application/json") && PUBLIC_POST_PATHS.some((re) => re.test(path));
  }
  return false;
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
      // La portada del dominio es la tienda (que manda al registro si está
      // cerrada).
      if ((req.method === "GET" || req.method === "HEAD") && (req.url === "/" || req.url?.startsWith("/?"))) {
        res.writeHead(302, { Location: "/tienda" });
        res.end();
        return;
      }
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
