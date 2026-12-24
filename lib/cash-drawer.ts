import "server-only";
import { after } from "next/server";
import { Prisma, type CashDrawerConfig } from "@prisma/client";
import { prisma } from "./prisma";
import { DEFAULT_BRANCH_ID } from "./constants";
import { drawerPulse, isCashDrawerMode } from "./cash-drawer-shared";
import { sendToNetworkPrinter, sendToPrinterQueue } from "./cash-drawer-transport";

// Cajón de dinero conectado a la impresora de tickets. El servidor (la
// computadora del negocio) manda el pulso ESC/POS:
//   - RED: a la IP de la impresora (puerto RAW, casi siempre 9100);
//   - USB: a su cola de impresión con `lp -o raw` (Mac / Linux).
// Se abre solo al cobrar o devolver en efectivo y en retiros/ingresos (si
// está encendido "abrir con efectivo"), con el botón "Abrir cajón" de Caja
// (pide motivo y queda en la Bitácora) y con "Probar" en Configuración.
// Si falla, la venta no se afecta: el error se ve en Configuración.
// Guía: docs/cajon.md.

export async function getCashDrawerConfig(): Promise<CashDrawerConfig> {
  const existing = await prisma.cashDrawerConfig.findUnique({ where: { branchId: DEFAULT_BRANCH_ID } });
  if (existing) return existing;
  try {
    return await prisma.cashDrawerConfig.create({ data: { branchId: DEFAULT_BRANCH_ID } });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return prisma.cashDrawerConfig.findUniqueOrThrow({ where: { branchId: DEFAULT_BRANCH_ID } });
    }
    throw err;
  }
}

export type CashDrawerResult = { ok: true } | { ok: false; error: string };

// Manda el pulso y deja registro del resultado.
export async function openCashDrawer(config?: CashDrawerConfig): Promise<CashDrawerResult> {
  const c = config ?? (await getCashDrawerConfig());
  if (!isCashDrawerMode(c.mode) || c.mode === "APAGADO") return { ok: false, error: "No hay un cajón configurado (Configuración → Caja y turnos)." };
  const pulse = drawerPulse(c.pin === 1 ? 1 : 0);
  let error: string | null = null;
  try {
    if (c.mode === "RED") {
      if (!c.host) throw new Error("Falta la IP de la impresora.");
      await sendToNetworkPrinter(c.host, c.port, pulse);
    } else {
      if (!c.queue) throw new Error("Falta el nombre de la impresora.");
      await sendToPrinterQueue(c.queue, pulse);
    }
  } catch (err) {
    error = err instanceof Error ? err.message : "No se pudo abrir el cajón.";
  }
  const now = new Date();
  await prisma.cashDrawerConfig.update({
    where: { branchId: DEFAULT_BRANCH_ID },
    data: error ? { lastError: error, lastErrorAt: now } : { lastOpenedAt: now, lastError: null, lastErrorAt: null },
  });
  return error ? { ok: false, error } : { ok: true };
}

// Después de un movimiento de efectivo ya guardado: abre el cajón sin hacer
// esperar a la respuesta (y sin que un error afecte la venta).
export function openCashDrawerAfterCash() {
  after(async () => {
    try {
      const config = await getCashDrawerConfig();
      if (config.mode === "APAGADO" || !config.openOnCash) return;
      const result = await openCashDrawer(config);
      if (!result.ok) console.error("[cajón]", result.error);
    } catch (err) {
      console.error("[cajón]", err);
    }
  });
}
