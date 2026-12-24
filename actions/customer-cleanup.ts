"use server";

import { revalidatePath } from "next/cache";
import { safeAction } from "@/lib/safe-action";
import { prisma } from "@/lib/prisma";
import { DEFAULT_BRANCH_ID } from "@/lib/constants";
import { getSessionEmployeeId, SessionExpiredError } from "@/lib/session";
import { requireAdminRole } from "@/lib/permissions";
import { recordAudit } from "@/lib/audit";
import { mergeCustomers, type MergeSummary } from "@/lib/customer-merge";
import {
  CUSTOMER_CLEANUP_HREF,
  mergeTags,
  pairKey,
  parseTags,
  planCustomerImport,
  type ImportPlan,
} from "@/lib/customer-cleanup-shared";

// Clientes → Limpieza y etiquetas de la ficha. Mismo acceso que Clientes
// (Administración).
async function requireActor() {
  const employeeId = await getSessionEmployeeId();
  if (!employeeId) throw new SessionExpiredError("Tu sesión expiró. Vuelve a ingresar.");
  await requireAdminRole(employeeId, DEFAULT_BRANCH_ID);
  return employeeId;
}

export const setCustomerTags = safeAction(async function setCustomerTags(input: { customerId: string; tags: string }) {
  await requireActor();
  const tags = parseTags(String(input.tags ?? ""));
  const { count } = await prisma.customer.updateMany({ where: { id: input.customerId, mergedIntoId: null }, data: { tags } });
  if (count === 0) throw new Error("Ese cliente ya no existe.");
  revalidatePath(`/clientes/${input.customerId}`);
  revalidatePath("/clientes");
  return tags;
});

// Mayorista: paga el precio de mayoreo de cada producto (lib/wholesale-shared.ts).
export const setCustomerWholesale = safeAction(async function setCustomerWholesale(input: { customerId: string; isWholesale: boolean }) {
  const actorId = await requireActor();
  const customer = await prisma.customer.findFirst({ where: { id: input.customerId, mergedIntoId: null }, select: { name: true, isWholesale: true } });
  if (!customer) throw new Error("Ese cliente ya no existe.");
  const isWholesale = input.isWholesale === true;
  if (customer.isWholesale !== isWholesale) {
    await prisma.customer.update({ where: { id: input.customerId }, data: { isWholesale } });
    await recordAudit({
      action: "clientes.mayorista",
      actorId,
      entityType: "Customer",
      entityId: input.customerId,
      summary: `${customer.name}: ${isWholesale ? "ahora es mayorista" : "ya no es mayorista"}`,
    });
  }
  revalidatePath(`/clientes/${input.customerId}`);
  revalidatePath("/clientes");
  revalidatePath("/pos");
  return isWholesale;
});

export const mergeCustomersAction = safeAction(async function mergeCustomersAction(input: { keepId: string; dropId: string }): Promise<MergeSummary> {
  const actorId = await requireActor();
  const result = await prisma.$transaction(
    async (tx) => {
      const [keep, drop] = await Promise.all([
        tx.customer.findUnique({ where: { id: input.keepId }, select: { name: true } }),
        tx.customer.findUnique({ where: { id: input.dropId }, select: { name: true, phone: true, email: true } }),
      ]);
      const summary = await mergeCustomers(tx, input.keepId, input.dropId);
      await recordAudit(
        {
          action: "clientes.fusionar",
          actorId,
          entityType: "Customer",
          entityId: input.keepId,
          summary: `Fusionó a "${drop?.name}" en "${keep?.name}": ${summary.sales} venta(s), ${summary.points} punto(s), ${summary.pets} mascota(s)`,
          details: { conservado: input.keepId, fusionado: input.dropId, telefono: drop?.phone ?? null, email: drop?.email ?? null, ...summary },
        },
        tx
      );
      return summary;
    },
    { timeout: 30_000 }
  );
  revalidatePath(CUSTOMER_CLEANUP_HREF);
  revalidatePath("/clientes");
  revalidatePath(`/clientes/${input.keepId}`);
  return result;
});

export const dismissDuplicatePair = safeAction(async function dismissDuplicatePair(input: { a: string; b: string }) {
  const actorId = await requireActor();
  if (!input.a || !input.b || input.a === input.b) throw new Error("Pareja inválida.");
  const key = pairKey(input.a, input.b);
  await prisma.customerDuplicateDismissal.upsert({ where: { pairKey: key }, create: { pairKey: key, dismissedById: actorId }, update: {} });
  revalidatePath(CUSTOMER_CLEANUP_HREF);
});

async function existingContacts() {
  return prisma.customer.findMany({ where: { mergedIntoId: null }, select: { id: true, name: true, phone: true, email: true } });
}

const IMPORT_MAX_CHARS = 1_000_000;

function cleanImportInput(input: { text: string; tags: string }) {
  const text = typeof input.text === "string" ? input.text : "";
  if (!text.trim()) throw new Error("Pega o sube el archivo CSV.");
  if (text.length > IMPORT_MAX_CHARS) throw new Error("El archivo es muy grande (máximo 1 MB).");
  return { text, tags: parseTags(String(input.tags ?? "")) };
}

// Vista previa: no guarda nada.
export const previewCustomerImport = safeAction(async function previewCustomerImport(input: { text: string; tags: string }): Promise<ImportPlan> {
  await requireActor();
  const { text, tags } = cleanImportInput(input);
  return planCustomerImport(text, await existingContacts(), tags);
});

// Crea los nuevos (con tarjeta de lealtad, sin cupón de bienvenida ni
// WhatsApp) y a los que ya existían les agrega las etiquetas y los datos
// que les falten. Los renglones con error se saltan.
export const importCustomers = safeAction(async function importCustomers(input: { text: string; tags: string }) {
  const actorId = await requireActor();
  const { text, tags } = cleanImportInput(input);
  const plan = planCustomerImport(text, await existingContacts(), tags);
  if (plan.missingName) throw new Error("El archivo necesita una columna Nombre.");
  const now = new Date();
  let created = 0;
  let updated = 0;
  await prisma.$transaction(
    async (tx) => {
      for (const row of plan.rows) {
        if (row.status === "nuevo") {
          await tx.customer.create({
            data: {
              name: row.name,
              phone: row.phone,
              email: row.email,
              address: row.address,
              birthDate: row.birthDate ? new Date(`${row.birthDate}T00:00:00.000Z`) : null,
              // Cumpleaños registrado hoy: el cupón empieza a darse desde el
              // siguiente (ver Customer.birthDateSetAt).
              birthDateSetAt: row.birthDate ? now : null,
              source: "IMPORTADO",
              tags: row.tags,
              loyaltyCard: { create: { stamps: 0 } },
            },
          });
          created++;
        } else if (row.status === "existe") {
          const current = await tx.customer.findUniqueOrThrow({ where: { id: row.existingId } });
          await tx.customer.update({
            where: { id: row.existingId },
            data: {
              tags: mergeTags(current.tags, row.tags),
              ...(current.phone || !row.phone ? {} : { phone: row.phone }),
              ...(current.email || !row.email ? {} : { email: row.email }),
              ...(current.address || !row.address ? {} : { address: row.address }),
              ...(current.birthDate || !row.birthDate ? {} : { birthDate: new Date(`${row.birthDate}T00:00:00.000Z`), birthDateSetAt: now }),
            },
          });
          updated++;
        }
      }
      await recordAudit(
        {
          action: "clientes.importar",
          actorId,
          entityType: "Customer",
          summary: `Importó clientes: ${created} nuevo(s), ${updated} actualizado(s), ${plan.counts.error} con error`,
          details: { nuevos: created, actualizados: updated, errores: plan.counts.error, etiquetas: tags },
        },
        tx
      );
    },
    { timeout: 120_000 }
  );
  revalidatePath("/clientes");
  revalidatePath(CUSTOMER_CLEANUP_HREF);
  return { created, updated, errors: plan.counts.error };
});
