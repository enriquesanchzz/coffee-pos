"use server";

import { revalidatePath } from "next/cache";
import { openCashDrawerAfterCash } from "@/lib/cash-drawer";
import { safeAction } from "@/lib/safe-action";
import { prisma } from "@/lib/prisma";
import { DEFAULT_BRANCH_ID } from "@/lib/constants";
import { assertSessionEmployee } from "@/lib/session";
import { requirePermission } from "@/lib/permissions";
import { addLayawayPayment, cancelLayaway, createLayaway, type LayawayPaymentInput } from "@/lib/layaways";

// Apartados (lib/layaways.ts), del lado de caja: los hace y les abona
// quien vende (VENTA_REALIZAR); cancelarlos pide VENTA_CANCELAR.

async function requireSeller(employeeId: string) {
  await assertSessionEmployee(employeeId);
  await requirePermission(employeeId, DEFAULT_BRANCH_ID, "VENTA_REALIZAR");
}

function revalidateLayaways() {
  revalidatePath("/apartados");
  revalidatePath("/pos");
  revalidatePath("/caja");
}

// Sin turno en la petición (pantalla Apartados): el turno abierto de la sucursal.
async function shiftFor(shiftId: string | undefined) {
  if (shiftId) return shiftId;
  const shift = await prisma.shift.findFirst({
    where: { branchId: DEFAULT_BRANCH_ID, status: "ABIERTO" },
    orderBy: { openedAt: "desc" },
    select: { id: true },
  });
  if (!shift) throw new Error("Para recibir abonos hace falta un turno de caja abierto.");
  return shift.id;
}

export const createLayawayAction = safeAction(async function createLayawayAction(input: {
  employeeId: string;
  shiftId: string;
  customerId: string;
  items: { productVariantId: string; quantity: number }[];
  dueDays: number;
  payment: LayawayPaymentInput;
}) {
  await requireSeller(input.employeeId);
  const result = await createLayaway(input);
  if (input.payment.method === "EFECTIVO" && input.payment.amount > 0) openCashDrawerAfterCash();
  revalidateLayaways();
  return result;
});

export const addLayawayPaymentAction = safeAction(async function addLayawayPaymentAction(input: {
  employeeId: string;
  orderId: string;
  shiftId?: string;
  payment: LayawayPaymentInput;
}) {
  await requireSeller(input.employeeId);
  const result = await addLayawayPayment({ ...input, shiftId: await shiftFor(input.shiftId) });
  if (input.payment.method === "EFECTIVO" && input.payment.amount > 0) openCashDrawerAfterCash();
  revalidateLayaways();
  return result;
});

export const cancelLayawayAction = safeAction(async function cancelLayawayAction(input: {
  employeeId: string;
  orderId: string;
  reason: string;
}) {
  await assertSessionEmployee(input.employeeId);
  await requirePermission(input.employeeId, DEFAULT_BRANCH_ID, "VENTA_CANCELAR");
  const result = await cancelLayaway(input);
  revalidateLayaways();
  return result;
});
