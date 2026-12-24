// Cajón de dinero conectado a la impresora de tickets. Reglas puras: el
// pulso ESC/POS y la validación de la configuración (Configuración → Caja y
// turnos). Ver lib/cash-drawer.ts y docs/cajon.md.

export const CASH_DRAWER_MODES = {
  APAGADO: "Sin cajón conectado",
  RED: "Impresora en red (IP)",
  USB: "Impresora USB en esta computadora",
} as const;
export type CashDrawerMode = keyof typeof CASH_DRAWER_MODES;
export const isCashDrawerMode = (v: unknown): v is CashDrawerMode => typeof v === "string" && v in CASH_DRAWER_MODES;

export const CASH_DRAWER_REASON_MIN = 3;
export const CASH_DRAWER_REASON_MAX = 120;

// ESC p m t1 t2: abre el cajón por el conector m (0 = pin 2, 1 = pin 5) con
// un pulso de t1×2 ms encendido y t2×2 ms apagado (50 ms / 500 ms).
export function drawerPulse(pin: 0 | 1 = 0) {
  return Uint8Array.from([0x1b, 0x70, pin, 0x19, 0xfa]);
}

// Solo impresoras de la red local: así el servidor no se puede usar para
// conectarse a cualquier lugar de internet.
export function isLocalPrinterHost(host: string) {
  const h = host.trim().toLowerCase();
  const ipv4 = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const [a, b, c, d] = ipv4.slice(1).map(Number);
    if ([a, b, c, d].some((n) => n > 255)) return false;
    return a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
  }
  // Nombre de la red local (impresora.local) o de una sola palabra.
  return /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.local)?$/.test(h);
}

// Nombre de una cola de CUPS (lpstat -p): sin espacios ni caracteres raros.
export function isPrinterQueueName(queue: string) {
  return /^[A-Za-z0-9_.-]{1,64}$/.test(queue);
}

export type CashDrawerSettings = {
  mode: CashDrawerMode;
  host: string | null;
  port: number;
  queue: string | null;
  pin: 0 | 1;
  openOnCash: boolean;
};

export function parseCashDrawerSettings(raw: {
  mode?: unknown;
  host?: unknown;
  port?: unknown;
  queue?: unknown;
  pin?: unknown;
  openOnCash?: unknown;
}): CashDrawerSettings {
  if (!isCashDrawerMode(raw.mode)) throw new Error("Elige cómo está conectado el cajón.");
  const host = typeof raw.host === "string" ? raw.host.trim() : "";
  const queue = typeof raw.queue === "string" ? raw.queue.trim() : "";
  const port = Number(raw.port ?? 9100);
  const pin = raw.pin === 1 ? 1 : 0;
  if (raw.mode === "RED") {
    if (!host) throw new Error("Escribe la IP de la impresora (p. ej. 192.168.1.50).");
    if (!isLocalPrinterHost(host)) throw new Error("La IP debe ser de la red del negocio (192.168…, 10…, 172.16–31…).");
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("El puerto debe ser un número entre 1 y 65535 (casi siempre 9100).");
  }
  if (raw.mode === "USB") {
    if (!queue) throw new Error("Escribe el nombre de la impresora como aparece en la computadora.");
    if (!isPrinterQueueName(queue)) throw new Error("El nombre de la impresora solo puede tener letras, números, guiones y puntos (sin espacios).");
  }
  return {
    mode: raw.mode,
    host: raw.mode === "RED" ? host : null,
    port: Number.isInteger(port) && port >= 1 && port <= 65535 ? port : 9100,
    queue: raw.mode === "USB" ? queue : null,
    pin,
    openOnCash: raw.openOnCash !== false,
  };
}

export function cleanDrawerReason(raw: unknown) {
  const reason = typeof raw === "string" ? raw.trim().replace(/\s+/g, " ") : "";
  if (reason.length < CASH_DRAWER_REASON_MIN) throw new Error("Escribe para qué abres el cajón (p. ej. dar cambio, revisar billetes).");
  if (reason.length > CASH_DRAWER_REASON_MAX) throw new Error(`El motivo es muy largo (máximo ${CASH_DRAWER_REASON_MAX} letras).`);
  return reason;
}
