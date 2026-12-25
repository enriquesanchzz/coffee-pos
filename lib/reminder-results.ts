import "server-only";
import { prisma } from "./prisma";
import { DEFAULT_BRANCH_ID } from "./constants";
import { WHATSAPP_STATUS_LABELS, WHATSAPP_TEMPLATES } from "./whatsapp-templates";
import { RESULT_PERIOD_DAYS, summarizeReminderResults, type ResultSale } from "./reminder-results-shared";
import { sqlUtc } from "@/lib/sql-time";

const DAY_MS = 86_400_000;

// Resultados de los recordatorios mandados en los últimos RESULT_PERIOD_DAYS
// días (a mano desde Clientes → Recordatorios o automáticos por WhatsApp).
export async function getReminderResults(now: Date = new Date()) {
  const since = new Date(now.getTime() - RESULT_PERIOD_DAYS * DAY_MS);
  const sends = await prisma.customerReminder.findMany({
    where: { action: "ENVIADO", createdAt: { gte: since } },
    select: { customerId: true, kind: true, createdAt: true },
  });
  const customerIds = Array.from(new Set(sends.map((s) => s.customerId)));
  const sales =
    customerIds.length === 0
      ? []
      : await prisma.$queryRaw<{ id: string; customerId: string; createdAt: Date; total: string; cafe: boolean; pet: boolean }[]>`
          SELECT s."id", s."customerId", s."createdAt", s."total"::text AS "total",
            EXISTS (
              SELECT 1 FROM "sale_items" si
              LEFT JOIN "product_variants" pv ON pv."id" = si."productVariantId"
              LEFT JOIN "products" p ON p."id" = pv."productId"
              LEFT JOIN "product_categories" pc ON pc."id" = p."categoryId"
              WHERE si."saleId" = s."id" AND (si."productVariantId" IS NULL OR pc."businessUnit" = 'CAFE')
            ) AS "cafe",
            EXISTS (
              SELECT 1 FROM "sale_items" si
              JOIN "product_variants" pv ON pv."id" = si."productVariantId"
              JOIN "products" p ON p."id" = pv."productId"
              JOIN "product_categories" pc ON pc."id" = p."categoryId"
              WHERE si."saleId" = s."id" AND pc."businessUnit" = 'PET_SHOP'
            ) AS "pet"
          FROM "sales" s
          WHERE s."branchId" = ${DEFAULT_BRANCH_ID}
            AND s."status" = 'COMPLETADA'
            AND s."customerId" = ANY(${customerIds})
            AND s."createdAt" >= ${sqlUtc(since)}`;
  return summarizeReminderResults(
    sends.map((s) => ({ customerId: s.customerId, kind: s.kind, at: s.createdAt })),
    sales.map<ResultSale>((s) => ({ id: s.id, customerId: s.customerId, at: s.createdAt, total: Number(s.total), cafe: s.cafe, pet: s.pet }))
  );
}

export type CustomerMessage = {
  id: string;
  at: Date;
  label: string;
  text: string | null;
  status: string;
};

// Historial de mensajes a un cliente (ficha del cliente): los automáticos
// (bandeja de WhatsApp) y los recordatorios atendidos a mano.
export async function getCustomerMessages(customerId: string, take = 30): Promise<CustomerMessage[]> {
  const [auto, reminders] = await Promise.all([
    prisma.whatsAppMessage.findMany({
      where: { customerId, kind: { not: "PRUEBA" } },
      orderBy: { createdAt: "desc" },
      take,
      select: { id: true, kind: true, preview: true, status: true, createdAt: true, sentAt: true },
    }),
    prisma.customerReminder.findMany({
      where: { customerId },
      orderBy: { createdAt: "desc" },
      take: take * 3,
      select: { id: true, kind: true, action: true, createdAt: true, product: { select: { name: true } } },
    }),
  ]);
  // Un recordatorio automático también deja su CustomerReminder: se
  // muestra solo el mensaje. Los de Pet Shop a mano guardan uno por
  // producto: se juntan en una línea.
  const autoDays = new Set(
    auto
      .filter((m) => m.kind === "RECORDATORIO_PET" || m.kind === "RECORDATORIO_CAFE")
      .map((m) => `${m.kind === "RECORDATORIO_PET" ? "PET_SHOP_RESURTIDO" : "CAFE_TE_EXTRANAMOS"}|${m.createdAt.toISOString().slice(0, 13)}`)
  );
  const grouped = new Map<string, CustomerMessage>();
  for (const r of reminders) {
    const key = `${r.kind}|${r.createdAt.toISOString().slice(0, 13)}`;
    if (r.action === "ENVIADO" && autoDays.has(key)) continue;
    const groupKey = `${key}|${r.action}`;
    const existing = grouped.get(groupKey);
    const label = `${r.kind === "PET_SHOP_RESURTIDO" ? "Recordatorio de resurtido" : "Te extrañamos"} · ${r.action === "ENVIADO" ? "mandado a mano" : "omitido"}`;
    if (existing) {
      if (r.product?.name) existing.text = existing.text ? `${existing.text}, ${r.product.name}` : r.product.name;
      continue;
    }
    grouped.set(groupKey, { id: r.id, at: r.createdAt, label, text: r.product?.name ?? null, status: r.action === "ENVIADO" ? "Enviado" : "Omitido" });
  }
  const items: CustomerMessage[] = [
    ...auto.map((m) => ({
      id: m.id,
      at: m.sentAt ?? m.createdAt,
      label: `${m.kind in WHATSAPP_TEMPLATES ? WHATSAPP_TEMPLATES[m.kind as keyof typeof WHATSAPP_TEMPLATES].label : m.kind} · WhatsApp automático`,
      text: m.preview,
      status: WHATSAPP_STATUS_LABELS[m.status],
    })),
    ...grouped.values(),
  ];
  return items.sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, take);
}
