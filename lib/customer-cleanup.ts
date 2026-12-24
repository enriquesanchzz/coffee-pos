import "server-only";
import { prisma } from "./prisma";
import { findDuplicatePairs, type DuplicatePair } from "./customer-cleanup-shared";

export type DuplicateSide = {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  birthDate: string | null;
  createdAt: string;
  sales: number;
  pets: number;
  points: number;
  tags: string[];
};

export type DuplicatePairView = { reasons: DuplicatePair["reasons"]; a: DuplicateSide; b: DuplicateSide };

const MAX_PAIRS = 50;

// Clientes → Limpieza: posibles duplicados con lo que tiene cada uno, para
// decidir cuál se queda (por omisión, el que tiene más compras).
export async function getDuplicatePairs(): Promise<{ pairs: DuplicatePairView[]; total: number }> {
  const [customers, dismissed] = await Promise.all([
    prisma.customer.findMany({
      where: { mergedIntoId: null },
      select: { id: true, name: true, phone: true, email: true, birthDate: true },
    }),
    prisma.customerDuplicateDismissal.findMany({ select: { pairKey: true } }),
  ]);
  const all = findDuplicatePairs(
    customers.map((c) => ({ ...c, birthDate: c.birthDate?.toISOString().slice(0, 10) ?? null })),
    new Set(dismissed.map((d) => d.pairKey))
  );
  const pairs = all.slice(0, MAX_PAIRS);
  const ids = [...new Set(pairs.flatMap((p) => [p.a, p.b]))];
  const rows = await prisma.customer.findMany({
    where: { id: { in: ids } },
    select: {
      id: true,
      name: true,
      phone: true,
      email: true,
      birthDate: true,
      createdAt: true,
      tags: true,
      _count: { select: { sales: { where: { status: "COMPLETADA" } }, pets: true } },
      loyaltyBalances: { select: { points: true } },
    },
  });
  const byId = new Map<string, DuplicateSide>(
    rows.map((c) => [
      c.id,
      {
        id: c.id,
        name: c.name,
        phone: c.phone,
        email: c.email,
        birthDate: c.birthDate?.toISOString().slice(0, 10) ?? null,
        createdAt: c.createdAt.toISOString(),
        sales: c._count.sales,
        pets: c._count.pets,
        points: c.loyaltyBalances.reduce((sum, b) => sum + b.points, 0),
        tags: c.tags,
      },
    ])
  );
  return {
    total: all.length,
    pairs: pairs.flatMap((p) => {
      const a = byId.get(p.a);
      const b = byId.get(p.b);
      if (!a || !b) return [];
      // El de más compras (o el más antiguo) a la izquierda: se sugiere conservarlo.
      const [first, second] = a.sales > b.sales || (a.sales === b.sales && a.createdAt <= b.createdAt) ? [a, b] : [b, a];
      return [{ reasons: p.reasons, a: first, b: second }];
    }),
  };
}
