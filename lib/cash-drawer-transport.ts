import { connect } from "node:net";
import { spawn } from "node:child_process";

// Manda bytes a la impresora de tickets. Sin "server-only" para probarlo con
// node:test; solo lo usa el servidor (lib/cash-drawer.ts).

const TIMEOUT_MS = 4_000;

// Impresora en red: casi todas las térmicas escuchan "RAW" en el 9100.
export function sendToNetworkPrinter(host: string, port: number, bytes: Uint8Array): Promise<void> {
  return new Promise((resolve, reject) => {
    const socket = connect({ host, port });
    let done = false;
    const finish = (err?: Error) => {
      if (done) return;
      done = true;
      socket.destroy();
      if (err) reject(err);
      else resolve();
    };
    socket.setTimeout(TIMEOUT_MS, () => finish(new Error(`La impresora ${host}:${port} no respondió.`)));
    socket.on("error", (err: NodeJS.ErrnoException) =>
      finish(
        new Error(
          err.code === "ECONNREFUSED"
            ? `La impresora ${host}:${port} rechazó la conexión. Revisa la IP y el puerto.`
            : err.code === "EHOSTUNREACH" || err.code === "ENETUNREACH" || err.code === "ENOTFOUND"
              ? `No se encontró la impresora ${host}. ¿Está prendida y en la misma red?`
              : `No se pudo conectar con la impresora (${err.code ?? err.message}).`
        )
      )
    );
    socket.on("connect", () => socket.end(Buffer.from(bytes), () => finish()));
  });
}

// Impresora USB en la computadora del servidor: se manda "en crudo" a su cola
// de impresión (CUPS en Mac y Linux). El comando se puede cambiar con
// CASH_DRAWER_LP (pruebas).
export function sendToPrinterQueue(queue: string, bytes: Uint8Array): Promise<void> {
  const command = process.env.CASH_DRAWER_LP?.trim() || "lp";
  return new Promise((resolve, reject) => {
    const child = spawn(command, ["-d", queue, "-o", "raw"], { stdio: ["pipe", "ignore", "pipe"] });
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error("La impresora no respondió a tiempo."));
    }, TIMEOUT_MS);
    child.stderr.on("data", (chunk) => (stderr += String(chunk)));
    child.on("error", (err: NodeJS.ErrnoException) => {
      clearTimeout(timer);
      reject(new Error(err.code === "ENOENT" ? "Esta computadora no tiene el comando de impresión (lp)." : err.message));
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new Error(stderr.trim().slice(0, 160) || `La impresora "${queue}" no aceptó la orden (código ${code}).`));
    });
    child.stdin.end(Buffer.from(bytes));
  });
}
