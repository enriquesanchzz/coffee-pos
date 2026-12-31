import "server-only";
import { prisma } from "./prisma";
import { STORE_PRODUCT_WHERE } from "./online-store";
import { zonedDateKey } from "./time";

// Colecciones de la tienda en línea (Configuración → Colecciones). Ver
// lib/online-store.ts getStoreCollections para cómo se muestran.

export type CollectionAdmin = {
  id: string;
  name: string;
  slug: string;
  // "YYYY-MM-DD" en la zona de la sucursal, o null = sin límite.
  startsOn: string | null;
  endsOn: string | null;
  sortOrder: number;
  isActive: boolean;
  featured: boolean;
  showAsNeed: boolean;
  bannerTitle: string | null;
  bannerText: string | null;
  bannerCta: string | null;
  productIds: string[];
};

export type CollectionProductOption = { id: string; name: string; category: string; online: boolean };

export async function getCollectionsAdmin(): Promise<CollectionAdmin[]> {
  const rows = await prisma.collection.findMany({
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    include: { products: { orderBy: { sortOrder: "asc" }, select: { productId: true } } },
  });
  return rows.map((c) => ({
    id: c.id,
    name: c.name,
    slug: c.slug,
    startsOn: c.startsAt ? zonedDateKey(c.startsAt) : null,
    endsOn: c.endsAt ? zonedDateKey(c.endsAt) : null,
    sortOrder: c.sortOrder,
    isActive: c.isActive,
    featured: c.featured,
    showAsNeed: c.showAsNeed,
    bannerTitle: c.bannerTitle,
    bannerText: c.bannerText,
    bannerCta: c.bannerCta,
    productIds: c.products.map((p) => p.productId),
  }));
}

// Productos que pueden ir en una colección: los de Pet Shop de reventa
// activos (online = hoy se ven en la tienda).
export async function getCollectionProductOptions(): Promise<CollectionProductOption[]> {
  const [all, online] = await Promise.all([
    prisma.product.findMany({
      where: { isActive: true, type: "REVENTA_DIRECTA", category: { businessUnit: "PET_SHOP" } },
      select: { id: true, name: true, category: { select: { name: true, parent: { select: { name: true } } } } },
      orderBy: { name: "asc" },
    }),
    prisma.product.findMany({ where: STORE_PRODUCT_WHERE, select: { id: true } }),
  ]);
  const onlineIds = new Set(online.map((p) => p.id));
  return all.map((p) => ({
    id: p.id,
    name: p.name,
    category: p.category.parent ? `${p.category.parent.name} › ${p.category.name}` : p.category.name,
    online: onlineIds.has(p.id),
  }));
}
