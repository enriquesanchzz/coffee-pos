import type { PetSpecies, Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { getLoyaltySummaries, getLoyaltySummary, PROGRAM_LABELS, type LoyaltyProgramSummary } from "./loyalty-points";
import { couponLabel, COUPON_LABEL_INCLUDE } from "./coupon-label";
import { getWalletSummary, walletEntryLabel, type WalletSummary } from "./loyalty-wallet";
import { matchesSearch } from "./search";

export type CustomerListItem = {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  tags: string[];
  isWholesale: boolean;
  // "Fiel", o "Fiel en Cafetería · Oro en Pet Shop" con programas separados.
  tierLine: string | null;
  // Puntos para usar de los dos negocios. Solo es guía: cada negocio tiene su
  // saldo y no se juntan (la ficha los desglosa).
  points: number;
};

export function loyaltyTierLine(summary: LoyaltyProgramSummary[]) {
  return (
    summary
      .filter((p) => p.tier)
      .map((p) => (summary.length > 1 ? `${p.tier!.name} en ${p.label}` : p.tier!.name))
      .join(" · ") || null
  );
}

// Búsqueda (sin acentos, por nombre/teléfono/email/código de tarjeta) y
// paginación para la lista de Clientes (QA-020). Se filtra en memoria con
// matchesSearch para ignorar acentos sin depender de la extensión unaccent
// de Postgres — a la escala de un café (cientos/miles de clientes) basta.
export const CUSTOMERS_PAGE_SIZE = 25;

export async function getCustomers(
  { query = "", page = 1, tag = "" }: { query?: string; page?: number; tag?: string } = {}
): Promise<{ items: CustomerListItem[]; total: number; page: number; pageCount: number }> {
  const customers = await prisma.customer.findMany({
    // Los fusionados (Clientes → Limpieza) ya no aparecen.
    where: { mergedIntoId: null, ...(tag ? { tags: { has: tag } } : {}) },
    orderBy: { name: "asc" },
    include: { loyaltyCard: { include: { tier: true } } },
  });

  const digits = query.replace(/\D/g, "");
  const filtered = query.trim()
    ? customers.filter(
        (c) =>
          matchesSearch(query, c.name, c.email) ||
          (digits.length >= 3 && c.phone?.includes(digits)) ||
          c.loyaltyCard?.code === query.trim()
      )
    : customers;

  const pageCount = Math.max(1, Math.ceil(filtered.length / CUSTOMERS_PAGE_SIZE));
  const safePage = Math.min(Math.max(1, page), pageCount);
  const items = filtered.slice((safePage - 1) * CUSTOMERS_PAGE_SIZE, safePage * CUSTOMERS_PAGE_SIZE);

  const ids = items.map((c) => c.id);
  const [loyalty, wallets] = await Promise.all([
    getLoyaltySummaries(prisma, ids),
    prisma.loyaltyBalance.findMany({ where: { customerId: { in: ids }, program: { in: ["CAFE", "PET_SHOP"] } }, select: { customerId: true, available: true } }),
  ]);

  return {
    total: filtered.length,
    page: safePage,
    pageCount,
    items: items.map((customer) => ({
      id: customer.id,
      name: customer.name,
      phone: customer.phone,
      email: customer.email,
      tags: customer.tags,
      isWholesale: customer.isWholesale,
      tierLine: loyaltyTierLine(loyalty.get(customer.id) ?? []),
      points: wallets.filter((w) => w.customerId === customer.id).reduce((sum, w) => sum + Math.max(0, w.available), 0),
    })),
  };
}

export type CustomerSaleHistoryItem = {
  id: string;
  createdAt: string;
  total: number;
  itemCount: number;
};

export type CustomerTopProduct = {
  productVariantId: string;
  productName: string;
  variantName: string;
  quantityPurchased: number;
};

export type CustomerPet = {
  id: string;
  name: string;
  species: PetSpecies;
  breed: string | null;
  weightKg: number | null;
  birthDate: string | null; // "YYYY-MM-DD"
  photoUrl: string | null;
  allergies: string[];
  notes: string | null;
};

type PetRow = Prisma.PetGetPayload<object>;

export function toCustomerPet(pet: PetRow): CustomerPet {
  return {
    id: pet.id,
    name: pet.name,
    species: pet.species,
    breed: pet.breed,
    weightKg: pet.weightKg?.toNumber() ?? null,
    birthDate: pet.birthDate?.toISOString().slice(0, 10) ?? null,
    photoUrl: pet.photoUrl,
    allergies: pet.allergies,
    notes: pet.notes,
  };
}

export const PET_ORDER = [{ createdAt: "asc" as const }, { id: "asc" as const }];

export type CustomerDetail = {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  birthDate: string | null;
  gender: string | null;
  tags: string[];
  isWholesale: boolean;
  pets: CustomerPet[];
  loyalty: LoyaltyProgramSummary[];
  // Todos los cupones personales (bienvenida, recompensas, cumpleaños).
  coupons: {
    code: string;
    label: string;
    status: "disponible" | "usado" | "vencido" | "se activa al confirmar su teléfono" | "inactivo";
    expiresAt: string | null;
    usedAt: string | null;
  }[];
  // Progreso hacia el siguiente nivel (no se gasta).
  pointsHistory: { id: string; createdAt: string; label: string; points: number; reason: string }[];
  // Saldo canjeable por negocio y sus últimos movimientos.
  wallet: WalletSummary;
  walletHistory: { id: string; createdAt: string; label: string; points: number; reason: string; saleId: string | null }[];
  // Para las acciones de lealtad del detalle (ver tarjeta, reenviar por
  // WhatsApp) y el estado del cupón de bienvenida (QA-020).
  loyaltyCode: string | null;
  // Cuenta de la tienda: cuándo creó su contraseña (null = sin cuenta).
  passwordSetAt: Date | null;
  // Solo si ya está activo.
  welcomeCoupon: { code: string; used: boolean } | null;
  // Aceptó recibir WhatsApp (Customer.whatsappOptInAt).
  whatsappOptIn: boolean;
  sales: CustomerSaleHistoryItem[];
  topProducts: CustomerTopProduct[];
};

// ¿Existe, o se fusionó con otro? (la ficha manda a ese).
export async function getCustomerRedirect(id: string) {
  return prisma.customer.findUnique({ where: { id }, select: { mergedIntoId: true } });
}

export async function getCustomerDetail(id: string): Promise<CustomerDetail> {
  const customer = await prisma.customer.findUniqueOrThrow({
    where: { id },
    include: {
      loyaltyCard: { include: { tier: true } },
      pets: { orderBy: PET_ORDER },
      discountCodes: { include: COUPON_LABEL_INCLUDE, orderBy: { id: "desc" } },
      loyaltyEntries: { orderBy: { createdAt: "desc" }, take: 30 },
      walletEntries: { orderBy: { createdAt: "desc" }, take: 30 },
      sales: { where: { status: "COMPLETADA" }, orderBy: { createdAt: "desc" }, take: 20, include: { _count: { select: { items: true } } } },
    },
  });

  // Top productos sobre TODO el historial de compras completadas (no solo
  // las últimas 20 que se muestran arriba) — mismo patrón de agregación en
  // memoria (Map por productVariantId) que getStatsReport (lib/reports.ts),
  // no un groupBy de Prisma, para mantener el mismo estilo del archivo.
  const completedSales = await prisma.sale.findMany({
    where: { customerId: id, status: "COMPLETADA" },
    include: { items: { include: { productVariant: { include: { product: true } } } } },
  });

  const byVariant = new Map<string, CustomerTopProduct>();
  for (const sale of completedSales) {
    for (const item of sale.items) {
      if (!item.productVariantId || !item.productVariant) continue;
      const entry = byVariant.get(item.productVariantId) ?? {
        productVariantId: item.productVariantId,
        productName: item.productVariant.product.name,
        variantName: item.productVariant.name,
        quantityPurchased: 0,
      };
      entry.quantityPurchased += item.quantity;
      byVariant.set(item.productVariantId, entry);
    }
  }
  const topProducts = Array.from(byVariant.values())
    .sort((a, b) => b.quantityPurchased - a.quantityPurchased)
    .slice(0, 10);

  return {
    id: customer.id,
    name: customer.name,
    phone: customer.phone,
    email: customer.email,
    address: customer.address,
    birthDate: customer.birthDate?.toISOString() ?? null,
    gender: customer.gender,
    tags: customer.tags,
    isWholesale: customer.isWholesale,
    pets: customer.pets.map(toCustomerPet),
    loyalty: await getLoyaltySummary(prisma, customer.id),
    coupons: customer.discountCodes.map((c) => ({
      code: c.code,
      label: couponLabel(c),
      status: !c.isActive
        ? c.awaitsFirstSale
          ? "se activa al confirmar su teléfono"
          : "inactivo"
        : c.usedAt && !c.isReusable
          ? "usado"
          : c.expiresAt && c.expiresAt < new Date()
            ? "vencido"
            : "disponible",
      expiresAt: c.expiresAt?.toISOString() ?? null,
      usedAt: c.usedAt?.toISOString() ?? null,
    })),
    pointsHistory: customer.loyaltyEntries.map((e) => ({
      id: e.id,
      createdAt: e.createdAt.toISOString(),
      label: PROGRAM_LABELS[e.program],
      points: e.points,
      reason: e.reason,
    })),
    wallet: await getWalletSummary(prisma, customer.id),
    walletHistory: customer.walletEntries.map((e) => ({
      id: e.id,
      createdAt: e.createdAt.toISOString(),
      label: PROGRAM_LABELS[e.program],
      points: e.points,
      reason: walletEntryLabel(e),
      saleId: e.saleId,
    })),
    loyaltyCode: customer.loyaltyCard?.code ?? null,
    passwordSetAt: customer.passwordHash ? customer.passwordSetAt : null,
    whatsappOptIn: customer.whatsappOptInAt !== null,
    welcomeCoupon: (() => {
      const welcome = customer.discountCodes.find((c) => c.code.startsWith("BIENVENIDA-") && c.isActive);
      return welcome ? { code: welcome.code, used: welcome.usedAt !== null } : null;
    })(),
    sales: customer.sales.map((sale) => ({
      id: sale.id,
      createdAt: sale.createdAt.toISOString(),
      total: sale.total.toNumber(),
      itemCount: sale._count.items,
    })),
    topProducts,
  };
}

export type CustomerOption = {
  id: string;
  name: string;
  phone: string | null;
  address: string | null;
  loyaltyCode: string | null;
  // updateCustomer() ya es parcial (un campo omitido se conserva), así que
  // ya no hace falta reenviarlos; se siguen cargando por si el picker los
  // necesita mostrar.
  birthDate: string | null;
  gender: string | null;
  // Para las alertas de alergias y el aviso de cumpleaños en el POS.
  pets: CustomerPet[];
  // Se registró en línea y falta confirmar su teléfono en caja (activa su
  // cupón de bienvenida, ver confirmWebCustomer).
  webPending: boolean;
  // Mayorista: precio de mayoreo en caja (lib/wholesale-shared.ts).
  isWholesale: boolean;
};

// Lo que hace falta cargar de un cliente para toCustomerOption.
export const CUSTOMER_OPTION_INCLUDE = {
  loyaltyCard: { select: { code: true } },
  pets: { orderBy: PET_ORDER },
} satisfies Prisma.CustomerInclude;

export function toCustomerOption(
  customer: Prisma.CustomerGetPayload<{ include: typeof CUSTOMER_OPTION_INCLUDE }>
): CustomerOption {
  return {
    id: customer.id,
    name: customer.name,
    phone: customer.phone,
    address: customer.address,
    loyaltyCode: customer.loyaltyCard?.code ?? null,
    birthDate: customer.birthDate?.toISOString() ?? null,
    gender: customer.gender,
    pets: customer.pets.map(toCustomerPet),
    webPending: customer.source === "WEB" && !customer.webConfirmedAt,
    isWholesale: customer.isWholesale,
  };
}

export const CUSTOMER_SEARCH_MIN_LENGTH = 2;
const CUSTOMER_SEARCH_LIMIT = 20;

// Buscador de clientes del POS: el navegador solo recibe los que coinciden
// (antes se mandaba toda la base). Se filtra en el servidor con la misma
// búsqueda tolerante del mostrador (sin acentos, cada palabra en algún
// campo) sobre nombre, teléfono y tarjeta; el teléfono también por dígitos
// ("55 1234" encuentra "+52 55 1234 5678").
export async function searchCustomerOptions(query: string): Promise<CustomerOption[]> {
  const trimmed = query.trim();
  if (trimmed.length < CUSTOMER_SEARCH_MIN_LENGTH) return [];
  const digits = trimmed.replace(/\D/g, "");
  const candidates = await prisma.customer.findMany({
    where: { mergedIntoId: null },
    select: { id: true, name: true, phone: true, loyaltyCard: { select: { code: true } } },
    orderBy: { name: "asc" },
  });
  const ids = candidates
    .filter(
      (c) =>
        matchesSearch(trimmed, c.name, c.phone, c.loyaltyCard?.code) ||
        (digits.length >= 3 && digits.length === trimmed.replace(/[\s()+-]/g, "").length && (c.phone ?? "").replace(/\D/g, "").includes(digits))
    )
    .slice(0, CUSTOMER_SEARCH_LIMIT)
    .map((c) => c.id);
  if (ids.length === 0) return [];
  const customers = await prisma.customer.findMany({
    where: { id: { in: ids } },
    orderBy: { name: "asc" },
    include: CUSTOMER_OPTION_INCLUDE,
  });
  return customers.map(toCustomerOption);
}

const AGE_BUCKETS = ["Menor de 18", "18-25", "26-35", "36-45", "46-55", "56+"] as const;
const NO_DATA_BUCKET = "Sin dato";

function ageBucket(birthDate: Date | null): string {
  if (!birthDate) return NO_DATA_BUCKET;
  const ageMs = Date.now() - birthDate.getTime();
  const age = Math.floor(ageMs / (1000 * 60 * 60 * 24 * 365.25));
  if (age < 18) return AGE_BUCKETS[0];
  if (age <= 25) return AGE_BUCKETS[1];
  if (age <= 35) return AGE_BUCKETS[2];
  if (age <= 45) return AGE_BUCKETS[3];
  if (age <= 55) return AGE_BUCKETS[4];
  return AGE_BUCKETS[5];
}

const GENDER_LABELS: Record<string, string> = {
  FEMENINO: "Femenino",
  MASCULINO: "Masculino",
  OTRO: "Otro",
};

export type CustomerDemographics = {
  totalCustomers: number;
  byAgeBucket: { bucket: string; count: number }[];
  byGender: { label: string; count: number }[];
};

// Agregación en memoria (mismo estilo que lib/reports.ts) sobre
// Customer.birthDate/gender — ambos opcionales, los clientes sin dato caen
// en su propio bucket ("Sin dato") en vez de excluirse, para que el total
// siempre cuadre con totalCustomers.
export async function getCustomerDemographics(): Promise<CustomerDemographics> {
  const customers = await prisma.customer.findMany({
    where: { mergedIntoId: null },
    select: { birthDate: true, gender: true },
  });

  const byAgeBucket = new Map<string, number>();
  const byGender = new Map<string, number>();

  for (const customer of customers) {
    const ageKey = ageBucket(customer.birthDate);
    byAgeBucket.set(ageKey, (byAgeBucket.get(ageKey) ?? 0) + 1);

    const genderKey = customer.gender ? (GENDER_LABELS[customer.gender] ?? customer.gender) : "Sin dato";
    byGender.set(genderKey, (byGender.get(genderKey) ?? 0) + 1);
  }

  const bucketOrder = [...AGE_BUCKETS, NO_DATA_BUCKET];

  return {
    totalCustomers: customers.length,
    byAgeBucket: bucketOrder
      .filter((bucket) => byAgeBucket.has(bucket))
      .map((bucket) => ({ bucket, count: byAgeBucket.get(bucket)! })),
    byGender: Array.from(byGender.entries()).map(([label, count]) => ({ label, count })),
  };
}

// Palabras de alergias ya usadas en productos y mascotas — sugerencias al
// capturar, para que coincidan (la comparación es exacta, lib/allergens.ts).
export async function getKnownAllergenTags(): Promise<string[]> {
  const [products, pets] = await Promise.all([
    prisma.product.findMany({ where: { NOT: { allergenTags: { isEmpty: true } } }, select: { allergenTags: true } }),
    prisma.pet.findMany({ where: { NOT: { allergies: { isEmpty: true } } }, select: { allergies: true } }),
  ]);
  return Array.from(new Set([...products.flatMap((p) => p.allergenTags), ...pets.flatMap((p) => p.allergies)])).sort();
}

// Todas las etiquetas en uso, con cuántos clientes la tienen (filtro de la
// lista y sugerencias al editar).
export async function getCustomerTagCounts(): Promise<{ tag: string; count: number }[]> {
  const rows = await prisma.$queryRaw<{ tag: string; count: bigint }[]>`
    SELECT t.tag, COUNT(*)::bigint AS count
    FROM "customers" c, unnest(c."tags") AS t(tag)
    WHERE c."mergedIntoId" IS NULL
    GROUP BY t.tag
    ORDER BY COUNT(*) DESC, t.tag ASC`;
  return rows.map((r) => ({ tag: r.tag, count: Number(r.count) }));
}

