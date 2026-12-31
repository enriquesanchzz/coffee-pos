import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { WEB_SIGNUP_ALERT_DAYS, type WebSignup } from "./web-signups-shared";

function pendingWhere(now: Date): Prisma.CustomerWhereInput {
  return {
    source: "WEB",
    webConfirmedAt: null,
    mergedIntoId: null,
    phone: { not: null },
    createdAt: { gte: new Date(now.getTime() - WEB_SIGNUP_ALERT_DAYS * 86_400_000) },
  };
}

export function countWebSignups(now = new Date()): Promise<number> {
  return prisma.customer.count({ where: pendingWhere(now) });
}

// Del más viejo al más nuevo: se atienden en orden de llegada.
export async function listWebSignups(now = new Date()): Promise<WebSignup[]> {
  const rows = await prisma.customer.findMany({
    where: pendingWhere(now),
    select: { id: true, name: true, phone: true, createdAt: true, whatsappOptInAt: true },
    orderBy: { createdAt: "asc" },
    take: 50,
  });
  return rows.map((c) => ({
    id: c.id,
    name: c.name,
    phone: c.phone!,
    createdAt: c.createdAt.toISOString(),
    whatsappOptIn: c.whatsappOptInAt !== null,
  }));
}
