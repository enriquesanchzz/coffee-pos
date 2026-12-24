"use server";

import { revalidatePath } from "next/cache";
import { safeAction } from "@/lib/safe-action";
import { DEFAULT_BRANCH_ID } from "@/lib/constants";
import { getSessionEmployeeId, SessionExpiredError } from "@/lib/session";
import { requireAdminRole, requirePermission } from "@/lib/permissions";
import { cancelFlashSale, createFlashSale } from "@/lib/flash-sales";
import { FLASH_SALES_HREF } from "@/lib/flash-sales-shared";

// Promociones → Ofertas relámpago (lib/flash-sales.ts). Mismo acceso que Promociones.
async function admin() {
  const employeeId = await getSessionEmployeeId();
  if (!employeeId) throw new SessionExpiredError("Tu sesión expiró. Vuelve a ingresar tu PIN.");
  await requirePermission(employeeId, DEFAULT_BRANCH_ID, "PROMOCION_GESTIONAR");
  await requireAdminRole(employeeId, DEFAULT_BRANCH_ID);
  return employeeId;
}

function refresh() {
  revalidatePath(FLASH_SALES_HREF);
  revalidatePath("/tienda", "layout");
}

export const createFlashSaleAction = safeAction(async function createFlashSaleAction(input: {
  name: string;
  discountPercent: number;
  startsAt: string;
  endsAt: string;
  unitLimit: number | null;
  productIds: string[];
}) {
  const employeeId = await admin();
  const sale = await createFlashSale(input && typeof input === "object" ? input : {}, employeeId);
  refresh();
  return { id: sale.id };
});

export const cancelFlashSaleAction = safeAction(async function cancelFlashSaleAction(input: { id: string }) {
  const employeeId = await admin();
  await cancelFlashSale(String(input.id), employeeId);
  refresh();
});
