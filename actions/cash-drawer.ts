"use server";

import { revalidatePath } from "next/cache";
import { safeAction } from "@/lib/safe-action";
import { prisma } from "@/lib/prisma";
import { DEFAULT_BRANCH_ID } from "@/lib/constants";
import { assertSessionEmployee, requirePasswordSession, SessionExpiredError } from "@/lib/session";
import { requirePermission } from "@/lib/permissions";
import { auditSettings, recordAudit } from "@/lib/audit";
import { getCashDrawerConfig, openCashDrawer } from "@/lib/cash-drawer";
import { cleanDrawerReason, parseCashDrawerSettings } from "@/lib/cash-drawer-shared";

const CONFIG_HREF = "/configuracion/caja";

async function requireConfigActor() {
  const actor = await requirePasswordSession();
  if (!actor) {
    throw new SessionExpiredError("Necesitas iniciar sesión de Administración para hacer esto.", "/administracion/login?error=sesion");
  }
  await requirePermission(actor.id, DEFAULT_BRANCH_ID, "CONFIGURACION_SISTEMA_GESTIONAR");
  return actor;
}

const drawerSnapshot = async () => {
  const c = await prisma.cashDrawerConfig.findUnique({ where: { branchId: DEFAULT_BRANCH_ID } });
  return c ? { mode: c.mode, host: c.host, port: c.port, queue: c.queue, pin: c.pin, openOnCash: c.openOnCash } : null;
};

export const saveCashDrawerSettings = safeAction(
  auditSettings(
    "Cajón de dinero",
    async function saveCashDrawerSettings(input: {
      mode: string;
      host: string;
      port: number;
      queue: string;
      pin: number;
      openOnCash: boolean;
    }) {
      await requireConfigActor();
      const data = parseCashDrawerSettings(input);
      await getCashDrawerConfig();
      await prisma.cashDrawerConfig.update({ where: { branchId: DEFAULT_BRANCH_ID }, data });
      revalidatePath(CONFIG_HREF);
      revalidatePath("/caja");
    },
    drawerSnapshot
  )
);

// "Probar" en Configuración.
export const testCashDrawer = safeAction(async function testCashDrawer(): Promise<{ ok: boolean; error: string | null }> {
  await requireConfigActor();
  const result = await openCashDrawer();
  revalidatePath(CONFIG_HREF);
  return { ok: result.ok, error: result.ok ? null : result.error };
});

// "Abrir cajón" en Caja, sin venta: pide motivo y queda en la Bitácora.
export const openCashDrawerManually = safeAction(async function openCashDrawerManually(input: { employeeId: string; reason: string }) {
  await assertSessionEmployee(input.employeeId);
  await requirePermission(input.employeeId, DEFAULT_BRANCH_ID, "VENTA_REALIZAR");
  const reason = cleanDrawerReason(input.reason);
  const result = await openCashDrawer();
  await recordAudit({
    action: "caja.cajon",
    actorId: input.employeeId,
    summary: result.ok ? `Abrió el cajón sin venta: ${reason}` : `Intentó abrir el cajón (${reason}); falló: ${result.error}`,
    entityType: "CashDrawer",
    details: { reason, ok: result.ok, ...(result.ok ? {} : { error: result.error }) },
  });
  if (!result.ok) throw new Error(result.error);
});
